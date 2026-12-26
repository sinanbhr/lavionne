/** Tema süsleri için ortak SVG şekilleri (sunucu ve istemci bileşenlerinde kullanılır). */
import type { ThemeMotif } from "@/lib/theme-presets";

export const MOTIF_COLORS: Record<ThemeMotif, string[]> = {
  kar: ["#8e1f2a", "#c9a24a", "#efe6d2", "#1f3b2d"],
  kalp: ["#9b3d4a", "#c46a77", "#e3a4ac"],
  yaprak: ["#e7b7a8", "#f2d5c4", "#d68f8a", "#fff3e6"],
};
const HL: Record<string, string> = { "#8e1f2a": "#c24452", "#c9a24a": "#f2dc95", "#efe6d2": "#ffffff", "#1f3b2d": "#3f7a5c", "#9b3d4a": "#d0717e", "#c46a77": "#eba3ad", "#e3a4ac": "#f8d6da", "#e7b7a8": "#f8ddd2", "#f2d5c4": "#fff0e6", "#d68f8a": "#f0bfb9", "#fff3e6": "#ffffff" };

export function Gradients({ id }: { id: string }) {
  return (
    <defs>
      {Object.entries(HL).map(([c, h]) => (
        <radialGradient key={c} id={`${id}${c.slice(1)}`} cx="35%" cy="30%" r="75%"><stop offset="0" stopColor={h} /><stop offset="1" stopColor={c} /></radialGradient>
      ))}
    </defs>
  );
}

export const heartPath = (x: number, y: number, s: number) =>
  `M${x} ${y + s * 0.3}C${x - s * 0.1} ${y - s * 0.15} ${x - s * 0.55} ${y - s * 0.1} ${x - s * 0.5} ${y + s * 0.25}C${x - s * 0.45} ${y + s * 0.55} ${x} ${y + s * 0.75} ${x} ${y + s * 0.85}C${x} ${y + s * 0.75} ${x + s * 0.45} ${y + s * 0.55} ${x + s * 0.5} ${y + s * 0.25}C${x + s * 0.55} ${y - s * 0.1} ${x + s * 0.1} ${y - s * 0.15} ${x} ${y + s * 0.3}Z`;

export function Flower({ x, y, r, col }: { x: number; y: number; r: number; col: string }) {
  return (
    <g>
      {[0, 1, 2, 3, 4].map((i) => {
        const a = (i * 72 * Math.PI) / 180, cx = x + Math.cos(a) * r * 0.6, cy = y + Math.sin(a) * r * 0.6;
        return <ellipse key={i} cx={cx} cy={cy} rx={r * 0.55} ry={r * 0.38} transform={`rotate(${i * 72} ${cx} ${cy})`} fill={col} opacity={0.95} />;
      })}
      <circle cx={x} cy={y} r={r * 0.28} fill="#c9a24a" />
    </g>
  );
}

/** Tek süs: yılbaşı topu, kalp veya çiçek demeti. */
export function Ornament({ motif, x, y, r, col, gid }: { motif: ThemeMotif; x: number; y: number; r: number; col: string; gid: string }) {
  if (motif === "kar") return (
    <g>
      <rect x={x - r * 0.3} y={y - r - 4} width={r * 0.6} height={6} rx={1.5} fill="#c9a24a" />
      <circle cx={x} cy={y} r={r} fill={`url(#${gid}${col.slice(1)})`} />
      <path d={`M${x - r * 0.8} ${y} Q${x} ${y + r * 0.35} ${x + r * 0.8} ${y}`} stroke="#ffffff55" fill="none" strokeWidth={1.2} />
    </g>
  );
  if (motif === "kalp") return <path d={heartPath(x, y - r * 0.7, r * 2.1)} fill={`url(#${gid}${col.slice(1)})`} />;
  return (
    <g>
      <Flower x={x} y={y} r={r * 0.9} col={col} />
      <Flower x={x - r * 0.9} y={y + r * 0.6} r={r * 0.6} col="#f2d5c4" />
      <path d={`M${x + r * 0.6} ${y + r * 0.2} q${r} ${r * 0.2} ${r * 1.3} ${r * 1.2}`} stroke="#7d8a6a" strokeWidth={3} fill="none" />
    </g>
  );
}

/** Açılış görselinin üstünde asılı süsler (yüzde konumlu, sabit oranlı). */
export function HangingOrnaments({ motif }: { motif: ThemeMotif }) {
  const cols = MOTIF_COLORS[motif];
  const items = [[8, 90], [16, 150], [25, 70], [82, 120], [92, 80]] as const;
  return (
    <div className="lv-tema-hang" aria-hidden="true">
      {items.map(([x, len], i) => {
        const r = motif === "kar" ? (i % 2 ? 20 : 26) : i % 2 ? 14 : 18;
        const h = len + r * 2 + 30;
        return (
          <svg key={i} className="lv-tema-sw" style={{ left: `${x}%`, animationDelay: `${-i * 1.3}s` }} width={80} height={h} viewBox={`-40 0 80 ${h}`}>
            <Gradients id={`h${i}`} />
            <line x1={0} y1={0} x2={0} y2={len} stroke={motif === "kalp" ? "#9b3d4a" : "#c9a24a"} strokeWidth={motif === "kalp" ? 2 : 1.2} />
            {motif === "kalp" ? <path d="M0 6 l-12 -6 l0 12z M0 6 l12 -6 l0 12z" fill="#9b3d4a" /> : null}
            <Ornament motif={motif} x={0} y={len + (motif === "kar" ? 24 : 20)} r={r} col={cols[(i + 1) % cols.length]!} gid={`h${i}`} />
          </svg>
        );
      })}
    </div>
  );
}
