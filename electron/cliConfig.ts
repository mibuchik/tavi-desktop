import fs from "node:fs";
// The UMD entry resolves relative requires at runtime and cannot be bundled into main.cjs.
import { applyEdits, modify, parse, type ParseError } from "jsonc-parser/lib/esm/main";
import { defaultCliConfigPath } from "./profilePaths";

export function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

// Tavi Code accepts JSON and JSONC. Edit managed keys in place so user comments
// and formatting elsewhere in the selected profile survive provider updates.
export function cliConfig(configPath = defaultCliConfigPath()) {
  const stat = fs.lstatSync(configPath, { throwIfNoEntry: false });
  if (!stat?.isFile() || stat.size > 2_000_000) return;
  const original = fs.readFileSync(configPath, "utf-8");
  const errors: ParseError[] = [];
  const parsed: unknown = parse(original, errors, { allowTrailingComma: true });
  if (errors.length || !isRecord(parsed)) return;
  const providers = parsed.providers ?? {};
  if (!isRecord(providers)) return;
  let text = original;
  return {
    providers,
    localProvider: providers["tavi-turbo"] ? "tavi-turbo" : providers["xall-turbo"] ? "xall-turbo" : undefined,
    update(keys: string[], value: unknown) {
      const edits = modify(text, ["providers", ...keys], value, {
        formattingOptions: { insertSpaces: true, tabSize: 2 },
      });
      text = applyEdits(text, edits);
    },
    save(): boolean {
      if (text === original) return false;
      const tmp = `${configPath}.tmp-${process.pid}-${Date.now()}`;
      fs.writeFileSync(tmp, text, { encoding: "utf-8", mode: 0o600, flag: "wx" });
      fs.renameSync(tmp, configPath);
      return true;
    },
  };
}

// Use the provider actually configured in Code, including sessions saved
// before the migration. Never change a third-party model or its provider.
export function cliLaunchModel(spec: string, configPath = defaultCliConfigPath()): string {
  if (!/^(?:xall|tavi)-turbo\//.test(spec)) return spec;
  const provider = cliConfig(configPath)?.localProvider;
  return provider ? provider + spec.slice(spec.indexOf("/")) : spec;
}
