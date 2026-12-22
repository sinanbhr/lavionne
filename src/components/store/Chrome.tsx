"use client";
import Link from "next/link";
import { useStore } from "./StoreProvider";
import { Ico } from "./Sprite";
import type { Brand } from "./types";
import type { ThemeMotif } from "@/lib/theme-presets";
import { Garland } from "./SeasonalDecor";

export function Announce({ brand, text }: { brand: Brand; text?: string }) {
  if (text) return <div className="announce">{text}</div>;
  return <div className="announce">LA VIONNE  ·  <span data-brand-tag="">{brand.tagline}</span></div>;
}

export function Header({ brand, garland }: { brand: Brand; garland?: ThemeMotif }) {
  const { openDrawer, cartCount } = useStore();
  return (
    <header className="nav">
      <div className="wrap nav-inner">
        <button aria-label="Menü" className="mobilemenu" onClick={() => openDrawer("menu")}><Ico id="menu" /></button>
        <nav aria-label="Ana menü" className="navlinks">
          <Link href="/#koleksiyonlar">Koleksiyonlar</Link>
          <Link href="/urunler">Mağaza</Link>
          <Link href="/blog">Journal</Link>
          <Link href="/hikayemiz">Hikâyemiz</Link>
        </nav>
        <Link aria-label={brand.logoAlt} className="wordmark" href="/">
          <picture>
            <source media="(max-width:740px)" srcSet={brand.logoMobile} />
            <img className="v7-brand-img" src={brand.logoDesktop} alt={brand.logoAlt} width={253} height={61} />
          </picture>
        </Link>
        <div className="tools">
          <button aria-label="Ara" className="tool desktop-only" onClick={() => openDrawer("search")}><Ico id="search" /></button>
          <button aria-label="Hesap" className="tool desktop-only" onClick={() => openDrawer("account")}><Ico id="user" /></button>
          <button aria-label="Favoriler" className="tool desktop-only" onClick={() => openDrawer("favorites")}><Ico id="heart" /></button>
          <button aria-label="Sepet" className="tool" onClick={() => openDrawer("cart")}><Ico id="bag" /><span className="count">{cartCount}</span></button>
        </div>
      </div>
      {garland ? <Garland motif={garland} /> : null}
    </header>
  );
}

export type FooterContact = { legalName: string; address: string; phone: string; email: string; taxOffice: string; taxNo: string; mersis: string };

export function Footer({ brand, contact }: { brand: Brand; contact?: FooterContact }) {
  const { openDrawer } = useStore();
  return (
    <footer className="footer">
      <div className="wrap">
        <div className="footer-grid">
          <div>
            <Link className="wordmark" href="/" aria-label={brand.logoAlt}><img className="v7-brand-img" src={brand.logoFooter} alt={brand.logoAlt} width={253} height={61} loading="lazy" /></Link>
            <p className="muted" style={{ lineHeight: 1.7, marginTop: 16, fontSize: 12 }}><span data-brand-tag="">{brand.tagline}</span></p>
            {contact && (contact.legalName || contact.address || contact.phone || contact.email) ? (
              <address className="lv-footer-contact">
                {contact.legalName ? <strong>{contact.legalName}</strong> : null}
                {contact.address ? <span>{contact.address}</span> : null}
                {contact.phone ? <a href={`tel:${contact.phone.replace(/[^+\d]/g, "")}`}>Tel: {contact.phone}</a> : null}
                {contact.email ? <a href={`mailto:${contact.email}`}>{contact.email}</a> : null}
                {contact.taxNo ? <span>{contact.taxOffice ? `${contact.taxOffice} V.D. · ` : ""}VKN: {contact.taxNo}</span> : null}
                {contact.mersis ? <span>MERSİS: {contact.mersis}</span> : null}
              </address>
            ) : null}
          </div>
          <div>
            <h3>Keşfet</h3>
            <Link href="/#koleksiyonlar">Koleksiyonlar</Link>
            <Link href="/urunler">Tüm ürünler</Link>
            <Link href="/blog">Journal / Blog</Link>
            <Link href="/#bulten">Haber bülteni</Link>
          </div>
          <div>
            <h3>Yardım</h3>
            <Link href="/siparis-takibi">Sipariş takibi</Link>
            <button onClick={() => openDrawer("track")}>Kargo takibi</button>
            <Link href="/sayfa/teslimat-ve-iade">Teslimat ve iade</Link>
            <Link href="/iletisim">İletişim</Link>
            <Link href="/hesabim">Hesabım</Link>
          </div>
          <div>
            <h3>Lavionne dünyası</h3>
            <button onClick={() => openDrawer("account")}>Lavionne Dünyası</button>
            <Link href="/hikayemiz">Hikâyemiz</Link>
            <Link href="/sayfa/kvkk-aydinlatma-metni">Gizlilik ve KVKK</Link>
            <Link href="/sayfa/mesafeli-satis-sozlesmesi">Mesafeli satış sözleşmesi</Link>
            <Link href="/sayfa/cerez-politikasi">Çerez politikası</Link>
            <button onClick={() => window.dispatchEvent(new Event("lv:cookie-preferences"))}>Çerez tercihlerim</button>
          </div>
        </div>
        <div className="footer-note"><span>© {new Date().getFullYear()} LAVIONNE · {brand.tagline}</span><span>Türkçe / Türkiye · TRY ₺</span></div>
      </div>
    </footer>
  );
}

export function BottomNav() {
  const { openDrawer, cartCount } = useStore();
  return (
    <nav aria-label="Mobil hızlı erişim" className="bottomnav">
      <Link href="/"><Ico id="home" />Ana sayfa</Link>
      <button onClick={() => openDrawer("search")}><Ico id="search" />Keşfet</button>
      <button onClick={() => openDrawer("favorites")}><Ico id="heart" />Favoriler</button>
      <button onClick={() => openDrawer("cart")}><span className="navbag"><Ico id="bag" /><span className="count">{cartCount}</span></span><span>Sepetim</span></button>
      <button onClick={() => openDrawer("account")}><Ico id="user" />Hesabım</button>
    </nav>
  );
}
