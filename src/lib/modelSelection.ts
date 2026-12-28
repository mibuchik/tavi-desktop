// Public names change independently of gateway IDs, stored chats and GGUF filenames.
export const MODEL_NAMES = {
  "xallbi-nam": "Thread 1",
  "xallbi-ion": "Dabl 1",
  "xallmi-lem": "Fimno 1",
} as const;

export const BUILTIN_MODELS = Object.entries(MODEL_NAMES).map(([value, label]) => ({ value, label }));

const LOCAL_LABELS = { ...MODEL_NAMES, "xall-auto": "Auto" } as const;
const FALLBACK_MODEL = "xallmi-lem";

type LocalModelId = keyof typeof LOCAL_LABELS;

const localAliases = new Map<string, LocalModelId>([
  ["xallbi-nam-73b", "xallbi-nam"],
  ["xall-fast", "xall-auto"],
  ["auto", "xall-auto"],
]);
for (const id of Object.keys(MODEL_NAMES) as Array<keyof typeof MODEL_NAMES>) {
  const short = id.split("-")[1];
  const name = MODEL_NAMES[id].toLowerCase();
  for (const alias of [short, "xall-" + short, name, name.split(" ")[0], name.replace(" ", "-")]) localAliases.set(alias, id);
}

function localKey(spec: string): string {
  // Only strip known local prefixes. External providers can use similar model names.
  return spec.trim().toLowerCase().replace(/^(?:tavi-turbo|tavi-api|tavi|xall-turbo|xall-api|xall|ollama)\//, "").split(/[:#]/, 1)[0];
}

export function localModelId(spec: string): LocalModelId | undefined {
  const id = localKey(spec);
  if (Object.hasOwn(LOCAL_LABELS, id)) return id as LocalModelId;
  if (/^ollama\//i.test(spec.trim())) return undefined;
  return localAliases.get(id);
}

export function localModelLabel(spec: string): string | undefined {
  const id = localModelId(spec);
  return id && LOCAL_LABELS[id];
}

export function isTaviModel(spec: string): boolean {
  return localModelId(spec) !== undefined;
}

// Only the built-in namespace belongs to our catalog. Never redirect a custom provider.
function needsFallback(spec: string): boolean {
  if (typeof spec !== "string" || !spec.trim()) return true;
  const key = localKey(spec);
  if (localModelId(spec)) return false;
  if (/^ollama\//i.test(spec.trim())) return /^xall(?:mi|bi)-[a-z]{3}$/.test(key);
  return /^xall(?:mi|bi)?-[^/]+$/.test(key) ||
    (/^(?:tavi-turbo|tavi|tavi-api|xall-turbo|xall|xall-api)\//i.test(spec.trim()) && /^[a-z]{3}$/.test(key));
}

export function validatedChatModel(model: string): string {
  return needsFallback(model) ? FALLBACK_MODEL : model;
}

export function validatedCodeModel(spec: string): string {
  return needsFallback(spec) ? codeModelSpec(FALLBACK_MODEL) : spec;
}

export function codeModelSpec(id: string): string {
  return `tavi-turbo/${id}:latest`;
}

export function defaultCodeModelSpec(model: string): string {
  const id = localModelId(model);
  return codeModelSpec(id && Object.hasOwn(MODEL_NAMES, id) ? id : FALLBACK_MODEL);
}

export function selectBuiltin(args: string, current: string, view: "chat" | "code"): string {
  const text = args.trim().toLowerCase();
  const spec = view === "code" ? codeModelSpec : (id: string) => id;
  if (!text) {
    const id = localModelId(current);
    const index = BUILTIN_MODELS.findIndex(({ value }) => value === id);
    return spec(BUILTIN_MODELS[(index + 1) % BUILTIN_MODELS.length].value);
  }
  if (text === "auto" || text === "xall-auto") return view === "chat" ? "xall-auto" : current;

  const match = BUILTIN_MODELS.find(({ value, label }) => {
    const [name, version] = label.toLowerCase().split(" ");
    return [name, name + version, label.toLowerCase(), name + "-" + version,
      codeModelSpec(value), `xall-turbo/${value}:latest`, value, value.replace("-", " "), value.split("-")[1]].includes(text);
  });
  if (match) return spec(match.value);
  if (/^(?:73b?|moa)$/.test(text)) return spec("xallbi-nam");
  if (/^35b?$/.test(text)) return spec("xallbi-ion");
  if (/^9b?$/.test(text)) return spec("xallmi-lem");
  return current;
}
