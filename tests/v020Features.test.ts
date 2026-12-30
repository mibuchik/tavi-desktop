import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { parseNvidiaSmiCsv, recommendModelFits } from "../electron/hardwareTelemetry";
import { isAllowedModelDownloadHost, ModelDownloadManager, OFFICIAL_TAVI_MODELS } from "../electron/modelManager";
import { classifyAuditScope, NetworkAuditLog } from "../electron/networkAudit";
import { buildRagContextBlock, importProjectFolder, searchProjectKnowledge, tokenizeForRag } from "../electron/ragIndex";
import { DesktopStore } from "../electron/store";
import type { ModelCatalogItem, Project } from "../src/lib/types";

const tempDirs: string[] = [];
function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch {
      // ignore cleanup error
    }
  }
});

describe("hardwareTelemetry", () => {
  it("parses nvidia-smi CSV lines accurately", () => {
    const csv = "NVIDIA GeForce RTX 4060 Laptop GPU, 8188, 5120, 3068, 37, 54\n";
    const gpus = parseNvidiaSmiCsv(csv);
    expect(gpus).toHaveLength(1);
    expect(gpus[0]).toMatchObject({
      vendor: "nvidia",
      name: "NVIDIA GeForce RTX 4060 Laptop GPU",
      totalMb: 8188,
      usedMb: 5120,
      freeMb: 3068,
      utilPct: 37,
      tempC: 54,
    });
  });

  it("recommends accurate fits across 6GB/16GB and 8GB/32GB hardware tiers", () => {
    const lowTier = recommendModelFits(6, 16);
    expect(lowTier["xallmi-lem"].badge).toBe("tight");
    expect(lowTier["xallbi-nam"].badge).toBe("insufficient");
    expect(lowTier["xallbi-ion"].badge).toBe("insufficient");

    const midTier = recommendModelFits(8, 32);
    expect(Object.keys(midTier).sort()).toEqual(["xallbi-ion", "xallbi-nam", "xallmi-lem"]);
    expect(midTier["xallmi-lem"].badge).toBe("hybrid");
    expect(midTier["xallbi-nam"].badge).toBe("ideal");
    expect(midTier["xallbi-ion"].badge).toBe("cpu-moe");

    const highTier = recommendModelFits(16, 64);
    expect(highTier["xallmi-lem"].badge).toBe("ideal");
  });
});

describe("networkAudit", () => {
  it("classifies local, registry, and cloud requests accurately", () => {
    expect(classifyAuditScope("http://127.0.0.1:8787/v1/messages")).toBe("local");
    expect(classifyAuditScope("https://huggingface.co/Aperfold/Fimno-1-9B-GGUF")).toBe("registry");
    expect(classifyAuditScope("https://api.openai.com/v1/chat/completions")).toBe("cloud");

    const log = new NetworkAuditLog(10);
    log.record({ url: "http://127.0.0.1:8787/v1/messages", method: "POST", status: 200, bytesOut: 1200 });
    log.record({ url: "https://api.openai.com/v1/chat/completions", method: "POST", status: 200, bytesOut: 850 });
    const snap = log.snapshot();
    expect(snap.localRequests).toBe(1);
    expect(snap.cloudRequests).toBe(1);
    expect(snap.cloudBytesOut).toBe(850);
    expect(snap.recent).toHaveLength(2);

    log.clear();
    expect(log.snapshot().cloudRequests).toBe(0);
  });
});

