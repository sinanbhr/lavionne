import { formatTRY } from "@/lib/money";

const ACCENT = "#8a624c";
const PREV = "#a9a59b";

/** Küçük eğilim çizgisi (etkileşimsiz; değer kartın kendisinde yazılı). */
export function Sparkline({ values, label }: { values: number[]; label: string }) {
  if (values.length < 2) return null;
  const w = 120, h = 32, max = Math.max(1, ...values);
  const pts = values.map((v, i) => `${((i / (values.length - 1)) * w).toFixed(1)},${(h - 2 - (v / max) * (h - 4)).toFixed(1)}`).join(" ");
  return (
    <svg className="x-spark" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" role="img" aria-label={label}>
      <polygon points={`0,${h} ${pts} ${w},${h}`} fill={ACCENT} opacity=".10" />
      <polyline points={pts} fill="none" stroke={ACCENT} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

const dLabel = (ymd: string) => { const [, m, d] = ymd.split("-"); return `${Number(d)} ${["Oca", "Şub", "Mar", "Nis", "May", "Haz", "Tem", "Ağu", "Eyl", "Eki", "Kas", "Ara"][Number(m) - 1]}`; };
const short = (k: number) => { const tl = k / 100; return tl >= 1e6 ? `${(tl / 1e6).toLocaleString("tr-TR", { maximumFractionDigits: 1 })} mn ₺` : tl >= 1e3 ? `${(tl / 1e3).toLocaleString("tr-TR", { maximumFractionDigits: 1 })} bin ₺` : `${Math.round(tl)} ₺`; };

/** Satış eğilimi: bu dönem (çizgi + alan) ve önceki dönem (kesikli). Tek eksen, TL. */
export function TrendChart({ cur, prev }: { cur: { day: string; total: number; orders: number }[]; prev: { day: string; total: number }[] }) {
  const W = 760, H = 240, L = 56, R = 12, T = 14, B = 28;
  const n = cur.length;
  const max = Math.max(1, ...cur.map((d) => d.total), ...prev.map((d) => d.total));
  const nice = (() => { const p = Math.pow(10, Math.floor(Math.log10(max))); const s = [1, 2, 2.5, 5, 10].find((x) => x * p >= max)!; return s * p; })();
  const x = (i: number) => L + (n <= 1 ? (W - L - R) / 2 : (i / (n - 1)) * (W - L - R));
  const y = (v: number) => T + (1 - v / nice) * (H - T - B);
  const line = (arr: { total: number }[]) => arr.slice(0, n).map((d, i) => `${x(i).toFixed(1)},${y(d.total).toFixed(1)}`).join(" ");
  const ticks = [0, 0.5, 1].map((f) => f * nice);
  const xIdx = n <= 1 ? [0] : [...new Set([0, Math.floor((n - 1) / 2), n - 1])];
  const band = (W - L - R) / Math.max(1, n);
  return (
    <figure className="x-trend">
      <div className="x-legend" aria-hidden>
        <span><i style={{ background: ACCENT }} />Bu dönem</span>
        <span><i className="dash" style={{ borderColor: PREV }} />Önceki dönem</span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Günlük satış: bu dönem ve önceki dönem">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke="#e8e4dc" strokeWidth="1" />
            <text x={L - 8} y={y(t) + 4} textAnchor="end" className="x-ax">{short(t)}</text>
          </g>
        ))}
        {xIdx.map((i) => <text key={i} x={x(i)} y={H - 8} textAnchor={i === 0 ? "start" : i === n - 1 ? "end" : "middle"} className="x-ax">{dLabel(cur[i]!.day)}</text>)}
        {prev.length > 1 ? <polyline points={line(prev)} fill="none" stroke={PREV} strokeWidth="2" strokeDasharray="5 5" strokeLinejoin="round" /> : null}
        {n > 1 ? <polygon points={`${x(0)},${y(0)} ${line(cur)} ${x(n - 1)},${y(0)}`} fill={ACCENT} opacity=".08" /> : null}
        {n > 1 ? <polyline points={line(cur)} fill="none" stroke={ACCENT} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" /> : <circle cx={x(0)} cy={y(cur[0]?.total ?? 0)} r="5" fill={ACCENT} />}
        {cur.map((d, i) => (
          <g key={d.day} className="x-hit">
            <rect x={x(i) - band / 2} y={T} width={band} height={H - T - B} fill="transparent" />
            <line x1={x(i)} x2={x(i)} y1={T} y2={H - B} className="x-cross" />
            <circle cx={x(i)} cy={y(d.total)} r="4.5" fill={ACCENT} stroke="#fff" strokeWidth="2" className="x-dot" />
            <title>{`${dLabel(d.day)}: ${formatTRY(d.total)} · ${d.orders} sipariş${prev[i] ? ` (önceki dönem ${formatTRY(prev[i]!.total)})` : ""}`}</title>
          </g>
        ))}
      </svg>
    </figure>
  );
}

/** Yatay oran çubuğu (tek renk; değer metin olarak yanında). */
export function ShareBar({ pct }: { pct: number }) {
  return <span className="x-bar" aria-hidden><i style={{ width: `${Math.max(2, Math.min(100, pct))}%` }} /></span>;
}
