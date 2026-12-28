import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { canonicalWorkspace, containedPath, lstatIfPresent } from "./workspacePolicy";
import type {
  SkillInstallScope,
  StoreMarketplaceManifest,
  StoreSkillItem,
} from "../src/lib/types";

export const DEFAULT_SKILLS_REPO = "mibuchik/tavi-skills";
export const DEFAULT_SKILLS_BRANCH = "main";

const REPO_RE = /^[A-Za-z0-9][A-Za-z0-9_.-]*\/[A-Za-z0-9][A-Za-z0-9_.-]*$/;
const BRANCH_RE = /^[A-Za-z0-9_./-]+$/;
const SKILL_ID_RE = /^[a-z0-9][a-z0-9-_]*$/;

export type BinaryFetcher = (url: string) => Promise<{ ok: boolean; status: number; bytes: Uint8Array }>;

async function defaultBinaryFetcher(
  url: string,
  noCache = false,
): Promise<{ ok: boolean; status: number; bytes: Uint8Array }> {
  const api = url.startsWith("https://api.github.com/");
  const resp = await fetch(url, {
    headers: {
      "User-Agent": "Tavi-Desktop",
      // Request the original bytes, not a JSON envelope with a base64 payload.
      Accept: api ? "application/vnd.github.raw+json" : "application/octet-stream, application/json, text/plain",
    },
    cache: noCache ? "no-store" : "default",
    // Share the original 15 s budget across both hosts.
    signal: AbortSignal.timeout(api ? 9_000 : 6_000),
  });
  if (!resp.ok) {
    await resp.body?.cancel();
    return { ok: false, status: resp.status, bytes: new Uint8Array() };
  }
  const buf = new Uint8Array(await resp.arrayBuffer());
  return { ok: resp.ok, status: resp.status, bytes: buf };
}

export function currentSkillsRepo(repo: string): string {
  return /^(?:https?:\/\/github\.com\/)?mibuchik\/xall-skills(?:\.git)?\/?$/i.test(repo.trim())
    ? DEFAULT_SKILLS_REPO : repo;
}

