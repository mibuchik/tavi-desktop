import crypto from "node:crypto";
import fs from "node:fs";
import { defaultModelsDir } from "./profilePaths";
export { defaultModelsDir };
import path from "node:path";
import type { ModelCatalogItem, ModelDownloadProgress, ModelItemStatus } from "../src/lib/types";
import type { NetworkAuditLog } from "./networkAudit";

import { OFFICIAL_TAVI_MODELS } from "../src/lib/modelCatalog";
export { OFFICIAL_TAVI_MODELS };

export function isAllowedModelDownloadHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  return (
    h === "huggingface.co" ||
    h.endsWith(".huggingface.co") ||
    h.endsWith(".hf.co") ||
    h.endsWith(".xethub.hf.co") ||
    h.endsWith(".cloudfront.net") ||
    h.endsWith(".amazonaws.com") ||
    h === "127.0.0.1" ||
    h === "localhost"
  );
}

export async function sha256File(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash("sha256");
    const stream = fs.createReadStream(filePath, { highWaterMark: 2 * 1024 * 1024 });
    stream.on("data", (chunk) => hash.update(chunk));
    stream.on("end", () => resolve(hash.digest("hex")));
    stream.on("error", reject);
  });
}

async function fetchWithSafeRedirects(
  item: ModelCatalogItem,
  headers: Record<string, string>,
  signal: AbortSignal,
  maxRedirects = 6,
): Promise<Response> {
  let current = item.downloadUrl;
  for (let i = 0; i <= maxRedirects; i++) {
    const parsed = new URL(current);
    const isLocal = parsed.hostname === "127.0.0.1" || parsed.hostname === "localhost";
    if (!isLocal && parsed.protocol !== "https:") {
      throw new Error(`Refusing insecure redirect protocol: ${parsed.protocol}`);
    }
    if (!isAllowedModelDownloadHost(parsed.hostname)) {
      throw new Error(`Blocked unexpected download redirect host: ${parsed.hostname}`);
    }
    const resp = await fetch(current, { headers, redirect: "manual", signal });
    // Only the Hub LFS metadata carries the file digest. CDN ETags may describe other data.
    const linked = resp.headers.get("x-linked-etag")?.replace(/^"|"$/g, "").toLowerCase();
    if (parsed.hostname === "huggingface.co" && linked && /^[0-9a-f]{64}$/.test(linked) &&
      linked !== item.sha256.toLowerCase()) {
      await resp.body?.cancel();
      throw new Error("The Hub points to another release. The local download was left unchanged.");
    }
    if (resp.status >= 300 && resp.status < 400) {
      await resp.body?.cancel();
      const loc = resp.headers.get("location");
      if (!loc) throw new Error(`Redirect (${resp.status}) missing Location header`);
      current = new URL(loc, current).toString();
      continue;
    }
    return resp;
  }
  throw new Error("Too many redirects while downloading model");
}

// Legacy names are local aliases only. Always fetch from the current Hub URL.
const previousFilenames = new Map([
  ["thread-1-73b.gguf", "xallbi-nam-73b.gguf"],
  ["dabl-1-IQ4_XS.gguf", "xallbi-ion-IQ4_XS.gguf"],
  ["fimno-1-Q4_K_M.gguf", "xallmi-lem-Q4_K_M.gguf"],
]);

function regularFileSize(file: string) {
  try {
    const stat = fs.lstatSync(file, { throwIfNoEntry: false });
    return stat?.isFile() ? stat.size : undefined;
  } catch {
    return undefined;
  }
}

function fileIdentity(file: string) {
  const stat = fs.lstatSync(file, { throwIfNoEntry: false, bigint: true });
  if (!stat?.isFile()) return;
  return {
    size: Number(stat.size),
    key: [stat.dev, stat.ino, stat.size, stat.mtimeNs, stat.ctimeNs].join(":"),
  };
}

// The full file digest is the release identifier. Share in-flight reads and
// cache only in memory, invalidating a digest when the file changes.
class LocalReleases {
  private hashes = new Map<string, { key: string; digest: Promise<string> }>();

  private async identify(file: string, item: ModelCatalogItem): Promise<string | undefined> {
    try {
      const before = fileIdentity(file);
      if (!before) return;
      const candidates = [item, ...(item.previousReleases ?? [])].filter((v) => v.sizeBytes === before.size);
      if (!candidates.length) return;
      let cached = this.hashes.get(file);
      if (cached?.key !== before.key) {
        cached = { key: before.key, digest: sha256File(file) };
        this.hashes.set(file, cached);
      }
      const actual = await cached.digest;
      if (fileIdentity(file)?.key !== before.key) return;
      if (candidates.some((v) => v.sha256.toLowerCase() === actual)) return actual;
    } catch {
      this.hashes.delete(file);
      // An unreadable file is never selected, replaced or removed.
    }
  }

