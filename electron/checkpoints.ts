import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { CheckpointRollbackResult, CheckpointSummary } from "../src/lib/types";
import { isBroadRootDir, openWorkspaceGit, resolveSafeRepoPath } from "./codeRunner";
import { isSensitiveHomePath } from "./permissionPolicy";
import { containedPath, lstatIfPresent, openContainedFile } from "./workspacePolicy";

const MAX_CHECKPOINTS_PER_WORKSPACE = 30;
const MAX_CHECKPOINT_FILES = 250;
const MAX_CHECKPOINT_FILE_BYTES = 512 * 1024;
const MAX_CHECKPOINT_TOTAL_BYTES = 16 * 1024 * 1024;
const MAX_MANIFEST_PATHS = 20_000;
const MAX_SNAPSHOT_DEPTH = 4;
const GIT_LIMITS = { timeout: 6000, maxBuffer: 4 * 1024 * 1024 };

const IGNORED_DIRS = new Set([
  ".git",
  "node_modules",
  ".venv",
  ".venv-train",
  "__pycache__",
  ".pytest_cache",
  ".ruff_cache",
  "dist",
  "dist-electron",
  "build",
  "target",
  ".turbo",
]);

interface SavedFile {
  bytes: Buffer;
  mode: number;
}

interface GitSnapshot {
  head: string | null;
  // Stage, mode, blob ID, flags and path. Exclude volatile index stat-cache data.
  index: string;
  ignored: Set<string>;
}

type ManifestEntry = "clean" | "saved" | "absent" | "skipped";

class Snapshot {
  readonly paths = new Map<string, ManifestEntry>();
  readonly files = new Map<string, SavedFile>();
  readonly skipped = new Set<string>();
  private totalBytes = 0;
  git?: GitSnapshot;

  constructor(readonly root: string) {}

  record(rel: string, state: ManifestEntry): void {
    if (this.paths.size >= MAX_MANIFEST_PATHS && !this.paths.has(rel)) {
      throw new Error("Checkpoint manifest limit exceeded.");
    }
    this.paths.set(rel, state);
    if (state === "skipped") this.skipped.add(rel);
  }

  save(rel: string): void {
    // Record presence even when the content budget is exhausted or a read fails.
    this.record(rel, "skipped");
    if (this.files.size >= MAX_CHECKPOINT_FILES || isSensitiveHomePath(this.root, rel)) return;
    const limit = Math.min(MAX_CHECKPOINT_FILE_BYTES, MAX_CHECKPOINT_TOTAL_BYTES - this.totalBytes);
    const file = readContainedBytes(this.root, rel, limit);
    if (!file) return;
    this.totalBytes += file.bytes.length;
    this.files.set(rel, file);
    this.paths.set(rel, "saved");
    this.skipped.delete(rel);
  }

  incompleteReason(): string | undefined {
    if (!this.skipped.size) return;
    return `Incomplete checkpoint. Could not capture ${this.skipped.size} path(s), including ${[...this.skipped].slice(0, 3).join(", ")}. Rollback disabled.`;
  }
}

interface StoredCheckpoint {
  summary: CheckpointSummary;
  snapshot: Snapshot;
  rootId: string;
}

function workspaceId(dir: string): string {
  const st = fs.statSync(containedPath(dir, dir, { type: "directory" }), { bigint: true });
  return `${st.dev}:${st.ino}`;
}

function safeFile(root: string, rel: string): string {
  const file = resolveSafeRepoPath(root, rel);
  if (!file || rel.includes("\uFFFD") || isSensitiveHomePath(root, rel)) {
    throw new Error(`Unsupported checkpoint path: ${rel}`);
  }
  return containedPath(root, file, { type: "file", allowMissing: true });
}

