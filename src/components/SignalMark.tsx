import { useEffect, useRef } from "react";
import { TaviMark } from "./BrandMarks";

// Two ribbons of points converge on the brand mark. Draw once at display density.
// Animation changes only the composited layers and stops when the view is removed.
function paint(canvas: HTMLCanvasElement, layer: number) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  const width = 660;
  const height = 144;
  canvas.width = width * ratio;
  canvas.height = height * ratio;
  ctx.scale(ratio, ratio);
  ctx.translate(width / 2, height / 2);
  const color = getComputedStyle(canvas).color;
  ctx.fillStyle = color;
  for (const side of [-1, 1]) {
    for (let j = 0; j <= 22; j++) {
      const v = j / 22;
      for (let i = 0; i < 88; i++) {
        const t = i / 88;
        const bell = Math.pow(Math.sin(t * Math.PI), 0.6);
        const wave = (t * 1.75 + v * 0.23 + layer * 0.18) * Math.PI * 2;
        const x = 38 + t * 286;
        const y = (Math.sin(wave) * (9 + 15 * (1 - t)) + (v - 0.5) * 52) * bell;
        const bright = Math.pow(Math.abs(Math.cos(wave * 0.51)), 1.6);
        const size = (0.48 + 0.48 * bright) * (1 - t * 0.4);
        ctx.globalAlpha = (0.16 + 0.64 * (1 - v) + 0.16 * bright) * Math.pow(1 - t, 0.84);
        ctx.beginPath();
        ctx.arc(x * side, y * side, size, 0, 2 * Math.PI);
        ctx.fill();
      }
    }
  }
}

export function SignalMark() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = ref.current!;
    const draw = () => root.querySelectorAll("canvas").forEach(paint);
    draw();
    const observer = new MutationObserver(draw);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    const media = matchMedia("(prefers-color-scheme: light)");
    media.addEventListener("change", draw);
    const column = root.closest(".chat-column, .code-agent-stage");
    let timer = 0;
    const react = (e: Event) => {
      if (!(e.target instanceof HTMLTextAreaElement)) return;
      root.dataset.typing = "true";
      clearTimeout(timer);
      timer = window.setTimeout(() => { delete root.dataset.typing; }, 650);
    };
    column?.addEventListener("input", react);
    return () => {
      observer.disconnect();
      media.removeEventListener("change", draw);
      column?.removeEventListener("input", react);
      clearTimeout(timer);
    };
  }, []);
  return (
    <div className="signal-mark" ref={ref} aria-hidden>
      <canvas /><canvas />
      <TaviMark size={84} />
    </div>
  );
}
