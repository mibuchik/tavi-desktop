import { Columns2, Cpu, FolderKanban, LayoutGrid, MessageSquare, SquareTerminal } from "lucide-react";
import type { UiStrings } from "./i18n";
import type { AppTheme, AppSettings, NavTab } from "./types";

export const destinations = [
  { id: "chat", key: "tabChat", icon: MessageSquare },
  { id: "code", key: "tabCode", icon: SquareTerminal },
  { id: "projects", key: "tabProjects", icon: FolderKanban },
  { id: "compare", key: "tabCompare", icon: Columns2 },
  { id: "models", key: "tabModels", icon: Cpu },
  { id: "store", key: "tabStore", icon: LayoutGrid },
] as const satisfies ReadonlyArray<{ id: NavTab; key: keyof UiStrings; icon: typeof Cpu }>;

export function displayName(title: string, t: UiStrings) {
  if (title === "New chat") return t.newChat;
  if (title === "New code chat") return t.newCodeChat;
  return title;
}

export function folderName(path: string) {
  return path.split(/[\\/]/).filter(Boolean).at(-1) || path;
}

export function applyAppearance({ theme, language, reduceMotion }: Pick<AppSettings, "theme" | "language" | "reduceMotion">) {
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.lang = language;
  root.toggleAttribute("data-reduce-motion", !!reduceMotion);
  document.querySelector('meta[name="color-scheme"]')?.setAttribute(
    "content", theme === "warm-paper" ? "light" : theme === "system" ? "light dark" : "dark",
  );
}

export function isLightTheme(theme: AppTheme, lightOS: boolean) {
  return theme === "warm-paper" || (theme === "system" && lightOS);
}

export function nextAppearance(theme: AppTheme, lightOS: boolean, lastDark?: AppTheme): AppTheme {
  if (!isLightTheme(theme, lightOS)) return "warm-paper";
  return lastDark === "linear-graphite" ? lastDark : "warm-charcoal";
}

export function filterCommands<T extends { title: string; detail: string; keywords?: string }>(items: T[], query: string) {
  const normalize = (s: string) => s.toLowerCase().replaceAll("ё", "е").trim();
  const needle = normalize(query);
  if (!needle) return items;
  const words = needle.split(/\s+/);
  return items
    .map((item) => {
      const title = normalize(item.title);
      const all = title + " " + normalize(item.detail + " " + (item.keywords ?? ""));
      const score = title === needle ? 0 : title.startsWith(needle) ? 1 : title.includes(needle) ? 2 :
        words.every((part) => all.includes(part)) ? 3 : 4;
      return { item, score };
    })
    .filter(({ score }) => score < 4)
    .sort((a, b) => a.score - b.score)
    .map(({ item }) => item);
}
