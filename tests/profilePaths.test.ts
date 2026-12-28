import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cliConfig, cliLaunchModel } from "../electron/cliConfig";
import {
  defaultCliConfigPath, defaultConfigDir, defaultDataDir, defaultGatewayKey, defaultModelsDir,
  electronProfilePath, globalInstructionsPath, resolveTaviBin,
} from "../electron/profilePaths";
import { ProviderSecretsStore, syncExternalProvidersToCliConfig, syncLocalGatewayToCliConfig } from "../electron/providerSecrets";
import { DesktopStore } from "../electron/store";
import { localModelLabel } from "../src/lib/modelSelection";

let home: string;
beforeEach(() => {
  home = fs.mkdtempSync(path.join(os.tmpdir(), "tavi-profile-"));
  for (const name of ["XDG_CONFIG_HOME", "XDG_DATA_HOME", "APPDATA", "LOCALAPPDATA"]) vi.stubEnv(name, home);
  for (const name of ["TAVI_BIN", "TAVI_BIN_PATH", "XALL_BIN"]) vi.stubEnv(name, undefined);
});
afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(home, { recursive: true, force: true });
});

function fixture(relative: string, text = "") {
  const file = path.join(home, relative);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
  return file;
}

it("prefers the current paths for fresh installs and supports existing CLI overrides", () => {
  expect(defaultDataDir()).toBe(path.join(home, "tavi-desktop"));
  expect(defaultConfigDir()).toBe(path.join(home, "tavi-desktop"));
  expect(defaultModelsDir()).toBe(path.join(home, process.platform === "win32" ? "Tavi" : "tavi", "models"));
  expect(defaultGatewayKey()).toBe(path.join(home, "tavi-api", "personal.key"));
  expect(defaultCliConfigPath()).toBe(path.join(home, "tavi", "tavi.json"));
  expect(globalInstructionsPath()).toBe(path.join(home, "tavi", "AGENTS.md"));
  vi.stubEnv("XALL_BIN", "legacy-bin");
  expect(resolveTaviBin()).toBe("legacy-bin");
  vi.stubEnv("TAVI_BIN", "new-bin");
  expect(resolveTaviBin()).toBe("new-bin");
});

it("resumes existing profiles, keys, Code sessions and model files without copying credentials", () => {
  const profile = path.dirname(fixture("XaLL Desktop/Preferences"));
  fixture("tavi-desktop/Crashpad/metadata");
  expect(electronProfilePath(path.join(home, "tavi-desktop"))).toBe(profile);
  const key = fixture("xall-api/personal.key", "fixture");
  const models = path.dirname(fixture((process.platform === "win32" ? "XaLL" : "xall") + "/models/previous.gguf"));
  const config = path.dirname(fixture("xall-desktop/mcp.json", "{}"));
  const instructions = fixture("xall/AGENTS.md");
  const cliSettings = fixture("xall/xall.json", "{}");
  const state = fixture("xall-desktop/state.json", JSON.stringify({
    version: 1, settings: { skillsRegistryRepo: "mibuchik/xall-skills", keyPath: key },
    codeSessions: [{ id: "local", workspaceDir: "", modelSpec: "xall-turbo/xallbi-ion:latest", xallSessionId: "previous" }],
  }));
  const store = new DesktopStore();
  expect(store.filePath).toBe(state);
  expect(store.getGatewaySettings()).toMatchObject({ keyPath: key, modelsDir: models, skillsRegistryRepo: "mibuchik/tavi-skills" });
  expect(store.getCodeSession("local")?.cliSessionId).toBe("previous");
  expect(defaultConfigDir()).toBe(config);
  expect(globalInstructionsPath()).toBe(instructions);
  expect(defaultCliConfigPath()).toBe(cliSettings);
  expect(new ProviderSecretsStore(undefined, null).filePath).toBe(path.join(path.dirname(state), "provider-secrets.json"));
  store.updateSettings({ skillsRegistryRepo: "custom/skills" });
  const reopened = new DesktopStore();
  expect(reopened.getSettings().skillsRegistryRepo).toBe("custom/skills");
  expect(reopened.getCodeSession("local")?.cliSessionId).toBe("previous");
  expect(fs.existsSync(path.join(home, "tavi-api"))).toBe(false);
});

it.each(["tavi-turbo", "xall-turbo"])("matches the configured %s provider and preserves unrelated JSONC", provider => {
  const file = fixture("tavi/tavi.jsonc", `{
    // User configuration
    "providers": {
      "${provider}": { "models": { "xallmi-lem:latest": {} } },
      "custom": { "options": [1,2,3] },
      "ext_retired": {},
    }
  }`);
  const lowerPriority = fixture("tavi/xall.json", "{}");
  expect(defaultCliConfigPath()).toBe(file);
  for (const saved of ["tavi-turbo", "xall-turbo"]) {
    const model = saved + "/xallmi-lem:latest#high";
    expect(localModelLabel(model)).toBe("Fimno 1");
    expect(cliLaunchModel(model)).toBe(provider + "/xallmi-lem:latest#high");
  }
  expect(cliLaunchModel("custom/xallmi-lem")).toBe("custom/xallmi-lem");
  syncExternalProvidersToCliConfig([]);
  expect(syncLocalGatewayToCliConfig("http://127.0.0.1:8787", defaultGatewayKey())).toBe(true);
  expect(syncLocalGatewayToCliConfig("http://127.0.0.1:8787", defaultGatewayKey())).toBe(false);
  const changed = fs.readFileSync(file, "utf8");
  expect(changed).toContain("// User configuration");
  expect(changed).not.toContain("ext_retired");
  expect(cliConfig()?.providers).toMatchObject({
    custom: { options: [1, 2, 3] },
    [provider]: { settings: { baseURL: "http://127.0.0.1:8787/v1", apiKey: "{file:" + defaultGatewayKey() + "}" } },
  });
  expect(fs.readFileSync(lowerPriority, "utf8")).toBe("{}");
});

it("does not rewrite an incomplete CLI configuration", () => {
  const config = fixture("tavi/tavi.jsonc", '{"providers": {');
  syncExternalProvidersToCliConfig([]);
  expect(syncLocalGatewayToCliConfig("http://127.0.0.1:8787", defaultGatewayKey())).toBe(false);
  expect(fs.readFileSync(config, "utf8")).toBe('{"providers": {');
});
