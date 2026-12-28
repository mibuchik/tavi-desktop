import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { listInstalledSkills } from "../electron/codeRunner";
import {
  SkillStoreClient,
  normalizeBranch,
  normalizeRepoSpec,
  resolveSafeSubpath,
  validateSkillId,
  type BinaryFetcher,
} from "../electron/skillStore";
import { selectFeaturedStoreSkill } from "../src/lib/storeCatalog";
import type { StoreSkillItem } from "../src/lib/types";

const tmpDirs: string[] = [];

afterEach(() => {
  vi.unstubAllGlobals();
  while (tmpDirs.length > 0) {
    fs.rmSync(tmpDirs.pop()!, { recursive: true, force: true });
  }
});

function sha256(text: string): string {
  return crypto.createHash("sha256").update(Buffer.from(text, "utf-8")).digest("hex");
}

describe("skillStore security & installation", () => {
  it("keeps the official catalog and matching previews across restarts for browsing only", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tavi-catalog-"));
    tmpDirs.push(dir);
    const text = "# Reviewed skill";
    const manifest = {
      repo: "mibuchik/tavi-skills", branch: "main", categories: [],
      skills: [{ path: "skills/demo", files: [{ path: "SKILL.md", sha256: sha256(text) }] }],
    };
    const fetcher: BinaryFetcher = async url => ({
      ok: true, status: 200, bytes: Buffer.from(url.endsWith("SKILL.md") ? text : JSON.stringify(manifest)),
    });
    const online = new SkillStoreClient(dir);
    await online.browseMarketplace({ fetcher });
    await online.previewSkill({ skillPath: "skills/demo", fetcher });

    const offline = new SkillStoreClient(dir);
    const unavailable: BinaryFetcher = async () => { throw new Error("offline"); };
    const request = { fetcher: unavailable };
    expect(await offline.browseMarketplace(request)).toEqual({ ...manifest, offline: true });
    expect(await offline.previewSkill({ ...request, skillPath: "skills/demo" })).toEqual({ content: text });
    await expect(offline.fetchMarketplace(request)).rejects.toThrow("offline");
    await expect(offline.browseMarketplace({ ...request, branch: "dev" })).rejects.toThrow("offline");
    await expect(offline.browseMarketplace({ ...request, repo: "other/skills" })).rejects.toThrow("offline");
    fs.writeFileSync(path.join(dir, sha256(text) + ".md"), "corrupt");
    await expect(offline.previewSkill({ ...request, skillPath: "skills/demo" })).rejects.toThrow("offline");
    expect(await offline.browseMarketplace({ fetcher, force: true })).toEqual(manifest);
    fs.writeFileSync(path.join(dir, "marketplace.json"), "{broken");
    await expect(new SkillStoreClient(dir).browseMarketplace(request)).rejects.toThrow("offline");
  });

  it("validates repo specs, branches, skill IDs and blocks path traversal", () => {
    expect(normalizeRepoSpec("mibuchik/tavi-skills")).toBe("mibuchik/tavi-skills");
    expect(normalizeRepoSpec("https://github.com/mibuchik/tavi-skills.git")).toBe("mibuchik/tavi-skills");
    expect(() => normalizeRepoSpec("https://evil.example/foo/bar")).toThrow();
    expect(() => normalizeRepoSpec("../etc")).toThrow();

    expect(normalizeBranch("main")).toBe("main");
    expect(() => normalizeBranch("main/../evil")).toThrow();

    expect(validateSkillId("skill-router")).toBe("skill-router");
    expect(() => validateSkillId("../escape")).toThrow();
    expect(() => validateSkillId("Bad Upper")).toThrow();

    const root = "/tmp/tavi-skills-test";
    expect(resolveSafeSubpath(root, "scripts/helper.sh")).toBe(path.join(root, "scripts/helper.sh"));
    expect(() => resolveSafeSubpath(root, "../outside.txt")).toThrow();
    expect(() => resolveSafeSubpath(root, "/etc/passwd")).toThrow();
    expect(() => resolveSafeSubpath(root, "a\\b")).toThrow();
  });

  it("loads and caches the renamed registry through the Contents API when raw DNS fails", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>()
      .mockRejectedValueOnce(new Error("getaddrinfo ENOTFOUND raw.githubusercontent.com"))
      .mockResolvedValueOnce(Response.json({ categories: [], skills: [{ id: "skill-router" }] }));
    vi.stubGlobal("fetch", fetch);
    const client = new SkillStoreClient();
    const manifest = await client.fetchMarketplace({ repo: "mibuchik/xall-skills", force: true });
    expect(manifest.skills[0].id).toBe("skill-router");
    expect(fetch).toHaveBeenNthCalledWith(1,
      expect.stringMatching(/^https:\/\/raw\.githubusercontent\.com\/mibuchik\/tavi-skills\/main\/marketplace\.json\?t=\d+$/),
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
    expect(fetch).toHaveBeenNthCalledWith(2,
      expect.stringMatching(/^https:\/\/api\.github\.com\/repos\/mibuchik\/tavi-skills\/contents\/marketplace\.json\?ref=main&t=\d+$/),
      expect.objectContaining({
        cache: "no-store",
        headers: expect.objectContaining({ Accept: "application/vnd.github.raw+json" }),
        signal: expect.any(AbortSignal),
      }),
    );
    expect(await client.fetchMarketplace({})).toBe(manifest);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("falls back on HTTP errors without changing the preview repository, branch or path", async () => {
    const fetcher = vi.fn<BinaryFetcher>()
      .mockResolvedValueOnce({ ok: false, status: 503, bytes: new Uint8Array() })
      .mockResolvedValueOnce({ ok: true, status: 200, bytes: Buffer.from("# Навык") });
    const preview = await new SkillStoreClient().previewSkill({
      repo: "custom/skills", branch: "feature/new", skillPath: "skills/my skill", fetcher,
    });
    expect(preview.content).toBe("# Навык");
    expect(fetcher).toHaveBeenLastCalledWith(
      "https://api.github.com/repos/custom/skills/contents/skills/my%20skill/SKILL.md?ref=feature%2Fnew",
    );
  });

  it("does not cache an invalid manifest from either endpoint", async () => {
    const fetcher = vi.fn<BinaryFetcher>()
      .mockResolvedValueOnce({ ok: true, status: 200, bytes: Buffer.from("<html>error</html>") })
      .mockResolvedValueOnce({ ok: true, status: 200, bytes: Buffer.from("{}") })
      .mockResolvedValueOnce({ ok: true, status: 200, bytes: Buffer.from('{"categories":[],"skills":[]}') });
    const client = new SkillStoreClient();
    await expect(client.fetchMarketplace({ fetcher })).rejects.toThrow("Invalid marketplace.json schema");
    await expect(client.fetchMarketplace({ fetcher })).resolves.toEqual({ categories: [], skills: [] });
    expect(fetcher).toHaveBeenCalledTimes(3);
  });

  it.each(["raw", "api"])("verifies SHA-256, records metadata and uninstalls multi-file skills via %s", async (source) => {
    const globalRoot = fs.mkdtempSync(path.join(os.tmpdir(), "tavi-store-global-"));
    tmpDirs.push(globalRoot);

    const skillMd = "---\nname: skill-router\ndescription: Recommended router\n---\n# Skill Router\n";
    const helperTxt = "helper-data=1\n";

    const remoteMap: Record<string, string> = source === "raw" ? {
      "https://raw.githubusercontent.com/mibuchik/tavi-skills/main/skills/skill-router/SKILL.md": skillMd,
      "https://raw.githubusercontent.com/mibuchik/tavi-skills/main/skills/skill-router/references/map.txt": helperTxt,
    } : {
      "https://api.github.com/repos/mibuchik/tavi-skills/contents/skills/skill-router/SKILL.md?ref=main": skillMd,
      "https://api.github.com/repos/mibuchik/tavi-skills/contents/skills/skill-router/references/map.txt?ref=main": helperTxt,
    };

    const fetcher: BinaryFetcher = async (url) => {
      const content = remoteMap[url];
      if (content === undefined) {
        return { ok: false, status: 404, bytes: new Uint8Array() };
      }
      return { ok: true, status: 200, bytes: new Uint8Array(Buffer.from(content, "utf-8")) };
    };

    const skillItem: StoreSkillItem = {
      id: "skill-router",
      name: "skill-router",
      description: "Recommended router",
      category: "ai-agents",
      tags: ["router"],
      version: "1.2.0",
      featured: true,
      path: "skills/skill-router",
      totalBytes: skillMd.length + helperTxt.length,
      files: [
        { path: "SKILL.md", sha256: sha256(skillMd), bytes: skillMd.length },
        { path: "references/map.txt", sha256: sha256(helperTxt), bytes: helperTxt.length },
      ],
    };

    const client = new SkillStoreClient();
    const res = await client.installSkill({
      repo: "mibuchik/tavi-skills",
      branch: "main",
      skill: skillItem,
      scope: "global",
      globalSkillsDir: globalRoot,
      fetcher,
    });
    expect(res.ok).toBe(true);
    expect(fs.existsSync(path.join(globalRoot, "skill-router", "SKILL.md"))).toBe(true);
    expect(fs.existsSync(path.join(globalRoot, "skill-router", "references", "map.txt"))).toBe(true);

    // Installed skills scanner reads back version from .tavi-store.json
    const installed = listInstalledSkills(undefined, globalRoot);
    expect(installed).toHaveLength(1);
    expect(installed[0]).toMatchObject({
      id: "skill-router",
      installedVersion: "1.2.0",
      installedRepo: "mibuchik/tavi-skills",
    });

    // Reject tampered SHA-256 without corrupting existing installation
    const tamperedSkill: StoreSkillItem = {
      ...skillItem,
      version: "1.3.0",
      files: [
        { path: "SKILL.md", sha256: "0".repeat(64), bytes: skillMd.length },
      ],
    };
    const badRes = await client.installSkill({
      repo: "mibuchik/tavi-skills",
      branch: "main",
      skill: tamperedSkill,
      scope: "global",
      globalSkillsDir: globalRoot,
      fetcher,
    });
    expect(badRes.ok).toBe(false);
    expect(badRes.error).toContain("SHA-256");
    // Original version 1.2.0 must remain intact!
    expect(listInstalledSkills(undefined, globalRoot)[0]?.installedVersion).toBe("1.2.0");

    // Clean uninstall
    const rmRes = client.uninstallSkill({
      skillId: "skill-router",
      scope: "global",
      globalSkillsDir: globalRoot,
    });
    expect(rmRes.ok).toBe(true);
    expect(listInstalledSkills(undefined, globalRoot)).toHaveLength(0);
  });

  it("always selects skill-router as recommended spotlight skill even if another featured skill precedes it", () => {
    const otherFeatured: StoreSkillItem = {
      id: "anti-slop-web-craft",
      name: "anti-slop-web-craft",
      description: "Studio web craft",
      category: "frontend-ui",
      tags: ["web-design"],
      version: "1.0.0",
      featured: true,
      path: "skills/anti-slop-web-craft",
      totalBytes: 1024,
      files: [{ path: "SKILL.md", sha256: "a".repeat(64), bytes: 1024 }],
    };
    const routerSkill: StoreSkillItem = {
      id: "skill-router",
      name: "skill-router",
      description: "Master skill dispatcher",
      category: "ai-agents",
      tags: ["router", "recommended"],
      version: "1.0.0",
      featured: true,
      path: "skills/skill-router",
      totalBytes: 2048,
      files: [{ path: "SKILL.md", sha256: "b".repeat(64), bytes: 2048 }],
    };

    expect(selectFeaturedStoreSkill([otherFeatured, routerSkill])?.id).toBe("skill-router");
    expect(selectFeaturedStoreSkill([otherFeatured])?.id).toBe("anti-slop-web-craft");
    expect(selectFeaturedStoreSkill([{ ...otherFeatured, featured: false }])).toBeNull();
  });

  it("appends cache-busting query parameter when force-refreshing marketplace.json", async () => {
    const requestedUrls: string[] = [];
    const manifestJson = JSON.stringify({
      schemaVersion: 1,
      name: "Tavi Skills Marketplace",
      repo: "mibuchik/tavi-skills",
      branch: "main",
      updatedAt: "2026-12-04T00:00:00Z",
      categories: [],
      skills: [],
    });
    const fetcher: BinaryFetcher = async (url) => {
      requestedUrls.push(url);
      return { ok: true, status: 200, bytes: new Uint8Array(Buffer.from(manifestJson, "utf-8")) };
    };

    const client = new SkillStoreClient();
    await client.fetchMarketplace({ repo: "mibuchik/tavi-skills", branch: "main", fetcher });
    await client.fetchMarketplace({ repo: "mibuchik/tavi-skills", branch: "main", force: true, fetcher });

    expect(requestedUrls).toHaveLength(2);
    expect(requestedUrls[0]).toBe("https://raw.githubusercontent.com/mibuchik/tavi-skills/main/marketplace.json");
    expect(requestedUrls[1]).toMatch(
      /^https:\/\/raw\.githubusercontent\.com\/mibuchik\/tavi-skills\/main\/marketplace\.json\?t=\d+$/,
    );
  });
});