describe("modelManager", () => {
  it("strictly allowlists official download hosts", () => {
    expect(isAllowedModelDownloadHost("huggingface.co")).toBe(true);
    expect(isAllowedModelDownloadHost("cas-bridge.xethub.hf.co")).toBe(true);
    expect(isAllowedModelDownloadHost("evil.example.com")).toBe(false);
    expect(isAllowedModelDownloadHost("169.254.169.254")).toBe(false);
  });

  it.each([
    [0, "xallbi-nam-73b.gguf"],
    [1, "xallbi-ion-IQ4_XS.gguf"],
    [2, "xallmi-lem-Q4_K_M.gguf"],
  ] as const)("reuses an existing GGUF without downloading or renaming it (%s)", async (index, filename) => {
    const item = { ...OFFICIAL_TAVI_MODELS[index], previousReleases: undefined, sizeBytes: 4, sha256: crypto.createHash("sha256").update("GGUF").digest("hex") };
    const dir = makeTempDir("tavi-models-");
    const original = path.join(dir, filename);
    const current = path.join(dir, item.filename);
    fs.writeFileSync(original, "GGUF");
    const mgr = new ModelDownloadManager({ catalog: [item] });
    const network = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("unexpected download"));
    try {
      const status = (await mgr.listStatuses(dir))[0];
      expect(status.installed).toBe(true);
      expect(status.localPath).toBe(original);
      expect(status.llamaCmd).toContain(filename);
      expect(await mgr.startDownload(item.id, dir, () => {})).toMatchObject({ status: "done", localPath: original });
      expect(network).not.toHaveBeenCalled();
      expect(fs.existsSync(current)).toBe(false);
      fs.writeFileSync(current, "GGUF");
      expect((await mgr.listStatuses(dir))[0].localPath).toBe(current);
      expect(await mgr.deleteModel(item.id, dir, original)).toBe(false);
      expect(fs.existsSync(current)).toBe(true);
      expect(await mgr.deleteModel(item.id, dir)).toBe(true);
      expect(fs.existsSync(original)).toBe(true);
      expect((await mgr.listStatuses(dir))[0].localPath).toBe(original);
      expect(await mgr.deleteModel(item.id, dir)).toBe(true);
      expect(fs.existsSync(original)).toBe(false);
    } finally {
      network.mockRestore();
    }
  });

  function releaseFixture(previous: string, current: string): ModelCatalogItem {
    const hash = (data: string) => crypto.createHash("sha256").update(data).digest("hex");
    return {
      ...OFFICIAL_TAVI_MODELS[0],
      sizeBytes: current.length,
      sha256: hash(current),
      previousReleases: [{ sha256: hash(previous), sizeBytes: previous.length }],
    };
  }

  it.each([
    ["thread-1-73b.gguf", "GGU1"],
    ["xallbi-nam-73b.gguf", "GGU1"],
    ["thread-1-73b.gguf", "GGU1-older"],
  ])("keeps a previous release at %s (%s) usable during and after an update", async (filename, old) => {
    const item = releaseFixture(old, "GGU2");
    const mgr = new ModelDownloadManager({ catalog: [item] });
    const dir = makeTempDir("tavi-models-");
    const previous = path.join(dir, filename);
    fs.writeFileSync(previous, old);
    const parts = [
      previous + ".part",
      path.join(dir, item.filename + ".part"),
      path.join(dir, item.filename + "." + item.previousReleases![0].sha256 + ".part"),
    ];
    for (const part of parts) fs.writeFileSync(part, "GG");
    const network = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("GGU2"));
    try {
      expect((await mgr.listStatuses(dir))[0]).toMatchObject({
        installed: true, previousRelease: true, localPath: previous, localSizeBytes: old.length, partialBytes: 0,
        llamaCmd: expect.stringContaining(filename),
      });
      const result = await mgr.startDownload(item.id, dir, () => {});
      expect(result.status).toBe("done");
      expect(network.mock.calls[0][1]?.headers).not.toHaveProperty("Range");
      expect(fs.readFileSync(previous, "utf8")).toBe(old);
      for (const part of parts) expect(fs.readFileSync(part, "utf8")).toBe("GG");
      expect(result.localPath).not.toBe(previous);
      expect(fs.readFileSync(result.localPath!, "utf8")).toBe("GGU2");
      const restarted = new ModelDownloadManager({ catalog: [item] });
      expect((await restarted.listStatuses(dir))[0]).toMatchObject({
        installed: true, previousRelease: false, localPath: result.localPath,
        llamaCmd: expect.stringContaining(path.basename(result.localPath!)),
      });
      expect((await restarted.startDownload(item.id, dir, () => {})).localPath).toBe(result.localPath);
      expect(network).toHaveBeenCalledTimes(1);
      expect(await restarted.deleteModel(item.id, dir, result.localPath)).toBe(true);
      expect((await restarted.listStatuses(dir))[0].localPath).toBe(previous);
    } finally {
      network.mockRestore();
    }
  });

  it("resumes only the partial for this SHA-256, validating Content-Range", async () => {
    const dir = makeTempDir("tavi-models-");
    const item = releaseFixture("GGU1", "GGU2");
    const mgr = new ModelDownloadManager({ catalog: [item] });
    const partial = path.join(dir, item.filename + "." + item.sha256 + ".part");
    fs.writeFileSync(partial, "GG");
    const network = vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response("U1", { status: 206, headers: { "Content-Range": "bytes 1-2/4" } }))
      .mockResolvedValueOnce(new Response("U2", { status: 206, headers: { "Content-Range": "bytes 2-3/4" } }));
    try {
      expect((await mgr.listStatuses(dir))[0].partialBytes).toBe(2);
      expect((await mgr.startDownload(item.id, dir, () => {})).status).toBe("error");
      expect(fs.readFileSync(partial, "utf8")).toBe("GG");
      expect((await mgr.startDownload(item.id, dir, () => {})).status).toBe("done");
      expect(network).toHaveBeenCalledWith(item.downloadUrl, expect.objectContaining({
        headers: expect.objectContaining({ Range: "bytes=2-" }),
      }));
      expect(fs.existsSync(partial)).toBe(false);
      expect(fs.readFileSync(path.join(dir, item.filename), "utf8")).toBe("GGU2");
    } finally {
      network.mockRestore();
    }
  });

  it("leaves a resumable partial intact when the Hub points to a different release", async () => {
    const dir = makeTempDir("tavi-models-");
    const item = releaseFixture("GGU1", "GGU2");
    const mgr = new ModelDownloadManager({ catalog: [item] });
    const partial = path.join(dir, item.filename + "." + item.sha256 + ".part");
    fs.writeFileSync(partial, "GG");
    const network = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(new Response(null, {
      status: 302,
      headers: {
        "x-linked-etag": `"${item.previousReleases![0].sha256}"`,
        location: "https://cdn-lfs.hf.co/test",
      },
    })).mockRejectedValue(new Error("followed unexpected redirect"));
    try {
      const result = await mgr.startDownload(item.id, dir, () => {});
      expect(result.status).toBe("error");
      expect(network).toHaveBeenCalledTimes(1);
      expect(fs.readFileSync(partial, "utf8")).toBe("GG");
    } finally {
      network.mockRestore();
    }
  });

  it("finds older versioned files and reports the hash of the exact local release", async () => {
    const dir = makeTempDir("tavi-models-");
    const item = releaseFixture("old", "new");
    const sha256 = crypto.createHash("sha256").update("older").digest("hex");
    item.previousReleases = [...item.previousReleases!, { sha256, sizeBytes: 5 }];
    const local = path.join(dir, `thread-1-73b-${sha256.slice(0, 12)}.gguf`);
    fs.writeFileSync(local, "older");
    const mgr = new ModelDownloadManager({ catalog: [item] });
    expect((await mgr.listStatuses(dir))[0]).toMatchObject({
      previousRelease: true, localSha256: sha256, localSizeBytes: 5, localPath: local,
    });
  });

  it("requires a full GGUF hash for the current and every previous release", async () => {
    const dir = makeTempDir("tavi-models-");
    const header = "G".repeat(1024);
    const item = releaseFixture(header + "old", header + "new");
    const mgr = new ModelDownloadManager({ catalog: [item] });
    const local = path.join(dir, item.filename);
    fs.writeFileSync(local, header + "bad");
    expect((await mgr.listStatuses(dir))[0].installed).toBe(false);
    fs.writeFileSync(local, header + "old");
    expect((await mgr.listStatuses(dir))[0]).toMatchObject({ installed: true, previousRelease: true });
    fs.writeFileSync(local, header + "new");
    expect((await mgr.listStatuses(dir))[0]).toMatchObject({ installed: true, previousRelease: false });
    fs.writeFileSync(local, header + "bad");
    expect(await mgr.deleteModel(item.id, dir, local)).toBe(false);
    expect(fs.readFileSync(local, "utf8")).toBe(header + "bad");
  });

  it("does not overwrite an unrelated same-size file or accept a bad digest", async () => {
    const dir = makeTempDir("tavi-models-");
    const item = releaseFixture("GGU1", "GGU2");
    const mgr = new ModelDownloadManager({ catalog: [item] });
    const local = path.join(dir, item.filename);
    fs.writeFileSync(local, "USER");
    const network = vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response("GGU1"))
      .mockResolvedValueOnce(new Response("GGU2"));
    try {
      expect((await mgr.listStatuses(dir))[0].installed).toBe(false);
      expect((await mgr.startDownload(item.id, dir, () => {})).error).toContain("SHA-256");
      expect(fs.readFileSync(local, "utf8")).toBe("USER");
      const result = await mgr.startDownload(item.id, dir, () => {});
      expect(result.status).toBe("done");
      expect(result.localPath).not.toBe(local);
      expect(fs.readFileSync(local, "utf8")).toBe("USER");
    } finally {
      network.mockRestore();
    }
  });

  it("downloads, verifies SHA-256 atomically, and rejects corrupted payloads", async () => {
    const payload = Buffer.from("TAVI-GGUF-TEST-BINARY-PAYLOAD-1234567890");
    const goodSha = crypto.createHash("sha256").update(payload).digest("hex");
    let serveCorrupt = false;

    const server = http.createServer((_req, res) => {
      const body = serveCorrupt ? Buffer.from("CORRUPTED-BYTES") : payload;
      res.writeHead(200, { "Content-Length": String(body.length) });
      res.end(body);
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const addr = server.address();
    if (!addr || typeof addr === "string") throw new Error("Failed to bind mock server");
    const baseUrl = `http://127.0.0.1:${addr.port}/model.gguf`;

    const dir = makeTempDir("tavi-models-");
    const catalog: ModelCatalogItem[] = [
      {
        id: "test-model",
        name: "Test Model",
        family: "9B",
        quantLabel: "Q4",
        hfRepo: "Aperfold/Test",
        filename: "test-model.gguf",
        downloadUrl: baseUrl,
        sizeBytes: payload.length,
        sha256: goodSha,
        contextLabel: "256K",
        speedLabel: "58 t/s",
        minVramGb: 6,
        minRamGb: 16,
        llamaCmd: "llama-server -m test-model.gguf",
        ollamaCmd: "ollama run test",
      },
    ];
    const mgr = new ModelDownloadManager({ catalog });

    try {
      // 1. Corrupt hash must fail and clean up .part file
      serveCorrupt = true;
      const badRes = await mgr.startDownload("test-model", dir, () => {});
      expect(badRes.status).toBe("error");
      expect(badRes.error).toContain("SHA-256 verification failed");
      expect(fs.existsSync(path.join(dir, "test-model.gguf"))).toBe(false);

      // 2. Valid hash succeeds and installs atomically
      serveCorrupt = false;
      const okRes = await mgr.startDownload("test-model", dir, () => {});
      expect(okRes.status).toBe("done");
      expect(fs.existsSync(path.join(dir, "test-model.gguf"))).toBe(true);
      const list = await mgr.listStatuses(dir);
      expect(list[0].installed).toBe(true);

      // 3. Delete removes model cleanly
      expect(await mgr.deleteModel("test-model", dir)).toBe(true);
      expect(fs.existsSync(path.join(dir, "test-model.gguf"))).toBe(false);
    } finally {
      server.close();
    }
  });
});

