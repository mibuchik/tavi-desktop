import fs from "node:fs";
import { cliConfig, isRecord } from "./cliConfig";
import { defaultCliConfigPath } from "./profilePaths";
import path from "node:path";
import { parseExternalCodeModelSpec, providerEnvVarName } from "../src/lib/externalProviders";
import type { ExternalApiProvider } from "../src/lib/types";
import { defaultDataDir } from "./store";
import { normalizeEndpoint, normalizeProviderEndpoint, providerOrigin, type ProviderEndpoint } from "./endpoints";

interface StoredSecretEntry {
  encoding: "safeStorage" | "plain";
  value: string;
  binding?: { origin: string; protocol: ProviderEndpoint["protocol"] };
}

interface SecretFileData {
  version: 1;
  keys: Record<string, StoredSecretEntry>;
}

export interface SecretCipher {
  isStrongEncryptionAvailable(): boolean;
  encrypt(plain: string): string;
  decrypt(encoded: string): string;
}

/**
 * Resolve Electron safeStorage only when backed by a real OS keyring.
 * On Linux desktops without libsecret/kwallet, Electron silently falls back to
 * `basic_text` (a hardcoded static key), which provides no real confidentiality;
 * in that case we store strictly in a mode-0600 local file instead.
 */
export function createElectronSecretCipher(): SecretCipher | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const electron = require("electron") as {
      safeStorage?: {
        isEncryptionAvailable?: () => boolean;
        getSelectedStorageBackend?: () => string;
        encryptString?: (plain: string) => Buffer;
        decryptString?: (buf: Buffer) => string;
      };
    };
    const ss = electron?.safeStorage;
    if (!ss || typeof ss.isEncryptionAvailable !== "function") return null;
    return {
      isStrongEncryptionAvailable(): boolean {
        try {
          if (!ss.isEncryptionAvailable?.()) return false;
          if (process.platform === "linux" && typeof ss.getSelectedStorageBackend === "function") {
            const backend = ss.getSelectedStorageBackend();
            if (!backend || backend === "basic_text") return false;
          }
          return true;
        } catch {
          return false;
        }
      },
      encrypt(plain: string): string {
        return ss.encryptString!(plain).toString("base64");
      },
      decrypt(encoded: string): string {
        return ss.decryptString!(Buffer.from(encoded, "base64"));
      },
    };
  } catch {
    return null;
  }
}

export class ProviderSecretsStore {
  readonly filePath: string;
  private cipher: SecretCipher | null;
  private entries: Record<string, StoredSecretEntry>;

  constructor(filePath?: string, cipher?: SecretCipher | null) {
    this.filePath = filePath || path.join(defaultDataDir(), "provider-secrets.json");
    this.cipher = cipher === undefined ? createElectronSecretCipher() : cipher;
    this.entries = Object.assign(Object.create(null) as Record<string, StoredSecretEntry>, this.load());
  }

  private load(): Record<string, StoredSecretEntry> {
    if (!fs.existsSync(this.filePath)) return {};
    try {
      const parsed = JSON.parse(fs.readFileSync(this.filePath, "utf-8")) as Partial<SecretFileData>;
      if (parsed && typeof parsed.keys === "object" && parsed.keys) {
        return Object.assign(Object.create(null) as Record<string, StoredSecretEntry>, parsed.keys);
      }
      return {};
    } catch {
      return {};
    }
  }

  private persist(): void {
    const dir = path.dirname(this.filePath);
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    const payload: SecretFileData = { version: 1, keys: this.entries };
    const tmp = `${this.filePath}.tmp-${process.pid}-${Date.now()}`;
    fs.writeFileSync(tmp, JSON.stringify(payload, null, 2), { encoding: "utf-8", mode: 0o600, flag: "wx" });
    fs.renameSync(tmp, this.filePath);
    try {
      fs.chmodSync(this.filePath, 0o600);
    } catch {
      // Best-effort permission lock on platforms supporting chmod
    }
  }

