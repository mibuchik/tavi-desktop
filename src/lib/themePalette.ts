import type { AppTheme } from "./types";

// Native windows and sandboxed previews cannot inherit the renderer's CSS custom properties.
export const themePalette = {
  "warm-paper": {
    canvas: "#fbf2e6", surface: "#fff9f1", text: "#332528", muted: "#71605a", accent: "#ad3c20",
  },
  "warm-charcoal": {
    canvas: "#191716", surface: "#24211f", text: "#f5ede6", muted: "#b4a297", accent: "#ffa17f",
  },
  "linear-graphite": {
    canvas: "#171719", surface: "#222225", text: "#f3f1ef", muted: "#a29fa1", accent: "#a8dfd5",
  },
} as const;

export function paletteFor(theme: AppTheme, lightOS: boolean) {
  if (theme === "warm-paper" || (theme === "system" && lightOS)) return themePalette["warm-paper"];
  return themePalette[theme === "linear-graphite" ? theme : "warm-charcoal"];
}
