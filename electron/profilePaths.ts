import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// Keep existing profiles in place. Fresh installations use Tavi paths.
function preferred(current: string, legacy: string): string {
  return !fs.existsSync(current) && fs.existsSync(legacy) ? legacy : current;
}

function configHome(): string {
  return process.env.XDG_CONFIG_HOME || path.join(os.homedir(), ".config");
}

function dataHome(): string {
  return process.env.XDG_DATA_HOME || path.join(os.homedir(), ".local", "share");
}

export function electronProfilePath(current: string): string {
  // Chromium creates a Crashpad directory before main.ts runs. Only actual
  // profile state should take precedence over an existing installation.
  const root = path.dirname(current);
  const profiles = [current, path.join(root, "xall-desktop"), path.join(root, "XaLL Desktop")];
  return profiles.find(dir => ["Preferences", "Local Storage", "Local State"]
    .some(file => fs.existsSync(path.join(dir, file)))) ?? current;
}

export function defaultDataDir(): string {
  const profiles = ["tavi-desktop", "xall-desktop"].map(name => path.join(dataHome(), name));
  return profiles.find(dir => ["state.json", "provider-secrets.json", "plugins"]
    .some(entry => fs.existsSync(path.join(dir, entry)))) ?? profiles[0];
}

export function defaultConfigDir(): string {
  // Electron may have created its own empty profile in the same directory.
  const root = configHome();
  return path.dirname(preferred(path.join(root, "tavi-desktop", "mcp.json"), path.join(root, "xall-desktop", "mcp.json")));
}

export function defaultGatewayKey(): string {
  const root = configHome();
  return preferred(path.join(root, "tavi-api", "personal.key"), path.join(root, "xall-api", "personal.key"));
}

export function defaultModelsDir(): string {
  if (process.platform === "win32") {
    const root = process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local");
    return preferred(path.join(root, "Tavi", "models"), path.join(root, "XaLL", "models"));
  }
  return preferred(path.join(dataHome(), "tavi", "models"), path.join(dataHome(), "xall", "models"));
}

export function defaultCliConfigPath(): string {
  const root = preferred(path.join(configHome(), "tavi"), path.join(configHome(), "xall"));
  const names = ["tavi.jsonc", "tavi.json", "xall.jsonc", "xall.json"];
  const name = names.find(file => fs.existsSync(path.join(root, file)));
  return path.join(root, name ?? "tavi.json");
}

export function globalInstructionsPath(): string {
  const root = process.platform === "win32"
    ? process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming")
    : configHome();
  return preferred(path.join(root, "tavi", "AGENTS.md"), path.join(root, "xall", "AGENTS.md"));
}

export function resolveTaviBin(): string {
  const override = process.env.TAVI_BIN || process.env.TAVI_BIN_PATH || process.env.XALL_BIN;
  if (override) return override;
  const bin = path.join(os.homedir(), ".local", "bin");
  const candidates = ["tavi", "xall"].flatMap(name => {
    if (process.platform !== "win32") return [path.join(bin, name)];
    return [
      path.join(bin, name + ".exe"),
      process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, name + "-code", name + ".exe"),
      process.env.APPDATA && path.join(process.env.APPDATA, "npm", name + ".cmd"),
    ].filter((file): file is string => !!file);
  });
  return candidates.find(file => fs.existsSync(file)) ?? candidates[0];
}