  setKey(providerId: string, apiKey: string, endpoint?: ProviderEndpoint): void {
    const trimmed = apiKey.trim();
    if (!trimmed) {
      this.deleteKey(providerId);
      return;
    }
    const binding = endpoint ? { protocol: endpoint.protocol, origin: providerOrigin(endpoint) } : undefined;
    if (this.cipher?.isStrongEncryptionAvailable()) {
      this.entries[providerId] = {
        encoding: "safeStorage",
        value: this.cipher.encrypt(trimmed),
        binding,
      };
    } else {
      this.entries[providerId] = {
        encoding: "plain",
        value: trimmed,
        binding,
      };
    }
    this.persist();
  }

  getKey(providerId: string, endpoint: ProviderEndpoint): string | null {
    const entry = this.entries[providerId];
    if (!entry?.binding || entry.binding.protocol !== endpoint.protocol || entry.binding.origin !== providerOrigin(endpoint)) return null;
    if (typeof entry.value !== "string") return null;
    if (entry.encoding === "safeStorage") {
      if (!this.cipher) return null;
      try {
        return this.cipher.decrypt(entry.value).trim() || null;
      } catch {
        return null;
      }
    }
    return entry.value.trim() || null;
  }

  hasStoredKey(providerId: string): boolean {
    return Boolean(this.entries[providerId]);
  }

  needsBinding(providerId: string): boolean {
    return this.hasStoredKey(providerId) && !this.entries[providerId].binding;
  }

  bindKey(providerId: string, endpoint: ProviderEndpoint): void {
    if (!this.needsBinding(providerId)) throw new Error("Only unbound legacy keys can be approved this way");
    this.entries[providerId].binding = { origin: providerOrigin(endpoint), protocol: endpoint.protocol };
    this.persist();
  }

  deleteKey(providerId: string): void {
    if (!(providerId in this.entries)) return;
    delete this.entries[providerId];
    this.persist();
  }

  /**
   * Build process-scoped env vars (`TAVI_EXT_KEY_<SLUG>`) for spawning `tavi` CLI
   * without writing raw API keys into `~/.config/tavi/tavi.json`.
   */
  buildCodeEnvOverrides(providers: readonly ExternalApiProvider[], modelSpec: string): Record<string, string> {
    const selected = parseExternalCodeModelSpec(modelSpec, providers);
    if (!selected?.provider.enabled) return {};
    const { provider } = selected;
    const key = this.getKey(provider.id, provider);
    if (!key && this.hasStoredKey(provider.id)) throw new Error("Approve or replace this provider key in Settings → API");
    if (!key) return {};
    const envName = providerEnvVarName(provider.id);
    if (providers.some((other) => other.id !== provider.id && other.enabled && providerEnvVarName(other.id) === envName)) {
      throw new Error("Two providers share a Code credential environment name. Re-create one under a different name.");
    }
    return { [envName]: key };
  }
}

// Provider module IDs are part of the CLI config format.
function cliPackageForProtocol(protocol: ExternalApiProvider["protocol"], configPath: string): string {
  const scope = path.basename(configPath).startsWith("xall.") ? "@xall-ai" : "@aperfold";
  const adapter = protocol === "anthropic" ? "anthropic-compatible" :
    protocol === "gemini" ? "google" : "openai-compatible";
  return `${scope}/ai/providers/${adapter}`;
}

/**
 * Synchronize Desktop's managed external providers (`ext_*`) into `~/.config/tavi/tavi.json`
 * so the Code tab can run any external model via `tavi run -m ext_<slug>/<modelId>`.
 * Raw secrets are NEVER written to `tavi.json` — only `{env:TAVI_EXT_KEY_...}` references.
 */
