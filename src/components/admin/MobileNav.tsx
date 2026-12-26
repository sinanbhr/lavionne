"use client";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";

type Module = { key: string; label: string; group: string };

/** 24×24 çizgi ikonlar (menü satırları ve alt çubuk). */
const ICONS: Record<string, string> = {
  "genel-bakis": "M4 11l8-7 8 7v9h-5v-6H9v6H4z",
  siparisler: "M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6",
  urunler: "M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9",
  kategoriler: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z",
  vitrin: "M4 9l1.5-5h13L20 9M4 9h16M5 9v11h14V9M9 20v-6h6v6",
  yorumlar: "M12 4l2.4 5 5.6.8-4 3.9.9 5.5-4.9-2.6-4.9 2.6.9-5.5-4-3.9 5.6-.8z",
  kargo: "M3 6h11v10H3zM14 10h4l3 3v3h-7M7 19a2 2 0 100-4 2 2 0 000 4zM17 19a2 2 0 100-4 2 2 0 000 4z",
  musteriler: "M12 11a4 4 0 100-8 4 4 0 000 8zM4 21c0-4 3.5-7 8-7s8 3 8 7",
  kuponlar: "M4 7h16v3.5a1.5 1.5 0 000 3V17H4v-3.5a1.5 1.5 0 000-3zM14 7v10",
  sadakat: "M12 20s-8-4.8-8-10.5A4.5 4.5 0 0112 7a4.5 4.5 0 018 2.5C20 15.2 12 20 12 20z",
  reklam: "M4 20V10M10 20V4M16 20v-7M21 20H3",
  personel: "M4 8h16v12H4zM9 8V5h6v3M4 13h16",
  blog: "M5 3h14v18H5zM9 8h6M9 12h6M9 16h3",
  bulten: "M3 6h18v12H3zM3 7l9 7 9-7",
  seo: "M11 18a7 7 0 100-14 7 7 0 000 14zM16 16l5 5",
  finans: "M4 6h16v12H4zM12 15a3 3 0 100-6 3 3 0 000 6zM7 9v0M17 15v0",
  yetkiler: "M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6zM9 12l2 2 4-4",
  iletisim: "M4 5h16v11H10l-4 4v-4H4z",
  popup: "M4 5h16v14H4zM4 9h16M8 14h8",
  temalar: "M12 3v18M4.2 7.5l15.6 9M19.8 7.5l-15.6 9",
  marka: "M12 21a9 9 0 110-18c5 0 9 3 9 7 0 3-2 4-4 4h-2c-2 0-2 2-1 3s0 4-2 4zM8 10v0M12 7v0M16 10v0",
  menu: "M4 7h16M4 12h16M4 17h16",
};
const Icon = ({ k }: { k: string }) => (
  <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={ICONS[k] ?? ICONS.menu} /></svg>
);

/** Alt çubuğa, yetkisi olanlar arasından ilk dördü girer; sıra günlük kullanım sıklığına göredir. */
const TAB_PRIORITY = ["genel-bakis", "siparisler", "urunler", "kargo", "musteriler", "yorumlar", "finans", "blog", "vitrin"];
const SHORT: Record<string, string> = { "genel-bakis": "Özet", urunler: "Ürünler", kargo: "Kargo/iade", yorumlar: "Yorumlar", finans: "Finans", blog: "Blog", vitrin: "Vitrin" };
const hrefOf = (key: string) => (key === "genel-bakis" ? "/admin" : `/admin/${key}`);

/** Telefonda (≤740px) yan menünün yerini alan üst çubuk, alt sekmeler ve tam ekran menü. */
export function MobileNav({ modules, newOrders, logo, logoAlt, footer }: { modules: Module[]; newOrders: number; logo: string; logoAlt: string; footer: React.ReactNode }) {
  const path = usePathname();
  const search = useSearchParams().toString();
  const sheet = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [count, setCount] = useState(newOrders);

  useEffect(() => {
    const on = (e: Event) => setCount(Number((e as CustomEvent<number>).detail) || 0);
    window.addEventListener("lv:new-orders", on);
    return () => window.removeEventListener("lv:new-orders", on);
  }, []);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setCount(newOrders), [newOrders]);
  // Sayfa değişince menüyü kapat ve seçili sekmeyi görünür alana kaydır
  useEffect(() => {
    sheet.current?.close();
    if (!window.matchMedia("(max-width:740px)").matches) return;
    document.querySelectorAll<HTMLElement>(".lv-tabs,.x-chips").forEach((bar) => {
      const on = bar.querySelector<HTMLElement>(".active,.on");
      if (on) bar.scrollLeft = on.offsetLeft - bar.offsetLeft - (bar.clientWidth - on.offsetWidth) / 2;
    });
  }, [path, search]);

  const isActive = (key: string) => (key === "genel-bakis" ? path === "/admin" : path === hrefOf(key) || path.startsWith(`${hrefOf(key)}/`));
  const tabs = TAB_PRIORITY.map((k) => modules.find((m) => m.key === k)).filter((m): m is Module => Boolean(m)).slice(0, 4);
  const rest = modules.filter((m) => !tabs.includes(m));
  const groups = [...new Set(rest.map((m) => m.group))];
  const onTab = tabs.some((t) => isActive(t.key));
  const show = () => { sheet.current?.showModal(); setOpen(true); };

  return (
    <>
      <header className="lv-mtop">
        <Link href="/admin" aria-label="Yönetim ana sayfası"><img src={logo} alt={logoAlt} /></Link>
        <Link className="lv-mtop-store" href="/" target="_blank">Mağazayı aç ↗︎</Link>
      </header>
      <nav className="lv-mtabs" aria-label="Yönetim hızlı menü">
        {tabs.map((m) => (
          <Link key={m.key} href={hrefOf(m.key)} className={isActive(m.key) ? "active" : undefined} aria-current={isActive(m.key) ? "page" : undefined}>
            <Icon k={m.key} /><span>{SHORT[m.key] ?? m.label}</span>
            {m.key === "siparisler" && count ? <b aria-label={`${count} yeni sipariş`}>{count > 99 ? "99+" : count}</b> : null}
          </Link>
        ))}
        <button type="button" className={onTab ? undefined : "active"} aria-haspopup="dialog" aria-expanded={open} onClick={show}><Icon k="menu" /><span>Menü</span></button>
      </nav>
      <dialog ref={sheet} className="lv-msheet" aria-label="Tüm bölümler" onClose={() => setOpen(false)}>
        <div className="lv-msheet-head"><strong>Tüm bölümler</strong><button type="button" onClick={() => sheet.current?.close()}>Kapat</button></div>
        <div className="lv-msheet-body">
          {groups.map((g) => (
            <section key={g}>
              <h2>{g}</h2>
              <ul>{rest.filter((m) => m.group === g).map((m) => (
                <li key={m.key}><Link href={hrefOf(m.key)} aria-current={isActive(m.key) ? "page" : undefined} onClick={() => sheet.current?.close()}><Icon k={m.key} /><span>{m.label}</span></Link></li>
              ))}</ul>
            </section>
          ))}
          <div className="lv-msheet-foot">{footer}</div>
        </div>
      </dialog>
    </>
  );
}