describe("ragIndex (local BM25 + folder import)", () => {
  it("tokenizes Cyrillic, Latin, and camelCase identifiers and retrieves ranked citations", () => {
    expect(tokenizeForRag("Оптимизация queueManager и VRAM")).toEqual([
      "оптимизация",
      "queue",
      "manager",
      "vram",
    ]);

    const project: Project = {
      id: "prj_1",
      name: "Tavi Docs",
      description: "",
      systemPrompt: "",
      ragEnabled: true,
      files: [
        {
          id: "f1",
          name: "docs/architecture.md",
          content: "Line 1 intro\nDeltaNet recurrent gates require Q8_0 precision to avoid degradation.\nEnd of file.",
          size: 100,
          addedAt: 1,
        },
        {
          id: "f2",
          name: "docs/deploy.md",
          content: "Deploy static Astro build to Vercel with strict Content-Security-Policy header.",
          size: 80,
          addedAt: 1,
        },
        {
          id: "f3",
          name: "notes/ru-guide.md",
          content: "Настройка локальной очереди запросов и защита от переполнения видеопамяти на 8 ГБ GPU.",
          size: 120,
          addedAt: 1,
        },
        {
          id: "f4",
          name: "src/extra.ts",
          content: "export const unusedHelper = 42;",
          size: 32,
          addedAt: 1,
        },
      ],
      createdAt: 1,
      updatedAt: 1,
    };

    const hitsEn = searchProjectKnowledge(project.files, "DeltaNet Q8_0 precision", 3);
    expect(hitsEn.length).toBeGreaterThan(0);
    expect(hitsEn[0].fileName).toBe("docs/architecture.md");
    expect(hitsEn[0].startLine).toBe(1);

    const hitsRu = searchProjectKnowledge(project.files, "переполнения видеопамяти GPU", 3);
    expect(hitsRu.length).toBeGreaterThan(0);
    expect(hitsRu[0].fileName).toBe("notes/ru-guide.md");

    const ctx = buildRagContextBlock(project, "DeltaNet Q8_0");
    expect(ctx.citations.length).toBeGreaterThan(0);
    expect(ctx.contextBlock).toContain("docs/architecture.md");
  });

  it("imports a local folder safely while skipping node_modules and symlinks", async () => {
    const root = makeTempDir("tavi-rag-folder-");
    fs.mkdirSync(path.join(root, "docs"), { recursive: true });
    fs.mkdirSync(path.join(root, "node_modules", "pkg"), { recursive: true });
    fs.writeFileSync(path.join(root, "docs", "guide.md"), "# Guide\nAperfold Pack keeps 0% 2-bit weights.\n", "utf-8");
    fs.writeFileSync(path.join(root, "node_modules", "pkg", "ignored.js"), "console.log('ignore');", "utf-8");

    const outside = makeTempDir("tavi-rag-outside-");
    fs.writeFileSync(path.join(outside, "secret.txt"), "top secret", "utf-8");
    fs.symlinkSync(path.join(outside, "secret.txt"), path.join(root, "leak.txt"));

    const imported = await importProjectFolder(root);
    expect(imported.files.map((f) => f.name)).toEqual(["docs/guide.md"]);
    expect(imported.skippedCount).toBeGreaterThanOrEqual(1);
  });
});