export function syncExternalProvidersToCliConfig(
  providers: readonly ExternalApiProvider[],
  configPath: string = defaultCliConfigPath(),
): void {
  const config = cliConfig(configPath);
  if (!config) return;
  const stale = new Set(Object.keys(config.providers).filter(id => id.startsWith("ext_")));

  for (const p of providers) {
    if (!p.enabled || !p.id.startsWith("ext_") || p.models.length === 0) continue;
    let baseURL: string;
    try {
      baseURL = normalizeProviderEndpoint(p.baseUrl, p.protocol);
    } catch {
      continue;
    }
    const envVar = providerEnvVarName(p.id);
    const settings: Record<string, unknown> = {
      baseURL,
    };
    if (p.hasKey) {
      settings.apiKey = `{env:${envVar}}`;
    }

    const modelsMap: Record<string, unknown> = Object.create(null);
    for (const modelId of p.models) {
      modelsMap[modelId] = {
        modelID: modelId,
        name: `${modelId} (${p.name})`,
        limit: { context: 128000, output: 16384 },
        capabilities: { tools: true, input: ["text"], output: ["text"] },
      };
    }

    const providerBlock: Record<string, unknown> = {
      name: p.name,
      package: cliPackageForProtocol(p.protocol, configPath),
      settings,
      models: modelsMap,
    };
    if (p.hasKey) {
      providerBlock.env = [envVar];
    }
    stale.delete(p.id);
    if (JSON.stringify(config.providers[p.id]) !== JSON.stringify(providerBlock)) {
      config.update([p.id], providerBlock);
    }
  }

  for (const id of stale) config.update([id], undefined);
  config.save();
}

const LOCAL_MODEL_LIMITS: Record<string, { context: number; output: number }> = {
  "xallbi-nam:latest": { context: 1048576, output: 16384 },
  "xallmi-lem:latest": { context: 524288, output: 16384 },
  "xallbi-ion:latest": { context: 1048576, output: 16384 },
};

/**
 * Keep the local provider in `~/.config/tavi/tavi.json` routed through
 * the unified Tavi API gateway (e.g. `http://127.0.0.1:8787/v1`) instead of a single
 * backend port (`11435`), so local models and
 * exclusive VRAM unloading work identically in Code and Chat.
 * Never writes raw secrets — only `{file:<keyPath>}` references.
 */
export function syncLocalGatewayToCliConfig(
  apiUrl: string,
  keyPath: string,
  configPath: string = defaultCliConfigPath(),
): boolean {
  const config = cliConfig(configPath);
  if (!config?.localProvider) return false;
  const id = config.localProvider;
  const provider = config.providers[id];
  if (!isRecord(provider)) return false;

  let normalizedApi: string;
  try {
    normalizedApi = normalizeEndpoint(apiUrl);
  } catch {
    return false;
  }
  const desiredBaseUrl = normalizedApi.endsWith("/v1") ? normalizedApi : `${normalizedApi}/v1`;
  const cleanKeyPath = typeof keyPath === "string" ? keyPath.trim() : "";
  const desiredApiKey = cleanKeyPath ? `{file:${cleanKeyPath}}` : undefined;

  const settings = isRecord(provider.settings) ? provider.settings : {};
  if (settings.baseURL !== desiredBaseUrl) config.update([id, "settings", "baseURL"], desiredBaseUrl);
  if (desiredApiKey && settings.apiKey !== desiredApiKey) config.update([id, "settings", "apiKey"], desiredApiKey);

  const models = isRecord(provider.models) ? provider.models : {};
  for (const [modelId, targetLimit] of Object.entries(LOCAL_MODEL_LIMITS)) {
    const entry = models[modelId];
    if (!isRecord(entry)) continue;
    const keys = [id, "models", modelId];
    const limit = isRecord(entry.limit) ? entry.limit : {};
    if (limit.context !== targetLimit.context || limit.output !== targetLimit.output) {
      config.update([...keys, "limit"], { ...limit, ...targetLimit });
    }
    // A stale per-model URL would bypass the configured gateway.
    if (isRecord(entry.settings) && "baseURL" in entry.settings) {
      const tail = Object.keys(entry.settings).length === 1 ? ["settings"] : ["settings", "baseURL"];
      config.update([...keys, ...tail], undefined);
    }
  }
  return config.save();
}
