import { memo, useMemo } from "react";

// Parametric contour lines are decorative identities, never performance charts.
export const ArenaMark = memo(function ArenaMark({ name, side }: { name: string; side: "a" | "b" }) {
  const contours = useMemo(() => {
    const seed = Array.from(name).reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 997, 0);
    const phase = seed * Math.PI / 499;
    const lobes = 3 + seed % 3;
    const direction = side === "a" ? 1 : -1;
    return Array.from({ length: 24 }, (_, index) => {
      const p = index / 23;
      const points = Array.from({ length: 160 }, (_, j) => {
        const theta = Math.PI * j / 80;
        const angle = theta + phase + direction * p * .9;
        const radius = (38 + p * 37) * (1 + .17 * Math.sin(lobes * theta + phase) + .08 * Math.sin(theta * 2 - 3 * p));
        const x = 110 + Math.cos(angle) * radius + direction * (1 - p) * 16;
        const y = 100 + .98 * Math.sin(angle) * radius - (1 - p) * 13;
        return x.toFixed(1) + "," + y.toFixed(1);
      });
      return "M" + points.join(" ") + "Z";
    });
  }, [name, side]);
  return (
    <svg className="arena-mark" aria-hidden viewBox="0 0 220 200" fill="none" stroke="currentColor">
      {contours.map((path, i) => <path key={i} d={path} strokeWidth={1.1} opacity={.92 - .024 * i} />)}
    </svg>
  );
});