export function normalizeRepoSpec(repo?: string): string {
  const clean = (repo || DEFAULT_SKILLS_REPO)
    .trim()
    .replace(/^https?:\/\/github\.com\//i, "")
    .replace(/\.git$/i, "")
    .replace(/^\/+|\/+$/g, "");
  if (!REPO_RE.test(clean) || clean.includes("..")) {
    throw new Error(`Invalid GitHub repository spec: '${repo}' (expected 'owner/repo')`);
  }
  return currentSkillsRepo(clean);
}

export function normalizeBranch(branch?: string): string {
  const clean = (branch || DEFAULT_SKILLS_BRANCH).trim();
  if (!BRANCH_RE.test(clean) || clean.includes("..")) {
    throw new Error(`Invalid GitHub branch ref: '${branch}'`);
  }
  return clean;
}

export function validateSkillId(skillId: string): string {
  const clean = (skillId || "").trim();
  if (!SKILL_ID_RE.test(clean) || clean.length > 96) {
    throw new Error(`Invalid skill ID: '${skillId}'`);
  }
  return clean;
}

export function resolveSafeSubpath(rootDir: string, relPath: string): string {
  if (!relPath || relPath.includes("\0") || relPath.includes("\\") || relPath.startsWith("/")) {
    throw new Error(`Unsafe relative path: '${relPath}'`);
  }
  const normalized = path.posix.normalize(relPath);
  if (normalized === "." || normalized === ".." || normalized.startsWith("../")) {
    throw new Error(`Path traversal rejected: '${relPath}'`);
  }
  return path.resolve(rootDir, normalized);
}

function getSkillRoot(scope: SkillInstallScope, workspaceDir?: string, globalSkillsDir?: string) {
  if (scope === "repo") {
    if (!workspaceDir) throw new Error("Select a workspace folder first");
    return { root: path.resolve(workspaceDir), relative: path.join(".agents", "skills") };
  }
  if (scope !== "global") throw new Error("Invalid skill install scope");
  const destination = path.resolve(globalSkillsDir || path.join(os.homedir(), ".agents", "skills"));
  const root = canonicalWorkspace(os.homedir());
  if (!globalSkillsDir) return { root, relative: path.join(".agents", "skills") };
  return { root: canonicalWorkspace(path.dirname(destination)), relative: path.basename(destination) };
}

export function resolveInstallBaseDir(
  scope: SkillInstallScope,
  workspaceDir?: string,
  globalSkillsDir?: string,
): string {
  const { root, relative } = getSkillRoot(scope, workspaceDir, globalSkillsDir);
  return containedPath(root, relative, { type: "directory", allowMissing: true });
}

function validateInstalledSkill(baseDir: string, skillId: string): string | undefined {
  const target = containedPath(baseDir, skillId, { type: "directory", allowMissing: true });
  if (!lstatIfPresent(target)) return undefined;
  containedPath(baseDir, path.join(skillId, "SKILL.md"), { type: "file" });
  function checkTree(directory: string): void {
    for (const entry of fs.readdirSync(directory)) {
      const fullPath = path.join(directory, entry);
      if (fs.lstatSync(fullPath).isDirectory()) {
        checkTree(containedPath(baseDir, fullPath, { type: "directory" }));
      } else {
        containedPath(baseDir, fullPath, { type: "file" });
      }
    }
  }
  checkTree(target);
  return target;
}

async function fetchGithubFile<T>(
  repo: string,
  branch: string,
  relPath: string,
  { fetcher, force }: { fetcher?: BinaryFetcher; force?: boolean },
  decode: (bytes: Uint8Array) => T,
): Promise<T> {
  const encodedPath = relPath.split("/").map(encodeURIComponent).join("/");
  const ref = encodeURIComponent(branch);
  const urls = [
    new URL(`https://raw.githubusercontent.com/${repo}/${ref}/${encodedPath}`),
    new URL(`https://api.github.com/repos/${repo}/contents/${encodedPath}?ref=${ref}`),
  ];
  const failures: string[] = [];
  for (const url of urls) {
    if (force) url.searchParams.set("t", String(Date.now()));
    try {
      const res = fetcher ? await fetcher(url.href) : await defaultBinaryFetcher(url.href, force);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return decode(res.bytes);
    } catch (error) {
      failures.push(`${url.host}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  throw new Error(`Failed to load ${repo}@${branch}/${relPath} (${failures.join(", ")})`);
}

function parseMarketplace(bytes: Uint8Array): StoreMarketplaceManifest {
  const parsed = JSON.parse(new TextDecoder().decode(bytes)) as StoreMarketplaceManifest;
  if (!parsed || !Array.isArray(parsed.skills) || !Array.isArray(parsed.categories)) {
    throw new Error("Invalid marketplace.json schema in skills registry.");
  }
  return parsed;
}

export class SkillStoreClient {
  private cache = new Map<string, { at: number; data: StoreMarketplaceManifest }>();
  private readonly ttlMs = 120_000;
  private displayed?: StoreMarketplaceManifest;

  constructor(private readonly catalogDir?: string) {}

  private async saveForBrowsing(name: string, bytes: Uint8Array) {
    if (!this.catalogDir) return;
    const dest = path.join(this.catalogDir, name);
    const tmp = dest + "." + crypto.randomUUID();
    try {
      await fs.promises.mkdir(this.catalogDir, { recursive: true, mode: 0o700 });
      await fs.promises.writeFile(tmp, bytes, { flag: "wx", mode: 0o600 });
      await fs.promises.rename(tmp, dest);
    } catch {
      // A full or read-only cache must not prevent online browsing.
      await fs.promises.unlink(tmp).catch(() => undefined);
    }
  }

  // Only the display IPC handler may use a saved copy. Installation always
  // resolves the requested ID against fetchMarketplace's network catalog.
  async browseMarketplace(params: Parameters<SkillStoreClient["fetchMarketplace"]>[0]) {
    if (!this.catalogDir || normalizeRepoSpec(params.repo) !== DEFAULT_SKILLS_REPO ||
        normalizeBranch(params.branch) !== DEFAULT_SKILLS_BRANCH) return this.fetchMarketplace(params);
    let catalog: StoreMarketplaceManifest;
    try {
      catalog = await this.fetchMarketplace(params);
    } catch (error) {
      try {
        const saved = parseMarketplace(await fs.promises.readFile(path.join(this.catalogDir, "marketplace.json")));
        if (saved.repo !== DEFAULT_SKILLS_REPO || saved.branch !== DEFAULT_SKILLS_BRANCH) throw error;
        this.displayed = { ...saved, offline: true };
        return this.displayed;
      } catch {
        throw error;
      }
    }
    if (catalog !== this.displayed && catalog.repo === DEFAULT_SKILLS_REPO && catalog.branch === DEFAULT_SKILLS_BRANCH) {
      await this.saveForBrowsing("marketplace.json", Buffer.from(JSON.stringify(catalog)));
    }
    this.displayed = catalog;
    return catalog;
  }

  async fetchMarketplace(params: {
    repo?: string;
    branch?: string;
    force?: boolean;
    fetcher?: BinaryFetcher;
  }): Promise<StoreMarketplaceManifest> {
    const repo = normalizeRepoSpec(params.repo);
    const branch = normalizeBranch(params.branch);
    const cacheKey = `${repo}@${branch}`;
    const cached = this.cache.get(cacheKey);
    if (!params.force && cached && Date.now() - cached.at < this.ttlMs) {
      return cached.data;
    }

    const parsed = await fetchGithubFile(repo, branch, "marketplace.json", params, parseMarketplace);
    this.cache.set(cacheKey, { at: Date.now(), data: parsed });
    return parsed;
  }

  async previewSkill(params: {
    repo?: string;
    branch?: string;
    skillPath: string;
    fetcher?: BinaryFetcher;
  }): Promise<{ content: string }> {
    const repo = normalizeRepoSpec(params.repo);
    const branch = normalizeBranch(params.branch);
    const safeSkillPath = params.skillPath.replace(/^\/+/, "").replace(/\/+$/, "");
    if (!safeSkillPath || safeSkillPath.includes("..") || safeSkillPath.includes("\\")) {
      throw new Error(`Unsafe skill path: '${params.skillPath}'`);
    }
    const digest = this.catalogDir && repo === DEFAULT_SKILLS_REPO && branch === DEFAULT_SKILLS_BRANCH
      ? this.displayed?.skills.find(s => s.path === safeSkillPath)?.files?.find(f => f.path === "SKILL.md")?.sha256
      : undefined;
    const cacheFile = digest && /^[a-f0-9]{64}$/.test(digest) ? digest + ".md" : undefined;
    const matches = (bytes: Uint8Array) => crypto.createHash("sha256").update(bytes).digest("hex") === digest;
    const preview = (bytes: Uint8Array) => ({ content: new TextDecoder().decode(bytes).slice(0, 128_000) });
    if (this.catalogDir && cacheFile) {
      const saved = await fs.promises.readFile(path.join(this.catalogDir, cacheFile)).catch(() => undefined);
      if (saved && matches(saved)) return preview(saved);
    }
    const bytes = await fetchGithubFile(repo, branch, `${safeSkillPath}/SKILL.md`, params, data => data);
    if (cacheFile && matches(bytes)) await this.saveForBrowsing(cacheFile, bytes);
    return preview(bytes);
  }

  async installSkill(params: {
    repo?: string;
    branch?: string;
    skill: StoreSkillItem;
    scope: SkillInstallScope;
    workspaceDir?: string;
    globalSkillsDir?: string;
    fetcher?: BinaryFetcher;
  }): Promise<{ ok: boolean; installedDir?: string; error?: string }> {
    try {
      const repo = normalizeRepoSpec(params.repo);
      const branch = normalizeBranch(params.branch);
      const skillId = validateSkillId(params.skill.id);
      const safeSkillPath = params.skill.path.replace(/^\/+/, "").replace(/\/+$/, "");
      if (!safeSkillPath || safeSkillPath.includes("..") || safeSkillPath.includes("\\")) {
        throw new Error(`Invalid skill path in manifest: '${params.skill.path}'`);
      }

      const files = Array.isArray(params.skill.files) ? params.skill.files : [];
      if (files.length === 0 || !files.some((f) => f.path === "SKILL.md")) {
        throw new Error(`Skill '${skillId}' manifest is missing SKILL.md`);
      }

      const baseDir = resolveInstallBaseDir(params.scope, params.workspaceDir, params.globalSkillsDir);
      fs.mkdirSync(baseDir, { recursive: true });
      resolveInstallBaseDir(params.scope, params.workspaceDir, params.globalSkillsDir);
      const targetDir = path.join(baseDir, skillId);
      validateInstalledSkill(baseDir, skillId);

      // Stage all downloaded & SHA-256 verified files into an isolated sibling temp directory first
      const stagingDir = path.join(baseDir, `.tmp-${skillId}-${crypto.randomBytes(4).toString("hex")}`);
      fs.mkdirSync(stagingDir, { mode: 0o700 });

      try {
        for (const f of files) {
          const destPath = resolveSafeSubpath(stagingDir, f.path);
          const bytes = await fetchGithubFile(repo, branch, `${safeSkillPath}/${f.path}`, params, (data) => data);
          if (f.sha256) {
            const actualHash = crypto.createHash("sha256").update(bytes).digest("hex");
            if (actualHash !== f.sha256.toLowerCase()) {
              throw new Error(`Integrity mismatch (SHA-256) for ${skillId}/${f.path}`);
            }
          }
          resolveInstallBaseDir(params.scope, params.workspaceDir, params.globalSkillsDir);
          containedPath(baseDir, stagingDir, { type: "directory" });
          containedPath(stagingDir, destPath, { type: "file", allowMissing: true });
          fs.mkdirSync(path.dirname(destPath), { recursive: true });
          fs.writeFileSync(destPath, bytes, { flag: "wx", mode: 0o600 });
        }

        // Write installation metadata for version & update tracking
        const meta = {
          id: skillId,
          version: params.skill.version || "1.0.0",
          repo,
          branch,
          installedAt: Date.now(),
          files: files.map((f) => ({ path: f.path, sha256: f.sha256 })),
        };
        fs.writeFileSync(
          path.join(stagingDir, ".tavi-store.json"),
          JSON.stringify(meta, null, 2),
          { encoding: "utf-8", mode: 0o600, flag: "wx" },
        );

        resolveInstallBaseDir(params.scope, params.workspaceDir, params.globalSkillsDir);
        validateInstalledSkill(baseDir, path.basename(stagingDir));
        const existing = validateInstalledSkill(baseDir, skillId);
        const backup = `${stagingDir}-previous`;
        if (existing) fs.renameSync(existing, backup);
        try {
          fs.renameSync(stagingDir, targetDir);
        } catch (error) {
          if (existing) fs.renameSync(backup, existing);
          throw error;
        }
        if (existing) fs.rmSync(backup, { recursive: true });
        return { ok: true, installedDir: targetDir };
      } catch (err) {
        try {
          resolveInstallBaseDir(params.scope, params.workspaceDir, params.globalSkillsDir);
          const safeStage = containedPath(baseDir, stagingDir, { type: "directory" });
          fs.rmSync(safeStage, { recursive: true, force: true });
        } catch {
          // Never clean up through a changed directory or symlink.
        }
        throw err;
      }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  }

  uninstallSkill(params: {
    skillId: string;
    scope: SkillInstallScope;
    workspaceDir?: string;
    globalSkillsDir?: string;
  }): { ok: boolean; error?: string } {
    try {
      const skillId = validateSkillId(params.skillId);
      const baseDir = resolveInstallBaseDir(params.scope, params.workspaceDir, params.globalSkillsDir);
      if (!lstatIfPresent(baseDir)) return { ok: true };
      const targetDir = validateInstalledSkill(baseDir, skillId);
      if (targetDir) fs.rmSync(targetDir, { recursive: true });
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  }
}