  async modelPaths(dir: string, item: ModelCatalogItem) {
    const standard = path.join(dir, item.filename);
    const versioned = (sha: string) => standard.replace(/\.gguf$/i, `-${sha.slice(0, 12)}.gguf`);
    const previous = previousFilenames.get(item.filename);
    const paths = new Set([standard, versioned(item.sha256)]);
    for (const release of item.previousReleases ?? []) paths.add(versioned(release.sha256));
    if (previous) paths.add(path.join(dir, previous));
    let installedPath: string | undefined;
    let localSha256: string | undefined;
    for (const file of paths) {
      const digest = await this.identify(file, item);
      if (!digest) continue;
      const current = digest === item.sha256.toLowerCase();
      if (current || !installedPath) {
        installedPath = file;
        localSha256 = digest;
      }
      if (current) break;
    }
    return {
      installedPath, localSha256,
      previousRelease: !!localSha256 && localSha256 !== item.sha256.toLowerCase(),
      finalPath: fs.existsSync(standard) ? versioned(item.sha256) : standard,
      partPath: `${standard}.${item.sha256}.part`,
    };
  }
}

async function installVerified(partPath: string, finalPath: string) {
  // rename() can silently overwrite a local file that appeared during the transfer.
  try {
    await fs.promises.link(partPath, finalPath);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code ?? "";
    if (!["ENOTSUP", "EPERM", "ENOSYS", "EOPNOTSUPP"].includes(code)) throw err;
    await fs.promises.copyFile(partPath, finalPath, fs.constants.COPYFILE_EXCL);
  }
  await fs.promises.unlink(partPath);
}

export class ModelDownloadManager {
  private releases = new LocalReleases();
  private activeControllers = new Map<string, AbortController>();
  private progressState = new Map<string, ModelDownloadProgress>();
  private catalog: readonly ModelCatalogItem[];
  private audit?: NetworkAuditLog;

  constructor(opts?: { catalog?: readonly ModelCatalogItem[]; audit?: NetworkAuditLog }) {
    this.catalog = opts?.catalog ?? OFFICIAL_TAVI_MODELS;
    this.audit = opts?.audit;
  }

  getCatalog(): readonly ModelCatalogItem[] {
    return this.catalog;
  }

  async listStatuses(modelsDir: string): Promise<ModelItemStatus[]> {
    const dir = modelsDir || defaultModelsDir();
    return Promise.all(this.catalog.map(async (item) => {
      const { installedPath, previousRelease, localSha256, partPath } = await this.releases.modelPaths(dir, item);
      const filename = installedPath ? path.basename(installedPath) : item.filename;
      return {
        ...item,
        llamaCmd: item.llamaCmd.replace(item.filename, filename),
        installed: !!installedPath,
        previousRelease, localSha256,
        localPath: installedPath,
        localSizeBytes: installedPath ? regularFileSize(installedPath) ?? 0 : 0,
        partialBytes: installedPath && !previousRelease ? 0 : regularFileSize(partPath) ?? 0,
        activeProgress: this.progressState.get(item.id),
      };
    }));
  }

  async startDownload(
    modelId: string,
    modelsDir: string,
    onProgress: (ev: ModelDownloadProgress) => void,
  ): Promise<ModelDownloadProgress> {
    const item = this.catalog.find((m) => m.id === modelId);
    if (!item) throw new Error(`Unknown official model '${modelId}'`);
    const dir = modelsDir || defaultModelsDir();
    fs.mkdirSync(dir, { recursive: true, mode: 0o755 });
    const { installedPath, previousRelease, finalPath, partPath } = await this.releases.modelPaths(dir, item);

    // Another request may have started while verifying existing files.
    if (this.activeControllers.has(modelId)) {
      const cur = this.progressState.get(modelId);
      if (cur) return cur;
    }
    if (installedPath && !previousRelease) {
      const doneEv: ModelDownloadProgress = {
        modelId,
        status: "done",
        downloadedBytes: item.sizeBytes,
        totalBytes: item.sizeBytes,
        speedBps: 0,
        localPath: installedPath,
      };
      this.progressState.set(modelId, doneEv);
      onProgress(doneEv);
      return doneEv;
    }

    const resumeOffset = regularFileSize(partPath) ?? 0;
    const ctrl = new AbortController();
    this.activeControllers.set(modelId, ctrl);
    const emit = (ev: ModelDownloadProgress) => {
      this.progressState.set(modelId, ev);
      onProgress(ev);
    };

    emit({
      modelId,
      status: "downloading",
      downloadedBytes: resumeOffset,
      totalBytes: item.sizeBytes,
      speedBps: 0,
    });

    try {
      if (fs.existsSync(finalPath)) throw new Error("The destination already exists. Select a different model folder.");
      if (resumeOffset > item.sizeBytes) throw new Error("Partial download exceeds the expected model size");
      if (resumeOffset < item.sizeBytes) {
        await this.transfer(item, partPath, resumeOffset, ctrl.signal, emit);
      }
      const downloaded = regularFileSize(partPath) ?? 0;
      const totalBytes = item.sizeBytes;
      ctrl.signal.throwIfAborted();
      emit({
        modelId,
        status: "verifying",
        downloadedBytes: downloaded,
        totalBytes,
        speedBps: 0,
      });

      const actualHash = await sha256File(partPath);
      ctrl.signal.throwIfAborted();
      if (downloaded !== item.sizeBytes || actualHash.toLowerCase() !== item.sha256.toLowerCase()) {
        fs.unlinkSync(partPath);
        throw new Error(`SHA-256 verification failed (expected ${item.sha256.slice(0, 12)}..., got ${actualHash.slice(0, 12)}...)`);
      }

      await installVerified(partPath, finalPath);
      const doneEv: ModelDownloadProgress = {
        modelId,
        status: "done",
        downloadedBytes: downloaded,
        totalBytes: downloaded,
        speedBps: 0,
        localPath: finalPath,
      };
      emit(doneEv);
      return doneEv;
    } catch (err) {
      if (ctrl.signal.aborted) {
        const partSize = regularFileSize(partPath) ?? resumeOffset;
        const cancelEv: ModelDownloadProgress = {
          modelId,
          status: "cancelled",
          downloadedBytes: partSize,
          totalBytes: item.sizeBytes,
          speedBps: 0,
        };
        emit(cancelEv);
        return cancelEv;
      }
      const message = err instanceof Error ? err.message : String(err);
      const errEv: ModelDownloadProgress = {
        modelId,
        status: "error",
        downloadedBytes: regularFileSize(partPath) ?? 0,
        totalBytes: item.sizeBytes,
        speedBps: 0,
        error: message,
      };
      emit(errEv);
      return errEv;
    } finally {
      this.activeControllers.delete(modelId);
    }
  }

