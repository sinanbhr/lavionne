"use client";
import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import type { ThemeDensity, ThemeMotif } from "@/lib/theme-presets";
import { Flower, Gradients, MOTIF_COLORS, Ornament, heartPath } from "./ThemeShapes";

/** Menünün altındaki girland: genişliğe göre kemer sayısı hesaplanır, süsler sallanır, ışıklar yanıp söner. */
export function Garland({ motif }: { motif: ThemeMotif }) {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const ro = new ResizeObserver(() => setW(Math.round(el.clientWidth)));
    ro.observe(el); return () => ro.disconnect();
  }, []);
  // Sayfa kaydırılınca girland gizlenir; içeriğin (başlık, sepete ekle) üstünü kapatmasın
  const [away, setAway] = useState(false);
  useEffect(() => {
    const on = () => setAway(window.scrollY > 40);
    on(); window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);
  const mobile = w > 0 && w < 740;
  const span = mobile ? 130 : 240, sag = mobile ? 18 : 30, y0 = 2, H = mobile ? 80 : 110;
  const cols = MOTIF_COLORS[motif];
  const arcs: { x: number }[] = [];
  for (let x = 0; x < w; x += span) arcs.push({ x });
  const d = `M0 ${y0}` + arcs.map(({ x }) => ` Q${x + span / 2} ${y0 + sag * 2} ${x + span} ${y0}`).join("");
  // Kemer boyunca noktalar (ikinci dereceden Bezier)
  const per = mobile ? 5 : 8;
  const pts: { x: number; y: number; i: number }[] = [];
  arcs.forEach(({ x }, a) => { for (let k = 1; k < per; k++) { const t = k / per; const px = x + span * t; const py = (1 - t) * (1 - t) * y0 + 2 * (1 - t) * t * (y0 + sag * 2) + t * t * y0; pts.push({ x: px, y: py, i: a * per + k }); } });
  return (
    <div ref={ref} className={`lv-tema-garland${away ? " away" : ""}`} aria-hidden="true">
      {w ? (
        <svg width={w} height={H} viewBox={`0 0 ${w} ${H}`}>
          <Gradients id="gl" />
          {motif === "kar" ? (<>
            <path d={d} stroke="#1f3b2d" strokeWidth={mobile ? 11 : 16} fill="none" strokeLinecap="round" />
            <path d={d} stroke="#2f5a43" strokeWidth={mobile ? 8 : 12} fill="none" strokeDasharray="2 5" />
            <path d={d} stroke="#4f7d5f" strokeWidth={5} fill="none" strokeDasharray="1 7" strokeDashoffset={3} />
          </>) : <path d={d} stroke={motif === "kalp" ? "#c9a24a" : "#7d8a6a"} strokeWidth={motif === "kalp" ? 1.4 : 2.5} fill="none" />}
          {pts.map((p) => motif === "kar"
            ? <circle key={p.i} className="lv-tema-tw" style={{ animationDelay: `${(p.i * 0.37) % 2.2}s` }} cx={p.x} cy={p.y + (p.i % 2 ? 4 : -3)} r={mobile ? 2.4 : 3.2} fill="#ffd98a" />
            : motif === "kalp" ? <path key={p.i} d={heartPath(p.x, p.y - 2, mobile ? 11 : 14)} fill={cols[p.i % 3]!} />
            : <g key={p.i}><ellipse cx={p.x} cy={p.y + (p.i % 2 ? 5 : -5)} rx={mobile ? 7 : 9} ry={mobile ? 3 : 4} fill={p.i % 3 ? "#8f9c7a" : "#6f7d5d"} transform={`rotate(${p.i % 2 ? 30 : -30} ${p.x} ${p.y})`} />{p.i % 3 === 0 ? <Flower x={p.x} y={p.y} r={mobile ? 6 : 8} col={cols[p.i % 4]!} /> : null}</g>)}
          {arcs.map(({ x }, i) => {
            const cx = x + span / 2, cy = y0 + sag, r = motif === "kar" ? (mobile ? 8 : 11) : mobile ? 7 : 9;
            return (
              <g key={i} className="lv-tema-sw" style={{ animationDelay: `${-i * 0.9}s` }}>
                <line x1={cx} y1={cy} x2={cx} y2={cy + (mobile ? 14 : 22)} stroke="#c9a24a" strokeWidth={1} />
                <Ornament motif={motif} x={cx} y={cy + (mobile ? 24 : 34)} r={r} col={cols[i % cols.length]!} gid="gl" />
              </g>
            );
          })}
        </svg>
      ) : null}
    </div>
  );
}

type P = { x: number; y: number; r: number; vy: number; ph: number; amp: number; rot: number; vr: number; col: string; a: number };
const DENS: Record<ThemeDensity, number> = { sade: 0.45, normal: 1, bol: 1.8 };
const QUIET = /^\/(odeme|sepetim|hesabim)/;