describe("DesktopStore forkThread & promoteCompareWinner", () => {
  it("forks a conversation up to a chosen message without mutating the original", () => {
    const dir = makeTempDir("tavi-store-");
    const store = new DesktopStore(path.join(dir, "state.json"));
    const thr = store.createThread({ title: "Main chat", model: "xallmi-lem" });
    store.appendMessage(thr.id, { id: "m1", role: "user", content: "First Q", createdAt: 1 });
    store.appendMessage(thr.id, { id: "m2", role: "assistant", content: "First A", createdAt: 2 });
    store.appendMessage(thr.id, { id: "m3", role: "user", content: "Second Q", createdAt: 3 });

    const forked = store.forkThread(thr.id, "m2");
    expect(forked).not.toBeNull();
    expect(forked!.messages).toHaveLength(2);
    expect(forked!.forkedFromThreadId).toBe(thr.id);
    expect(forked!.forkedFromMessageId).toBe("m2");
    expect(forked!.title).toContain("(branch)");
    expect(store.getThread(thr.id)!.messages).toHaveLength(3);

    const promoted = store.promoteCompareWinner({
      prompt: "Compare prompt",
      answer: "Winner answer",
      model: "xallbi-ion",
      effort: "high",
      metrics: { tokensPerSec: 18.5, ttftMs: 420, outputTokens: 120, isLocal: true },
    });
    expect(promoted.messages).toHaveLength(2);
    expect(promoted.messages[1].metrics?.tokensPerSec).toBe(18.5);
  });
});