function readContainedBytes(root: string, rel: string, maxBytes: number): SavedFile | null {
  try {
    const fd = openContainedFile(root, safeFile(root, rel));
    try {
      const before = fs.fstatSync(fd);
      if (before.size > maxBytes) return null;
      const bytes = Buffer.alloc(before.size);
      if (fs.readSync(fd, bytes, 0, bytes.length, 0) !== bytes.length) return null;
      const after = fs.fstatSync(fd);
      if (before.size !== after.size || before.ctimeMs !== after.ctimeMs) return null;
      return { bytes, mode: before.mode & 0o777 };
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    return null;
  }
}

function atomicWriteBuffer(root: string, rel: string, file: SavedFile): void {
  const destination = safeFile(root, rel);
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  safeFile(root, rel);
  const temp = path.join(path.dirname(destination), `.tavi-ckpt-${randomUUID()}`);
  fs.writeFileSync(temp, file.bytes, { flag: "wx", mode: 0o600 });
  try {
    fs.chmodSync(temp, file.mode);
    fs.renameSync(temp, destination);
  } finally {
    if (lstatIfPresent(temp)?.isFile()) fs.unlinkSync(temp);
  }
}

function scanFolder(snapshot: Snapshot): void {
  const root = snapshot.root;
  const maxDepth = isBroadRootDir(root) ? 0 : MAX_SNAPSHOT_DEPTH;
  const walk = (dir: string, depth: number) => {
    let entries: fs.Dirent[];
    try {
      const safeDir = containedPath(root, dir, { type: "directory" });
      entries = fs.readdirSync(safeDir, { withFileTypes: true });
    } catch {
      snapshot.record(path.relative(root, dir) || ".", "skipped");
      return;
    }
    for (const entry of entries) {
      if (IGNORED_DIRS.has(entry.name) || (entry.name.startsWith(".") && entry.name !== ".env.example")) continue;
      const full = path.join(dir, entry.name);
      const rel = path.relative(root, full).split(path.sep).join("/");
      if (isSensitiveHomePath(root, rel)) continue;
      if (entry.isDirectory() && depth < maxDepth) walk(full, depth + 1);
      else if (entry.isFile()) snapshot.save(rel);
      else snapshot.record(rel, "skipped");
    }
  };
  walk(root, 0);
}

type WorkspaceGit = Awaited<ReturnType<typeof openWorkspaceGit>>;

async function readHead(git: WorkspaceGit): Promise<string | null> {
  try {
    return (await git(["rev-parse", "--verify", "--quiet", "HEAD"])).stdout.trim();
  } catch (err) {
    if ((err as { code?: number }).code !== 1) throw err;
    // Only an unborn branch can legitimately have no commit.
    await git(["symbolic-ref", "--quiet", "HEAD"]);
    return null;
  }
}

async function readIndex(git: WorkspaceGit): Promise<string> {
  return (await git(["ls-files", "--stage", "-v", "-z"], GIT_LIMITS)).stdout;
}

async function scanGit(snapshot: Snapshot, git: WorkspaceGit): Promise<void> {
  const head = await readHead(git);
  const index = await readIndex(git);
  const ignored = new Set<string>();
  snapshot.git = { head, index, ignored };
  for (const row of index.split("\0")) {
    if (!row) continue;
    const parts = /^H (100644|100755) [0-9a-f]+ 0\t(.+)$/s.exec(row);
    if (!parts) throw new Error("Unsupported Git index entry or unresolved conflict.");
    snapshot.record(parts[2], "clean");
  }
  // Disable rename pairing so both paths are seen. An ignored directory may be
  // reported as a single path even when it contains many pre-existing files.
  const status = await git([
    "status", "--porcelain=v1", "-z", "-uall", "--no-renames", "--ignored=matching", "--ignore-submodules=all",
  ], GIT_LIMITS);
  const seen = new Set<string>();
  for (const row of status.stdout.split("\0")) {
    if (!row) continue;
    const rel = row.slice(3);
    if (!rel || row[2] !== " " || rel.includes("\uFFFD")) throw new Error("Unsupported Git status entry.");
    if (row.startsWith("!! ")) {
      ignored.add(rel.replace(/\/$/, ""));
      continue;
    }
    // A staged deletion with a replacement file can have two status records.
    if (seen.has(rel)) continue;
    seen.add(rel);
    if (lstatIfPresent(safeFile(snapshot.root, rel))) snapshot.save(rel);
    else if (row.slice(0, 2).includes("D")) snapshot.record(rel, "absent");
    else snapshot.record(rel, "skipped");
  }
  if (head !== await readHead(git) || index !== await readIndex(git)) {
    throw new Error("Git HEAD or index changed while scanning.");
  }
}

function wasIgnored(git: GitSnapshot | undefined, rel: string): boolean {
  if (!git) return false;
  for (let p = rel; p !== "." && p !== "/"; p = path.posix.dirname(p)) {
    if (git.ignored.has(p)) return true;
  }
  return false;
}

export class CheckpointManager {
  private byWorkspace = new Map<string, StoredCheckpoint[]>();
  private rollingBack = new Set<string>();

  async captureBeforeRun(params: {
    dir: string;
    runId: string;
    prompt: string;
  }): Promise<CheckpointSummary | null> {
    const root = path.resolve(params.dir);
    if (!fs.existsSync(root)) return null;
    const snapshot = new Snapshot(root);
    const summary: CheckpointSummary = {
      id: `ckpt_${randomUUID().slice(0, 12)}`,
      runId: params.runId,
      workspaceDir: root,
      prompt: params.prompt.trim().replace(/\s+/g, " ").slice(0, 140),
      mode: "snapshot",
      headSha: null,
      fileCount: 0,
      createdAt: Date.now(),
    };
    let rootId = "";
    try {
      rootId = workspaceId(root);
      if (lstatIfPresent(path.join(root, ".git"))) {
        summary.mode = "git";
        await scanGit(snapshot, await openWorkspaceGit(root));
        summary.headSha = snapshot.git!.head;
      } else {
        scanFolder(snapshot);
      }
      summary.fileCount = snapshot.files.size + [...snapshot.paths.values()].filter((kind) => kind === "absent").length;
      summary.blockedReason = snapshot.incompleteReason();
    } catch (error) {
      // An unreadable index must never downgrade a repository to a plain-folder rollback.
      summary.blockedReason = `Incomplete checkpoint. ${error instanceof Error ? error.message : String(error)}`;
    }
    const list = this.byWorkspace.get(root) || [];
    list.unshift({ summary, snapshot, rootId });
    if (list.length > MAX_CHECKPOINTS_PER_WORKSPACE) list.length = MAX_CHECKPOINTS_PER_WORKSPACE;
    this.byWorkspace.set(root, list);
    return { ...summary };
  }

  list(dir: string): CheckpointSummary[] {
    return (this.byWorkspace.get(path.resolve(dir)) || []).map((item) => ({ ...item.summary }));
  }

  getByRunId(dir: string, runId: string): CheckpointSummary | null {
    const found = this.byWorkspace.get(path.resolve(dir))?.find((item) => item.summary.runId === runId);
    return found ? { ...found.summary } : null;
  }

  async rollback(dir: string, checkpointId: string): Promise<CheckpointRollbackResult> {
    const root = path.resolve(dir);
    const target = this.byWorkspace.get(root)?.find((item) => item.summary.id === checkpointId);
    const restoredFiles: string[] = [];
    const deletedFiles: string[] = [];
    if (this.rollingBack.has(root)) {
      return { ok: false, restoredFiles, deletedFiles, error: "A rollback is already active." };
    }
    this.rollingBack.add(root);
    try {
      if (!target) throw new Error("Checkpoint not found in this session.");
      if (target.summary.blockedReason) throw new Error(target.summary.blockedReason);
      if (target.summary.rolledBackAt) throw new Error("Checkpoint has already been restored.");
      if (workspaceId(root) !== target.rootId) throw new Error("Workspace directory changed.");
      const before = target.snapshot;
      const now = new Snapshot(root);
      let git: WorkspaceGit | undefined;
      if (before.git) {
        git = await openWorkspaceGit(root);
        await scanGit(now, git);
        if (now.git!.head !== before.git.head) throw new Error("Git HEAD moved since the checkpoint.");
        if (now.git!.index !== before.git.index) {
          throw new Error("Git index changed since the checkpoint. Staged changes preserved. Review them before rollback.");
        }
      } else {
        if (lstatIfPresent(path.join(root, ".git"))) throw new Error("Workspace became a Git repository.");
        scanFolder(now);
      }
      const error = now.incompleteReason();
      if (error) throw new Error(error);

      // Build and verify the entire plan before the first write. Never infer that
      // an uncaptured file was clean, or that a formerly ignored path is new.
      const checkout: string[] = [];
      const write = new Map<string, SavedFile>();
      const remove = new Set<string>();
      for (const [rel, state] of now.paths) {
        if (state === "clean") continue;
        safeFile(root, rel);
        if (wasIgnored(before.git, rel)) throw new Error(`Previously ignored path became visible: ${rel}`);
        const prior = before.paths.get(rel);
        if (prior === "clean") checkout.push(rel);
        if (prior === undefined && state === "saved") remove.add(rel);
      }
      for (const [rel, state] of before.paths) {
        if (state === "clean") continue;
        const file = safeFile(root, rel);
        if (wasIgnored(now.git, rel)) throw new Error(`Checkpoint path is now ignored: ${rel}`);
        if (state === "absent") {
          if (lstatIfPresent(file)) remove.add(rel);
        } else {
          const saved = before.files.get(rel);
          if (!saved) throw new Error(`Incomplete checkpoint for ${rel}`);
          const current = now.files.get(rel);
          if (current?.mode !== saved.mode || !current.bytes.equals(saved.bytes)) write.set(rel, saved);
        }
      }
      if (workspaceId(root) !== target.rootId) throw new Error("Workspace directory changed.");
      if (checkout.length) {
        if (!git || !before.git?.head) throw new Error("Cannot verify clean files without a Git commit.");
        await git(["restore", "--worktree", `--source=${before.git.head}`, "--", ...checkout], GIT_LIMITS);
        restoredFiles.push(...checkout);
      }
      for (const [rel, file] of write) {
        atomicWriteBuffer(root, rel, file);
        restoredFiles.push(rel);
      }
      for (const rel of remove) {
        fs.unlinkSync(safeFile(root, rel));
        deletedFiles.push(rel);
      }
      target.summary.rolledBackAt = Date.now();
      return { ok: true, restoredFiles, deletedFiles };
    } catch (err) {
      return { ok: false, restoredFiles, deletedFiles, error: err instanceof Error ? err.message : String(err) };
    } finally {
      this.rollingBack.delete(root);
    }
  }
}
