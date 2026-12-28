import { applyAppearance } from "./workspace";
import type { AppSettings } from "./types";

type Appearance = Pick<AppSettings, "theme" | "language" | "reduceMotion">;

export function canMove() {
  return !document.documentElement.hasAttribute("data-reduce-motion") &&
    !matchMedia("(prefers-reduced-motion: reduce)").matches && !document.hidden;
}

// A theme change starts at the actual control, including the keyboard-accessible
// command in the title bar. Never wait for the animation before persisting settings.
let reveal: ViewTransition | undefined;
let revision = 0;

export function revealAppearance(next: Appearance) {
  const root = document.documentElement;
  const token = ++revision;
  reveal?.skipTransition();
  reveal = undefined;
  if (root.dataset.theme === next.theme || next.reduceMotion || !canMove() ||
      !document.startViewTransition || !document.querySelector(".app-shell")) {
    applyAppearance(next);
    return;
  }

  const control = document.querySelector(".theme-grid .theme-card[aria-pressed=true]") ??
    document.querySelector(".appearance-toggle");
  const rect = control?.getBoundingClientRect();
  const x = rect?.width ? Math.round(rect.x + rect.width / 2) : innerWidth - 70;
  const y = rect?.height ? Math.round(rect.y + rect.height / 2) : 25;
  const radius = Math.ceil(Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y)));
  root.style.setProperty("--reveal-at", `${x}px ${y}px`);
  root.style.setProperty("--reveal-radius", radius + "px");
  const update = () => { if (revision === token) applyAppearance(next); };
  const transition = document.startViewTransition(update);
  reveal = transition;
  void transition.ready.catch(() => { /* A newer selection may skip this reveal. */ });
  void transition.finished.then(() => {
    if (reveal === transition) reveal = undefined;
  }, update);
}

// Only the decoration travels. The actual attachment and its controls are
// present immediately, including when reduced motion is enabled.
export function flyFile(source: HTMLButtonElement, name: string) {
  if (!canMove()) return;
  const stage = source.closest(".code-agent-stage");
  const sheet = source.querySelector(".file-sheet");
  if (!stage || !sheet) return;
  const from = sheet.getBoundingClientRect();
  const ink = getComputedStyle(sheet).color;
  requestAnimationFrame(() => {
    if (!source.isConnected || !canMove() || source.getAttribute("aria-pressed") !== "true") return;
    const chip = Array.from(stage.querySelectorAll(".composer-box .chip bdi")).find(
      (label) => label.getAttribute("title") === name,
    )?.parentElement;
    if (!chip) return;
    const to = chip.getBoundingClientRect();
    const dx = to.x + to.width / 2 - (from.x + from.width / 2);
    const dy = to.y + to.height / 2 - (from.y + from.height / 2);
    const tile = document.createElement("span");
    tile.className = "flying-file";
    tile.setAttribute("aria-hidden", "true");
    tile.style.cssText = `left:${from.x + from.width / 2}px;top:${from.y + from.height / 2}px;color:${ink}`;
    const point = (x: number, y: number, a: number, s: number) =>
      `translate(-50%,-50%) translate(${x}px,${y}px) rotate(${a}deg) scale(${s})`;
    document.body.append(tile);
    const flight = tile.animate([
      { transform: point(0, 0, -12, 1.15), opacity: 0.2 },
      { transform: point(dx * .28, dy * .12 - 28, -6, 1), opacity: 1, offset: .34 },
      { transform: point(dx * .88, dy * .76, 15, .75), opacity: .95, offset: .8 },
      { transform: point(dx, dy, 0, .35), opacity: 0 },
    ], { duration: 425, easing: "cubic-bezier(.24,.55,.34,1)" });
    void flight.finished.then(() => tile.remove(), () => tile.remove());
  });
}
