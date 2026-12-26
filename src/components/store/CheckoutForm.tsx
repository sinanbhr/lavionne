"use client";
import Link from "next/link";
import { useMemo, useRef, useState, type FormEvent } from "react";
import { formatTRY } from "@/lib/money";
import { api } from "./api";
import { useStore } from "./StoreProvider";
import { CartLines, CrossSell, type CartData } from "./Drawer";
import { trackEvent } from "./Consent";
import { cartGaItem, tl } from "./ga";

type Addr = { id: string; title: string; fullName: string; phone: string; city: string; district: string; line: string; postalCode: string };

function validTckn(v: string) {
  if (!/^[1-9]\d{10}$/.test(v)) return false;
  const d = v.split("").map(Number);
  const s10 = ((d[0]! + d[2]! + d[4]! + d[6]! + d[8]!) * 7 - (d[1]! + d[3]! + d[5]! + d[7]!)) % 10;
  const s11 = d.slice(0, 10).reduce((a, b) => a + b, 0) % 10;
  return s10 === d[9] && s11 === d[10];
}

export function CheckoutForm({ customer, addresses, legal, loyaltyBalance }: { customer: { name: string; phone: string }; addresses: Addr[]; legal: Record<string, { version: string; slug: string }>; loyaltyBalance: number }) {
  const { toast } = useStore();
  const [addrId, setAddrId] = useState(addresses[0]?.id ?? "new");
  const [billingType, setBillingType] = useState<"INDIVIDUAL" | "CORPORATE">("INDIVIDUAL");
  const [sameAddr, setSameAddr] = useState(true);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const idem = useMemo(() => crypto.randomUUID(), []);
  const chosen = addresses.find((a) => a.id === addrId);
  const [loyalty, setLoyalty] = useState<CartData["loyalty"]>(null);
  const [usedPts, setUsedPts] = useState(0); // sunucunun gerçekten uyguladığı puan
  const [draft, setDraft] = useState(0); // kaydırıcıdaki değer
  const [points, setPoints] = useState(0); // sunucuya sorulan değer
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const maxPts = loyalty?.maxUsablePoints ?? 0;
  const pv = loyalty?.pointValueKurus ?? 1;
  function choosePoints(n: number, now = false) {
    const v = Math.max(0, Math.min(maxPts, Math.floor(n) || 0));
    setDraft(v);
    if (timer.current) clearTimeout(timer.current);
    if (now) setPoints(v); else timer.current = setTimeout(() => setPoints(v), 250);
  }
  const cartRef = useRef<CartData | null>(null);
  const infoSent = useRef(false);
  function onCart(d: CartData) {
    cartRef.current = d;
    setLoyalty(d.loyalty);
    setUsedPts(d.pricing.loyaltyPointsUsed ?? 0);
    const cap = d.loyalty?.maxUsablePoints ?? 0;
    if (points > cap) { setDraft(cap); setPoints(cap); }
  }

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const g = (k: string) => String(f.get(k) ?? "").trim();
    const shipping = chosen ? { fullName: chosen.fullName, phone: chosen.phone, city: chosen.city, district: chosen.district, line: chosen.line, postalCode: chosen.postalCode }
      : { fullName: g("fullName"), phone: g("phone"), city: g("city"), district: g("district"), line: g("line"), postalCode: g("postalCode") };
    const bAddr = sameAddr ? { address: shipping.line, city: shipping.city, district: shipping.district } : { address: g("bLine"), city: g("bCity"), district: g("bDistrict") };
    const billing = billingType === "INDIVIDUAL"
      ? { type: "INDIVIDUAL", fullName: g("bName") || shipping.fullName, tckn: g("tckn") || undefined, ...bAddr }
      : { type: "CORPORATE", companyName: g("company"), taxOffice: g("taxOffice"), vkn: g("vkn"), ...bAddr };
    const errs: Record<string, string> = {};
    if (!shipping.fullName || !shipping.phone || !shipping.city || !shipping.district || !shipping.line) errs.shipping = "Teslimat adresi eksik";
    if (!/^(\+90|0)?5\d{9}$/.test(shipping.phone.replace(/\s/g, ""))) errs.phone = "Geçerli bir cep telefonu girin";
    if (billingType === "INDIVIDUAL" && g("tckn") && !validTckn(g("tckn"))) errs.tckn = "T.C. kimlik numarası geçersiz";
    if (billingType === "CORPORATE" && (!g("company") || !g("taxOffice") || !/^\d{10}$/.test(g("vkn")))) errs.corp = "Ticari unvan, vergi dairesi ve 10 haneli VKN zorunlu";
    if (!f.get("agree")) errs.agree = "Sözleşmeleri onaylamanız gerekir";
    setErrors(errs);
    if (Object.keys(errs).length) { toast(Object.values(errs)[0]!, "warning"); return; }
    setBusy(true);
    try {
      // begin_checkout ödeme sayfası açılınca bir kez gider (CartLines). Gönderimde teslimat + ödeme bilgisi, sayfa başına bir kez.
      const cd = cartRef.current;
      if (cd && cd.items.length && !infoSent.current) {
        infoSent.current = true;
        const base = { currency: "TRY", value: tl(cd.pricing.subtotalKurus - cd.pricing.discountKurus), ...(cd.pricing.appliedCoupon ? { coupon: cd.pricing.appliedCoupon } : {}), items: cd.items.map((l) => cartGaItem(l, l.quantity, cd.pricing.appliedCoupon)) };
        trackEvent("add_shipping_info", { ...base, shipping_tier: "Standart kargo" });
        trackEvent("add_payment_info", { ...base, payment_type: "Kredi / banka kartı" });
      }
      const r = await api<{ redirectUrl?: string; orderNumber: string }>("/api/checkout", {
        body: { idempotencyKey: idem, shippingAddress: shipping, saveAddress: !chosen && f.get("saveAddress") === "on", billing, loyaltyPoints: usedPts, note: g("note"), agree: true },
      });
      if (r.redirectUrl) window.location.assign(r.redirectUrl);
    } catch (err) { toast((err as Error).message, "warning"); setBusy(false); }
  }

  return (
    <form className="lv-checkout vform" onSubmit={submit} style={{ marginTop: 18 }}>
      <div>
        <section className="lv-card">
          <h2>Teslimat adresi</h2>
          {addresses.length ? (
            <div className="lv-radio" style={{ marginBottom: 12 }}>
              {addresses.map((a) => <label key={a.id}><input type="radio" name="addr" checked={addrId === a.id} onChange={() => setAddrId(a.id)} /> {a.title} · {a.district}/{a.city}</label>)}
              <label><input type="radio" name="addr" checked={addrId === "new"} onChange={() => setAddrId("new")} /> Yeni adres</label>
            </div>
          ) : null}
          {addrId === "new" ? (
            <>
              <div className="row2"><label>Ad soyad<input name="fullName" defaultValue={customer.name} required autoComplete="name" /></label><label>Cep telefonu<input name="phone" type="tel" defaultValue={customer.phone} required autoComplete="tel" placeholder="05xx xxx xx xx" /></label></div>
              <div className="row3"><label>İl<input name="city" required autoComplete="address-level1" /></label><label>İlçe<input name="district" required autoComplete="address-level2" /></label><label>Posta kodu<input name="postalCode" autoComplete="postal-code" /></label></div>
              <label>Açık adres<textarea name="line" required autoComplete="street-address" /></label>
              <label className="check"><input type="checkbox" name="saveAddress" defaultChecked /> Bu adresi hesabıma kaydet</label>
            </>
          ) : null}
          {errors.shipping || errors.phone ? <p className="lv-error">{errors.shipping ?? errors.phone}</p> : null}
        </section>
        <section className="lv-card">
          <h2>Fatura bilgileri</h2>
          <div className="lv-radio">
            <label><input type="radio" name="btype" checked={billingType === "INDIVIDUAL"} onChange={() => setBillingType("INDIVIDUAL")} /> Bireysel</label>
            <label><input type="radio" name="btype" checked={billingType === "CORPORATE"} onChange={() => setBillingType("CORPORATE")} /> Kurumsal</label>
          </div>
          {billingType === "INDIVIDUAL" ? (
            <div className="row2" style={{ marginTop: 12 }}>
              <label>Fatura adı soyadı<input name="bName" placeholder="Teslimat adıyla aynı" /></label>
              <label>T.C. kimlik no (isteğe bağlı)<input name="tckn" inputMode="numeric" maxLength={11} /></label>
            </div>
          ) : (
            <>
              <label style={{ marginTop: 12 }}>Ticari unvan<input name="company" required /></label>
              <div className="row2"><label>Vergi dairesi<input name="taxOffice" required /></label><label>Vergi kimlik no (VKN)<input name="vkn" inputMode="numeric" maxLength={10} required /></label></div>
            </>
          )}
          {errors.tckn || errors.corp ? <p className="lv-error">{errors.tckn ?? errors.corp}</p> : null}
          <label className="check"><input type="checkbox" checked={sameAddr} onChange={(e) => setSameAddr(e.target.checked)} /> Fatura adresi teslimat adresiyle aynı</label>
          {!sameAddr ? (
            <>
              <div className="row2"><label>İl<input name="bCity" required /></label><label>İlçe<input name="bDistrict" required /></label></div>
              <label>Fatura adresi<textarea name="bLine" required /></label>
            </>
          ) : null}
        </section>
        <section className="lv-card">
          <h2>Sipariş notu ve onaylar</h2>
          <label>Sipariş notu (isteğe bağlı)<textarea name="note" maxLength={500} /></label>
          <label className="check"><input type="checkbox" name="agree" required /> <span>
            <Link href={`/sayfa/${legal["on-bilgilendirme"]?.slug ?? "on-bilgilendirme-formu"}`} target="_blank">Ön bilgilendirme formunu</Link> ve{" "}
            <Link href={`/sayfa/${legal["mesafeli-satis"]?.slug ?? "mesafeli-satis-sozlesmesi"}`} target="_blank">mesafeli satış sözleşmesini</Link> okudum, onaylıyorum.</span></label>
          {errors.agree ? <p className="lv-error">{errors.agree}</p> : null}
          <p className="small muted">Kart bilgileriniz LA VIONNE sunucularında işlenmez veya saklanmaz; ödeme, 3D Secure ile ödeme kuruluşunun güvenli sayfasında tamamlanır.</p>
        </section>
      </div>
      <aside className="lv-summary lv-card">
        <h2>Sipariş özeti</h2>
        <div className="drawer-content" style={{ padding: 0 }}><CartLines compact points={points} onChange={onCart} track="begin_checkout" /></div>
        {loyaltyBalance > 0 && loyalty ? (
          <div className="lv-circle">
            <div className="lv-circle-head">
              <div>
                <span className="eyebrow">LAVIONNE DÜNYASI</span>
                <p className="small"><strong>{loyalty.balance.toLocaleString("tr-TR")} puan</strong> <span className="muted">= {formatTRY(loyalty.balance * pv)}</span></p>
              </div>
              <label className="lv-switch"><input type="checkbox" checked={draft > 0} disabled={maxPts === 0} onChange={(e) => choosePoints(e.target.checked ? maxPts : 0, true)} /><span>Puanımı kullan</span></label>
            </div>
            {maxPts > 0 && draft > 0 ? (
              <>
                <input type="range" aria-label="Kullanılacak puan" min={0} max={maxPts} step={Math.max(1, Math.round(maxPts / 100))} value={draft} onChange={(e) => choosePoints(Number(e.target.value))} />
                <div className="lv-circle-row">
                  <input type="number" aria-label="Kullanılacak puan" inputMode="numeric" min={0} max={maxPts} value={draft} onChange={(e) => choosePoints(Number(e.target.value))} />
                  <strong className="lv-circle-save">−{formatTRY(usedPts * pv)}</strong>
                </div>
                <p className="small muted">En fazla {maxPts.toLocaleString("tr-TR")} puan (sepetin %{Math.round(loyalty.maxRedeemBps / 100)}’i). Puan sipariş onayında düşer, ödeme tamamlanmazsa geri yüklenir.</p>
              </>
            ) : maxPts === 0 ? <p className="small muted">Bu sepette puan kullanılamıyor.</p> : null}
          </div>
        ) : null}
        <button className="btn" type="submit" disabled={busy} style={{ width: "100%", marginTop: 16 }}>{busy ? "Yönlendiriliyor…" : "Siparişi onayla ve öde ↗︎"}</button>
        <CrossSell />
      </aside>
    </form>
  );
}
