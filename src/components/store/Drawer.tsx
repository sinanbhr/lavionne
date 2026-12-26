"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { trackEvent } from "./Consent";
import { cartGaItem, tl } from "./ga";
import { useStore } from "./StoreProvider";
import { TrashIcon } from "./Sprite";
import { api } from "./api";
import { formatTRY } from "@/lib/money";

const TITLES: Record<string, string> = {
  cart: "Sepet", search: "Ara", account: "Lavionne hesabım", favorites: "Favoriler", track: "Sipariş takibi", menu: "Menü", policies: "Politikalar",
};

/** V9 çekmecesi: focus trap, Escape, scroll kilidi, aria-modal. */
export function Drawer() {
  const { drawer, closeDrawer } = useStore();
  const ref = useRef<HTMLElement>(null);
  const lastFocus = useRef<HTMLElement | null>(null);
  const open = drawer !== null;

  useEffect(() => {
    if (!open) return;
    lastFocus.current = document.activeElement as HTMLElement;
    document.body.style.overflow = "hidden";
    ref.current?.querySelector<HTMLElement>(".close")?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeDrawer();
      if (e.key === "Tab" && ref.current) {
        const f = ref.current.querySelectorAll<HTMLElement>('a[href],button:not([disabled]),input:not([disabled]),select,textarea,[tabindex]:not([tabindex="-1"])');
        if (!f.length) return;
        const first = f[0]!, last = f[f.length - 1]!;
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = "";
      document.removeEventListener("keydown", onKey);
      lastFocus.current?.focus?.();
    };
  }, [open, closeDrawer]);

  return (
    <>
      <div className={`overlay${open ? " show" : ""}`} onClick={closeDrawer} />
      <aside ref={ref} aria-labelledby="drawerTitle" aria-modal="true" className={`drawer${open ? " show" : ""}`} role="dialog" aria-hidden={!open} inert={!open}>
        <div className="drawer-head">
          <h2 id="drawerTitle">{drawer ? TITLES[drawer] : ""}</h2>
          <button aria-label="Kapat" className="close" onClick={closeDrawer}>×</button>
        </div>
        <div className="drawer-content">
          {drawer === "cart" && <CartPanel />}
          {drawer === "search" && <SearchPanel />}
          {drawer === "account" && <AccountPanel />}
          {drawer === "favorites" && <FavoritesPanel />}
          {drawer === "track" && <TrackPanel />}
          {drawer === "menu" && <MenuPanel />}
          {drawer === "policies" && <PoliciesPanel />}
        </div>
      </aside>
    </>
  );
}

type CartItem = { variantId: string; slug: string; name: string; variantName: string; sku?: string; category?: string | null; image: string | null; imageAlt: string; unitKurus: number; listKurus?: number | null; quantity: number; max: number };
type CartData = {
  items: CartItem[]; count: number; couponCode: string | null; couponError: string | null; warnings: string[];
  pricing: { subtotalKurus: number; discountKurus: number; shippingKurus: number; taxKurus: number; totalKurus: number; appliedCoupon: string | null; loyaltyKurus: number; loyaltyPointsUsed: number };
  loyalty: { balance: number; pointValueKurus: number; maxRedeemBps: number; maxUsablePoints: number } | null;
  freeShipping?: { thresholdKurus: number; remainingKurus: number; percent: number } | null;
};
export type { CartData };

type Suggestion = { productId: string; variantId: string; slug: string; name: string; image: string | null; imageAlt: string; priceKurus: number; compareKurus: number | null; reason: string };