  private async transfer(
    item: ModelCatalogItem,
    partPath: string,
    resumeOffset: number,
    signal: AbortSignal,
    emit: (ev: ModelDownloadProgress) => void,
  ) {
    const headers: Record<string, string> = { "User-Agent": "Tavi-Desktop" };
    if (resumeOffset) headers.Range = `bytes=${resumeOffset}-`;
    const resp = await fetchWithSafeRedirects(item, headers, signal);
    this.audit?.record({ url: item.downloadUrl, method: "GET", status: resp.status, model: item.id, scope: "registry" });
    if (resp.status !== 200 && resp.status !== 206) throw new Error(`Download failed (HTTP ${resp.status})`);
    if (!resp.body) throw new Error("Empty response body from model host");
    const reader = resp.body.getReader();
    let file: fs.promises.FileHandle | undefined;
    try {
      const appending = resp.status === 206;
      const range = `bytes ${resumeOffset}-${item.sizeBytes - 1}/${item.sizeBytes}`;
      if (appending && resp.headers.get("content-range") !== range) {
        throw new Error("The server returned a different range or model size");
      }
      const stat = fs.lstatSync(partPath, { throwIfNoEntry: false });
      if ((resumeOffset && !stat) || (stat && (!stat.isFile() || stat.nlink !== 1 || stat.size !== resumeOffset))) {
        throw new Error("The partial download changed on disk");
      }
      const flags = fs.constants.O_WRONLY | fs.constants.O_APPEND | (fs.constants.O_NOFOLLOW || 0);
      file = await fs.promises.open(partPath, stat ? flags : "wx");
      if (stat && !appending) await file.truncate(0);
      let downloaded = appending ? resumeOffset : 0;
      let lastEmitTs = Date.now();
      let lastEmitBytes = downloaded;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!value?.byteLength) continue;
        if (downloaded + value.byteLength > item.sizeBytes) throw new Error("Response exceeds the expected model size");
        await file.writeFile(value);
        downloaded += value.byteLength;
        const now = Date.now();
        if (now - lastEmitTs >= 250) {
          const speedBps = Math.round((downloaded - lastEmitBytes) * 1000 / (now - lastEmitTs));
          emit({
            modelId: item.id,
            status: "downloading",
            downloadedBytes: downloaded,
            totalBytes: item.sizeBytes,
            speedBps,
            etaSec: speedBps > 0 ? Math.round((item.sizeBytes - downloaded) / speedBps) : undefined,
          });
          lastEmitTs = now;
          lastEmitBytes = downloaded;
        }
      }
    } finally {
      await file?.close();
      await reader.cancel().catch(() => {});
    }
  }

  cancelDownload(modelId: string): boolean {
    const ctrl = this.activeControllers.get(modelId);
    if (!ctrl) return false;
    ctrl.abort();
    return true;
  }

  async deleteModel(modelId: string, modelsDir: string, approvedPath?: string): Promise<boolean> {
    const item = this.catalog.find((m) => m.id === modelId);
    if (!item) return false;
    const dir = modelsDir || defaultModelsDir();
    const { installedPath, partPath } = await this.releases.modelPaths(dir, item);
    // A second copy may appear while the confirmation dialog is open.
    const target = installedPath ?? partPath;
    if (approvedPath !== undefined && approvedPath !== target) return false;
    this.cancelDownload(modelId);
    let removed = false;
    try {
      if (regularFileSize(target) !== undefined) {
        fs.unlinkSync(target);
        removed = true;
      }
    } catch {
      // Leave files in place if removal was denied.
    }
    this.progressState.delete(modelId);
    return removed;
  }

  shutdown(): void {
    for (const ctrl of this.activeControllers.values()) {
      ctrl.abort();
    }
    this.activeControllers.clear();
  }
}
