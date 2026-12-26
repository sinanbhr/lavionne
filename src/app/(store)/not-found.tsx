import Link from "next/link";

export default function NotFound() {
  return (
    <div className="wrap lv-page" style={{ minHeight: "50vh" }}>
      <div className="eyebrow">404</div>
      <h1>Aradığınız sayfa bulunamadı.</h1>
      <p className="muted">Sayfa kaldırılmış veya adresi değişmiş olabilir.</p>
      <p style={{ marginTop: 20 }}><Link className="btn" href="/urunler">Koleksiyonu keşfet <span>↗︎</span></Link></p>
    </div>
  );
}