/** "Bunu alanlar bunları da aldı" — tek tıkla sepete ekleme. */
export function CrossSell({ title = "Bunu alanlar bunları da aldı" }: { title?: string }) {
  const { addToCart, cartVersion, closeDrawer } = useStore();
  const [items, setItems] = useState<Suggestion[]>([]);
  const [adding, setAdding] = useState<string | null>(null);
  useEffect(() => {
    api<{ items: Suggestion[] }>("/api/cart/oneriler").then((r) => setItems(r.items)).catch(() => setItems([]));
  }, [cartVersion]);
  if (!items.length) return null;
  return (
    <section className="lv-xsell" aria-label={title}>
      <h3>{title}</h3>
      <ul>
        {items.map((s) => (
          <li key={s.productId}>
            <Link href={`/urun/${s.slug}`} onClick={closeDrawer} className="img">{s.image ? <img src={s.image} alt={s.imageAlt} loading="lazy" /> : <span />}</Link>
            <div>
              <small>{s.reason}</small>
              <Link href={`/urun/${s.slug}`} onClick={closeDrawer}>{s.name}</Link>
              <span className="price">{s.compareKurus ? <s>{formatTRY(s.compareKurus)}</s> : null} {formatTRY(s.priceKurus)}</span>
            </div>
            <button type="button" className="mini" disabled={adding === s.variantId} onClick={async () => { setAdding(s.variantId); await addToCart(s.variantId, 1); setAdding(null); }} aria-label={`${s.name} sepete ekle`}>{adding === s.variantId ? "…" : "+ Ekle"}</button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** view_cart / begin_checkout: sepetin tamamı, kuponla; sayfa/çekmece açılışı başına bir kez */
function trackCart(name: "view_cart" | "begin_checkout", d: CartData) {
  if (!d.items.length) return;
  trackEvent(name, { currency: "TRY", value: tl(d.pricing.subtotalKurus - d.pricing.discountKurus), ...(d.pricing.appliedCoupon ? { coupon: d.pricing.appliedCoupon } : {}), items: d.items.map((l) => cartGaItem(l, l.quantity, d.pricing.appliedCoupon)) });
}

export function CartLines({ onChange, compact = false, points = 0, track }: { onChange?: (d: CartData) => void; compact?: boolean; points?: number; track?: "view_cart" | "begin_checkout" }) {
  const tracked = useRef(false);
  const { setCartCount, toast, closeDrawer, cartVersion } = useStore();
  const [data, setData] = useState<CartData | null>(null);
  const [busy, setBusy] = useState(false);
  const [coupon, setCoupon] = useState("");
  const [confirm, setConfirm] = useState<CartItem | null>(null);

  const load = () => api<CartData>(`/api/cart${points > 0 ? `?puan=${points}` : ""}`);
  useEffect(() => {
    load().then((d) => {
      setData(d); onChange?.(d); setCoupon(d.couponCode ?? "");
      if (track && !tracked.current) { tracked.current = true; trackCart(track, d); }
    }).catch(() => setData(null));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cartVersion, points]);

  async function update(variantId: string, quantity: number) {
    setBusy(true);
    try {
      const before = data?.items.find((i) => i.variantId === variantId);
      let d = await api<CartData>("/api/cart", { body: { variantId, quantity, mode: "set", full: true } });
      // Adet değişimi: artış → add_to_cart, azalış/kaldırma → remove_from_cart (yalnızca değişen adet kadar)
      const after = d.items.find((i) => i.variantId === variantId)?.quantity ?? 0;
      if (before && after !== before.quantity) {
        const diff = Math.abs(after - before.quantity);
        trackEvent(after > before.quantity ? "add_to_cart" : "remove_from_cart", { currency: "TRY", value: tl(before.unitKurus * diff), items: [cartGaItem(before, diff)] });
      }
      if (points > 0) d = await load();
      setData(d); setCartCount(d.count); onChange?.(d);
      if (quantity === 0) toast("Ürün sepetten kaldırıldı", "success");
    } catch (e) { toast((e as Error).message, "warning"); } finally { setBusy(false); }
  }
  async function applyCoupon(e: FormEvent) {
    e.preventDefault();
    try {
      let d = await api<CartData>("/api/cart/coupon", { body: { code: coupon || null } });
      if (points > 0) d = await load();
      setData(d); onChange?.(d);
      if (d.pricing.appliedCoupon) toast("Kupon uygulandı", "success");
      else if (coupon) toast(d.couponError ?? "Kupon uygulanamadı", "warning");
    } catch (err) { toast((err as Error).message, "warning"); }
  }

  if (!data) return <p className="muted">Sepet yükleniyor…</p>;
  if (!data.items.length) return (
    <>
      <p>Sepetiniz henüz boş.</p>
      <Link className="btn" href="/urunler" onClick={closeDrawer}>Koleksiyonu keşfet ↗︎</Link>
    </>
  );
  const p = data.pricing;
  return (
    <>
      {data.warnings.map((w) => <p key={w} className="demoNote">{w}</p>)}
      {data.freeShipping ? (
        <div className={`lv-freeship${data.freeShipping.remainingKurus === 0 ? " done" : ""}`} role="status">
          <p>{data.freeShipping.remainingKurus === 0
            ? <><strong>Kargo ücretsiz!</strong> Siparişiniz ücretsiz kargo kapsamında.</>
            : <>Ücretsiz kargo için <strong>{formatTRY(data.freeShipping.remainingKurus)}</strong> daha ürün ekleyin.</>}</p>
          <span className="lv-freeship-bar" aria-hidden="true"><i style={{ width: `${data.freeShipping.percent}%` }} /></span>
        </div>
      ) : null}
      {data.items.map((i) => (
        <div className="lineitem" key={i.variantId}>
          {i.image ? <img src={i.image} alt={i.imageAlt} /> : <span />}
          <div>
            <h3><Link href={`/urun/${i.slug}`} onClick={closeDrawer}>{i.name}</Link></h3>
            {i.variantName !== "Standart" ? <p className="small muted">{i.variantName}</p> : null}
            <p>{i.listKurus ? <><s className="lv-cart-list">{formatTRY(i.listKurus)}</s> </> : null}{formatTRY(i.unitKurus)}</p>
            <div className="cart-actions">
              <div className="cart-stepper" role="group" aria-label="Ürün adedi">
                <button type="button" aria-label="Adedi azalt" disabled={busy || i.quantity <= 1} onClick={() => update(i.variantId, i.quantity - 1)}>−</button>
                <output aria-live="polite">{i.quantity}</output>
                <button type="button" aria-label="Adedi artır" disabled={busy || i.quantity >= i.max} onClick={() => update(i.variantId, i.quantity + 1)}>+</button>
              </div>
              <button type="button" className="cart-remove" aria-label="Ürünü sepetten kaldır" onClick={() => setConfirm(i)}><TrashIcon />Kaldır</button>
            </div>
            <p className="cart-line-total">Ara toplam: <strong>{formatTRY(i.unitKurus * i.quantity)}</strong></p>
          </div>
          {confirm?.variantId === i.variantId ? (
            <div className="lv-cart-confirm" role="alertdialog" aria-label="Ürünü kaldır">
              <p><TrashIcon /> <span>Bu ürünü sepetten kaldırmak istiyor musunuz?{i.variantName !== "Standart" ? <> <strong>({i.variantName})</strong></> : null}</span></p>
              <div>
                <button type="button" className="lv-cc-yes" autoFocus disabled={busy} onClick={() => { void update(i.variantId, 0); setConfirm(null); }}>Evet, kaldır</button>
                <button type="button" className="lv-cc-no" onClick={() => setConfirm(null)}>Vazgeç</button>
              </div>
            </div>
          ) : null}
        </div>
      ))}
      <div className="small" style={{ display: "grid", gap: 6, marginTop: 18 }}>
        <span>Ara toplam: {formatTRY(p.subtotalKurus)}</span>
        {(() => {
          const productSave = data.items.reduce((a, i) => a + (i.listKurus ? (i.listKurus - i.unitKurus) * i.quantity : 0), 0);
          const save = productSave + p.discountKurus - (p.loyaltyKurus ?? 0);
          return save > 0 ? <span className="lv-cart-save"><span>Kazancınız</span><strong>{formatTRY(save)}</strong></span> : null;
        })()}
        {p.discountKurus - (p.loyaltyKurus ?? 0) > 0 ? <span>İndirim: −{formatTRY(p.discountKurus - (p.loyaltyKurus ?? 0))}</span> : null}
        {p.loyaltyKurus > 0 ? <span className="lv-loyalty-line">Dünya puanı ({p.loyaltyPointsUsed.toLocaleString("tr-TR")} puan): −{formatTRY(p.loyaltyKurus)}</span> : null}
        <span>Kargo: {p.shippingKurus === 0 ? "Ücretsiz" : formatTRY(p.shippingKurus)}</span>
        <span className="muted">KDV dahil · KDV tutarı {formatTRY(p.taxKurus)}</span>
      </div>
      <h3 style={{ marginTop: 22, fontSize: 25 }}>Toplam {formatTRY(p.totalKurus)}</h3>
      <form onSubmit={applyCoupon} style={{ display: "grid", gridTemplateColumns: "1fr auto", gap: 8 }}>
        <input id="v8-coupon" placeholder="İndirim kuponu" aria-label="İndirim kuponu" value={coupon} onChange={(e) => setCoupon(e.target.value.toUpperCase())} />
        <button className="mini" type="submit">Uygula</button>
      </form>
      {data.couponError ? <p className="small" style={{ color: "#a33" }}>{data.couponError}</p> : null}
      {!compact ? <Link className="btn" href="/odeme" onClick={closeDrawer}>Ödemeye geç ↗︎</Link> : null}
      {!compact ? <CrossSell /> : null}
    </>
  );
}

function CartPanel() { return <CartLines track="view_cart" />; }

type Hit = { id: string; slug: string; name: string; image: string | null; priceKurus: number };
function SearchPanel() {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Hit[] | null>(null);
  const { closeDrawer } = useStore();
  const router = useRouter();
  useEffect(() => {
    const t = setTimeout(() => api<{ items: Hit[] }>(`/api/search?q=${encodeURIComponent(q)}`).then((r) => setHits(r.items)).catch(() => setHits([])), 200);
    return () => clearTimeout(t);
  }, [q]);
  return (
    <>
      <form onSubmit={(e) => { e.preventDefault(); closeDrawer(); router.push(`/arama?q=${encodeURIComponent(q)}`); }}>
        <input id="searchInput" placeholder="Mum, vazo, obje…" aria-label="Ürün ara" value={q} onChange={(e) => setQ(e.target.value)} />
      </form>
      <div id="searchResults">
        {hits === null ? <p className="muted">Yükleniyor…</p> : hits.length === 0 ? <p className="muted">Sonuç bulunamadı.</p> : hits.map((h) => (
          <div className="lineitem" key={h.id}>
            {h.image ? <img src={h.image} alt={h.name} /> : <span />}
            <div><h3>{h.name}</h3><p>{formatTRY(h.priceKurus)}</p><Link href={`/urun/${h.slug}`} onClick={closeDrawer}>İncele ↗︎</Link></div>
          </div>
        ))}
      </div>
    </>
  );
}

type Me = { customer: { name: string; email: string; verified: boolean; status: string; loyalty: number } | null };
function AccountPanel() {
  const [me, setMe] = useState<Me | null>(null);
  const [mode, setMode] = useState<"login" | "verify">("login");
  const { toast, closeDrawer, refreshCart } = useStore();
  const router = useRouter();
  const load = () => api<Me>("/api/account/me").then((m) => { setMe(m); if (m.customer && !m.customer.verified) setMode("verify"); });
  useEffect(() => { void load(); }, []);

  async function login(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    try {
      await api("/api/account/login", { body: { email: f.get("email"), password: f.get("password") } });
      toast("Giriş yapıldı", "success"); await load(); await refreshCart(); router.refresh();
    } catch (err) { toast((err as Error).message, "warning"); }
  }
  async function verify(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    try { await api("/api/account/verify", { body: { code: f.get("code") } }); toast("E-posta adresiniz doğrulandı", "success"); setMode("login"); await load(); }
    catch (err) { toast((err as Error).message, "warning"); }
  }
  async function logout() {
    await api("/api/account/logout", { method: "POST", body: {} }).catch(() => {});
    toast("Çıkış yapıldı", "success"); await load(); await refreshCart(); router.refresh();
  }

  if (!me) return <p className="muted">Yükleniyor…</p>;
  if (me.customer && mode === "verify") return (
    <>
      <p>{me.customer.email}</p>
      <p className="demoNote">E-posta adresinize gönderilen 6 haneli kodu girin. Kod 15 dakika geçerlidir.</p>
      <form className="vform" onSubmit={verify}>
        <label>6 haneli kod<input name="code" type="text" required inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="one-time-code" /></label>
        <button className="btn">Doğrula</button>
      </form>
      <button className="add" onClick={() => api("/api/account/resend", { body: {} }).then(() => toast("Yeni kod gönderildi", "success")).catch((e) => toast(e.message, "warning"))}>Yeni kod iste</button>
      <button className="add" onClick={logout}>Çıkış yap</button>
    </>
  );
  if (me.customer) return (
    <>
      <p style={{ fontSize: 22, fontFamily: "Georgia, serif" }}>Merhaba, {me.customer.name}</p>
      <p className="small muted">Lavionne Dünyası puanınız: {me.customer.loyalty}</p>
      <div style={{ display: "grid", gap: 14, margin: "20px 0", fontSize: 18 }}>
        <Link href="/hesabim" onClick={closeDrawer}>Hesabım ↗︎</Link>
        <Link href="/hesabim/siparisler" onClick={closeDrawer}>Siparişlerim ve faturalarım ↗︎</Link>
        <Link href="/hesabim/adresler" onClick={closeDrawer}>Adreslerim ↗︎</Link>
        <Link href="/hesabim/izinler" onClick={closeDrawer}>İletişim izinlerim ↗︎</Link>
      </div>
      <button className="add" onClick={logout}>Çıkış yap</button>
    </>
  );
  return (
    <>
      <form className="vform" onSubmit={login}>
        <label>E-posta<input name="email" type="email" required autoComplete="email" /></label>
        <label>Şifre<input name="password" type="password" required autoComplete="current-password" /></label>
        <button className="btn">Giriş yap</button>
      </form>
      <p className="small" style={{ marginTop: 16 }}><Link href="/hesabim/sifre-sifirlama" onClick={closeDrawer}>Şifremi unuttum</Link></p>
      <hr />
      <p className="small muted">Lavionne Dünyası üyeliğiyle siparişlerinizi takip edin, puan kazanın ve ayrıcalıklardan yararlanın.</p>
      <Link className="btn light" href="/hesabim/kayit" onClick={closeDrawer} style={{ marginTop: 12 }}>Hesap oluştur ↗︎</Link>
    </>
  );
}

type Fav = { id: string; slug: string; name: string; image: string | null; priceKurus: number; variantId: string | null };
function FavoritesPanel() {
  const { favorites, toggleFavorite, addToCart, closeDrawer } = useStore();
  const [items, setItems] = useState<Fav[] | null>(null);
  useEffect(() => { api<{ items: Fav[] }>("/api/favorites?detay=1").then((r) => setItems(r.items)).catch(() => setItems([])); }, [favorites]);
  if (!items) return <p className="muted">Yükleniyor…</p>;
  if (!items.length) return <p>Henüz favoriniz yok.</p>;
  return (
    <>
      {items.map((p) => (
        <div className="lineitem" key={p.id}>
          {p.image ? <img src={p.image} alt={p.name} /> : <span />}
          <div>
            <h3><Link href={`/urun/${p.slug}`} onClick={closeDrawer}>{p.name}</Link></h3><p>{formatTRY(p.priceKurus)}</p>
            <div className="cart-actions">
              {p.variantId ? <button className="mini" onClick={() => addToCart(p.variantId!)}>Sepete ekle +</button> : null}
              <button className="cart-remove" onClick={() => toggleFavorite(p.id)}><TrashIcon />Kaldır</button>
            </div>
          </div>
        </div>
      ))}
    </>
  );
}

export function TrackForm() {
  const [result, setResult] = useState<null | { number: string; status: string; shipments: { carrier: string; trackingNo: string | null; status: string; url: string | null; manual: boolean }[]; events: { at: string; message: string }[] }>(null);
  const [err, setErr] = useState<string | null>(null);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setErr(null);
    const f = new FormData(e.currentTarget);
    try { setResult(await api("/api/track", { body: { number: f.get("id"), email: f.get("email") } })); }
    catch (x) { setResult(null); setErr((x as Error).message); }
  }
  return (
    <>
      <form className="vform" onSubmit={submit}>
        <label>Sipariş numarası<input name="id" required placeholder="LV-100001" /></label>
        <label>E-posta<input name="email" type="email" required /></label>
        <button className="btn">Sorgula</button>
      </form>
      <div id="trackResult" role="status">
        {err ? <p className="demoNote">{err}</p> : null}
        {result ? (
          <div style={{ marginTop: 16 }}>
            <h3>{result.number} · <span className="pill">{result.status}</span></h3>
            {result.shipments.map((s, i) => (
              <p key={i} className="small">
                {s.carrier} {s.trackingNo ? `· Takip no: ${s.trackingNo}` : ""} · {s.status}
                {s.manual ? <><br /><span className="muted">Kargo durumu ekibimiz tarafından manuel güncellenmektedir.</span></> : null}
                {s.url ? <> · <a href={s.url} target="_blank" rel="noopener noreferrer">Kargo firmasında izle ↗︎</a></> : null}
              </p>
            ))}
            <ul className="small" style={{ marginTop: 12, paddingLeft: 18 }}>
              {result.events.map((ev, i) => <li key={i}>{new Date(ev.at).toLocaleString("tr-TR", { timeZone: "Europe/Istanbul" })} — {ev.message}</li>)}
            </ul>
          </div>
        ) : null}
      </div>
    </>
  );
}
function TrackPanel() { return <TrackForm />; }

function MenuPanel() {
  const { closeDrawer, openDrawer } = useStore();
  return (
    <div style={{ display: "grid", gap: 24, fontSize: 20 }}>
      <Link href="/#koleksiyonlar" onClick={closeDrawer}>Koleksiyonlar ↗︎</Link>
      <Link href="/urunler" onClick={closeDrawer}>Mağaza ↗︎</Link>
      <Link href="/blog" onClick={closeDrawer}>Journal ↗︎</Link>
      <Link href="/hikayemiz" onClick={closeDrawer}>Hikâyemiz ↗︎</Link>
      <Link href="/#bulten" onClick={closeDrawer}>Haber bülteni ↗︎</Link>
      <button style={{ textAlign: "left", padding: 0 }} onClick={() => openDrawer("track")}>Sipariş takibi ↗︎</button>
    </div>
  );
}

function PoliciesPanel() {
  const { closeDrawer } = useStore();
  return (
    <div style={{ display: "grid", gap: 16, fontSize: 18 }}>
      <Link href="/sayfa/teslimat-ve-iade" onClick={closeDrawer}>Teslimat ve iade ↗︎</Link>
      <Link href="/sayfa/kvkk-aydinlatma-metni" onClick={closeDrawer}>KVKK aydınlatma metni ↗︎</Link>
      <Link href="/sayfa/gizlilik-politikasi" onClick={closeDrawer}>Gizlilik politikası ↗︎</Link>
      <Link href="/sayfa/cerez-politikasi" onClick={closeDrawer}>Çerez politikası ↗︎</Link>
      <Link href="/sayfa/mesafeli-satis-sozlesmesi" onClick={closeDrawer}>Mesafeli satış sözleşmesi ↗︎</Link>
      <Link href="/sayfa/on-bilgilendirme-formu" onClick={closeDrawer}>Ön bilgilendirme formu ↗︎</Link>
    </div>
  );
}
