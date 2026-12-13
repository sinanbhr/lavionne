import type { LivePromo } from "@/lib/services/promos";
import { PromoView } from "./PromoView";

function Pic({ p, sizes }: { p: LivePromo; sizes: string }) {
  return (
    <picture>
      {p.imageMobile ? <source media="(max-width: 740px)" srcSet={p.imageMobile} /> : null}
      <img src={p.image} alt="" sizes={sizes} loading="lazy" />
    </picture>
  );
}
const Title = ({ p }: { p: LivePromo }) => <>{p.title}{p.titleEm ? <><br /><em>{p.titleEm}</em></> : null}</>;

export function PromoHero({ p }: { p: LivePromo }) {
  return (
    <PromoView id={p.key} className="lv-promo-hero-wrap">
      <a className="lv-promo-hero" href={`/api/kampanya/${p.key}`} aria-label={`${p.title} ${p.titleEm}`.trim()}>
        <div className="copy">
          {p.tag ? <span className="lv-promo-tag">{p.tag}</span> : null}
          <h2><Title p={p} /></h2>
          {p.text ? <p>{p.text}</p> : null}
          <div className="cta">{p.button ? <span className="lv-promo-btn">{p.button} →</span> : null}{p.days != null ? <span className="timer">{p.days === 0 ? "SON GÜN" : `BİTİŞE ${p.days} GÜN`}</span> : null}</div>
        </div>
        <div className="ph"><Pic p={p} sizes="(max-width:740px) 100vw, 50vw" /></div>
      </a>
    </PromoView>
  );
}

export function PromoCard({ p }: { p: LivePromo }) {
  return (
    <PromoView id={p.key} className="lv-promo-card-wrap">
      <a className="lv-promo-card" href={`/api/kampanya/${p.key}`}>
        <Pic p={p} sizes="(max-width:740px) 100vw, 33vw" /><span className="shade" />
        <span className="copy">
          {p.tag ? <span className="lv-promo-tag">{p.tag}</span> : null}
          <strong><Title p={p} /></strong>
          {p.text ? <span className="sub">{p.text}</span> : null}
          {p.button ? <span className="go">{p.button} →</span> : null}
        </span>
      </a>
    </PromoView>
  );
}

export function PromoDuo({ items }: { items: LivePromo[] }) {
  if (!items.length) return null;
  return (
    <div className={`lv-promo-duo${items.length === 1 ? " one" : ""}`}>
      {items.map((p) => (
        <PromoView key={p.key} id={p.key}>
          <a className="lv-promo-duo-item" href={`/api/kampanya/${p.key}`}>
            <span className="ph"><Pic p={p} sizes="140px" /></span>
            <span className="txt">
              {p.tag ? <span className="lv-promo-tag">{p.tag}</span> : null}
              <strong>{p.title}{p.titleEm ? <> <em>{p.titleEm}</em></> : null}</strong>
              {p.text ? <span className="sub">{p.text}</span> : null}
              {p.button ? <span className="more">{p.button} →</span> : null}
            </span>
          </a>
        </PromoView>
      ))}
    </div>
  );
}