/** Kar / kalp / yaprak yağışı. Hareket azaltma tercihinde, ödeme ve hesap sayfalarında çalışmaz; sekme arkadayken durur. */
export function Particles({ motif, density }: { motif: ThemeMotif; density: ThemeDensity }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const path = usePathname();
  const quiet = QUIET.test(path);
  useEffect(() => {
    const c = ref.current; if (!c || quiet) return;
    const mq = matchMedia("(prefers-reduced-motion: reduce)");
    if (mq.matches) return;
    const ctx = c.getContext("2d"); if (!ctx) return;
    let w = 0, h = 0, parts: P[] = [], raf = 0, last = 0;
    const cols = motif === "kalp" ? ["#9b3d4a", "#c46a77", "#e3a4ac"] : ["#e7b7a8", "#f2d5c4", "#d68f8a", "#fff3e6"];
    const mk = (init: boolean): P => {
      const s = w < 740 ? 0.8 : 1, R = Math.random;
      if (motif === "kar") return { x: R() * w, y: init ? R() * h : -10, r: (1.2 + R() * 2.8) * s, vy: 18 + R() * 30, ph: R() * 6, amp: 8 + R() * 16, rot: 0, vr: 0, col: "", a: 1 };
      if (motif === "kalp") return { x: R() * w, y: init ? R() * h : h + 20, r: (6 + R() * 8) * s, vy: -(14 + R() * 20), ph: R() * 6, amp: 12 + R() * 16, rot: 0, vr: 0, col: cols[(R() * 3) | 0]!, a: 0.3 + R() * 0.35 };
      return { x: R() * w, y: init ? R() * h : -12, r: (5 + R() * 5) * s, vy: 16 + R() * 22, ph: R() * 6, amp: 18 + R() * 24, rot: R() * 6, vr: (R() - 0.5) * 2, col: cols[(R() * 4) | 0]!, a: 1 };
    };
    const setup = () => {
      const dpr = Math.min(2, devicePixelRatio || 1); w = innerWidth; h = innerHeight;
      c.width = w * dpr; c.height = h * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const base = motif === "kar" ? 120 : motif === "kalp" ? 26 : 36;
      const n = Math.round(base * DENS[density] * Math.max(0.4, Math.min(1.2, (w * h) / (1440 * 900))));
      parts = Array.from({ length: n }, () => mk(true));
    };
    const heart = (x: number, y: number, s: number) => {
      ctx.beginPath(); ctx.moveTo(x, y + s * 0.3);
      ctx.bezierCurveTo(x - s * 0.1, y - s * 0.15, x - s * 0.55, y - s * 0.1, x - s * 0.5, y + s * 0.25);
      ctx.bezierCurveTo(x - s * 0.45, y + s * 0.55, x, y + s * 0.75, x, y + s * 0.85);
      ctx.bezierCurveTo(x, y + s * 0.75, x + s * 0.45, y + s * 0.55, x + s * 0.5, y + s * 0.25);
      ctx.bezierCurveTo(x + s * 0.55, y - s * 0.1, x + s * 0.1, y - s * 0.15, x, y + s * 0.3); ctx.fill();
    };
    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000 || 0); last = now;
      ctx.clearRect(0, 0, w, h);
      for (const p of parts) {
        p.y += p.vy * dt; p.ph += dt * 0.8; p.rot += p.vr * dt;
        if (p.y > h + 20 || p.y < -30) Object.assign(p, mk(false));
        const x = p.x + Math.sin(p.ph) * p.amp;
        if (motif === "kar") { ctx.fillStyle = "rgba(255,255,255,.95)"; ctx.shadowColor = "rgba(60,60,60,.35)"; ctx.shadowBlur = 3; ctx.beginPath(); ctx.arc(x, p.y, p.r, 0, 7); ctx.fill(); ctx.shadowBlur = 0; }
        else if (motif === "kalp") { ctx.globalAlpha = p.a; ctx.fillStyle = p.col; heart(x, p.y, p.r * 2); ctx.globalAlpha = 1; }
        else { ctx.save(); ctx.translate(x, p.y); ctx.rotate(p.rot); ctx.fillStyle = p.col; ctx.shadowColor = "rgba(120,80,60,.25)"; ctx.shadowBlur = 2; ctx.beginPath(); ctx.ellipse(0, 0, p.r, p.r * 0.55, 0, 0, 7); ctx.fill(); ctx.restore(); }
      }
      raf = requestAnimationFrame(frame);
    };
    const start = () => { cancelAnimationFrame(raf); last = performance.now(); raf = requestAnimationFrame(frame); };
    const onVis = () => { if (document.hidden) cancelAnimationFrame(raf); else start(); };
    let t: ReturnType<typeof setTimeout>;
    const onResize = () => { clearTimeout(t); t = setTimeout(setup, 150); };
    setup(); start();
    addEventListener("resize", onResize); document.addEventListener("visibilitychange", onVis);
    return () => { cancelAnimationFrame(raf); removeEventListener("resize", onResize); document.removeEventListener("visibilitychange", onVis); };
  }, [motif, density, quiet]);
  if (quiet) return null;
  return <canvas ref={ref} className="lv-tema-particles" aria-hidden="true" />;
}
