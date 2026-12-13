/**
 * Kurumsal, görselli e-posta düzeni (onaylı tasarım: 12.12.2026).
 * E-posta istemcileri için tablo tabanlı, satır içi stiller; web fontu yok (Arial / Georgia).
 * Metin gövdesi panelden düzenlenebilen şablondan gelir; başlık, düğme ve bloklar şablon anahtarına göre eklenir.
 */
import { db } from "../db";
import { siteUrl } from "../env";
import { formatTRY } from "../money";
import { getSetting } from "../settings";
import { CARRIER_LABELS } from "../labels-shared";
import type { TemplateVars } from "./templates";

const C = { page: "#efede7", card: "#faf9f6", ink: "#22221f", dark: "#262822", soft: "#eeebe4", line: "#e3dfd7", muted: "#5a584f", label: "#6b675e", accent: "#8a624c", italic: "#87634d" };

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const abs = (u: string | null | undefined) => (!u ? "" : /^https?:\/\//.test(u) ? u : `${siteUrl()}${u.startsWith("/") ? "" : "/"}${u}`);

type Meta = { eyebrow: string; title: string; cta?: string; ctaHref?: "link" | "shop" | "account"; blocks?: ("code" | "items" | "address" | "track" | "steps" | "hero" | "invoice" | "amount")[]; step?: number; reason?: "order" | "account" | "marketing" };

/** {ad} vb. yer tutucular başlıkta değişkenle, [[ ]] içindeki kısım italik serif vurguyla. */
const META: Record<string, Meta> = {
  verify: { eyebrow: "HESAP DOĞRULAMA", title: "Hoş geldiniz, [[{ad}.]]", blocks: ["code"], cta: "Koleksiyonu keşfet", ctaHref: "shop", reason: "account" },
  welcome: { eyebrow: "LAVIONNE CIRCLE", title: "Aramıza hoş geldiniz, [[{ad}.]]", blocks: ["hero"], cta: "Koleksiyonu keşfet", ctaHref: "shop", reason: "account" },
  reset: { eyebrow: "ŞİFRE YENİLEME", title: "Şifrenizi [[yenileyin.]]", blocks: ["code"], reason: "account" },
  order: { eyebrow: "SİPARİŞİNİZ ALINDI · {siparisNo}", title: "Teşekkür ederiz, [[{ad}.]]", blocks: ["items", "address"], cta: "Siparişimi görüntüle", ctaHref: "link", reason: "order" },
  payment_success: { eyebrow: "ÖDEME ONAYLANDI · {siparisNo}", title: "Siparişiniz [[hazırlanıyor.]]", blocks: ["steps", "items", "address"], step: 1, cta: "Siparişimi görüntüle", ctaHref: "link", reason: "order" },
  payment_failed: { eyebrow: "ÖDEME TAMAMLANAMADI · {siparisNo}", title: "Ödemeniz [[tamamlanamadı.]]", cta: "Ödemeyi tekrar dene", ctaHref: "link", reason: "order" },
  shipping: { eyebrow: "KARGOYA VERİLDİ · {siparisNo}", title: "Siparişiniz [[yolda.]]", blocks: ["hero", "steps", "track"], step: 3, cta: "Kargomu takip et", ctaHref: "link", reason: "order" },
  delivered: { eyebrow: "TESLİM EDİLDİ · {siparisNo}", title: "Keyifle [[kullanın.]]", blocks: ["steps"], step: 4, cta: "Deneyiminizi paylaşın", ctaHref: "link", reason: "order" },
  invoice: { eyebrow: "FATURANIZ HAZIR · {siparisNo}", title: "Faturanız [[hazır.]]", blocks: ["invoice"], cta: "Faturayı görüntüle", ctaHref: "link", reason: "order" },
  cancel: { eyebrow: "SİPARİŞ İPTALİ · {siparisNo}", title: "Siparişiniz [[iptal edildi.]]", blocks: ["items"], cta: "Hesabıma git", ctaHref: "account", reason: "order" },
  refund: { eyebrow: "İADE · {siparisNo}", title: "İadeniz [[işlendi.]]", blocks: ["amount"], cta: "Hesabıma git", ctaHref: "account", reason: "order" },
  return_requested: { eyebrow: "TALEP ALINDI · {talepNo}", title: "Talebiniz [[alındı.]]", cta: "Talebimi görüntüle", ctaHref: "link", reason: "order" },
  return_approved: { eyebrow: "TALEP ONAYLANDI · {talepNo}", title: "Ürünü [[gönderebilirsiniz.]]", cta: "Talebimi görüntüle", ctaHref: "link", reason: "order" },
  return_rejected: { eyebrow: "TALEP · {talepNo}", title: "Talebiniz [[hakkında.]]", cta: "Talebimi görüntüle", ctaHref: "link", reason: "order" },
  return_received: { eyebrow: "ÜRÜN ULAŞTI · {talepNo}", title: "Ürününüz [[bize ulaştı.]]", cta: "Talebimi görüntüle", ctaHref: "link", reason: "order" },
  return_resolved: { eyebrow: "TALEP SONUÇLANDI · {talepNo}", title: "Talebiniz [[sonuçlandı.]]", cta: "Ayrıntıları görüntüle", ctaHref: "link", reason: "order" },
  admin_return: { eyebrow: "İADE / DEĞİŞİM · {talepNo}", title: "{aciklama}", cta: "Panelde aç", ctaHref: "link", reason: "order" },
  review: { eyebrow: "DEĞERLENDİRME", title: "{urun} [[nasıl?]]", cta: "Yorum yaz", ctaHref: "link", reason: "order" },
  back_in_stock: { eyebrow: "YENİDEN STOKTA", title: "[[{urun}]] geri döndü.", cta: "Ürünü incele", ctaHref: "link", reason: "account" },
  abandoned_cart: { eyebrow: "SEPETİNİZ", title: "Seçtikleriniz [[sizi bekliyor.]]", blocks: ["hero"], cta: "Sepete dön", ctaHref: "link", reason: "marketing" },
  birthday: { eyebrow: "DOĞUM GÜNÜ", title: "İyi ki doğdunuz, [[{ad}.]]", blocks: ["code"], cta: "Alışverişe başla", ctaHref: "shop", reason: "marketing" },
  admin_new_order: { eyebrow: "YENİ SİPARİŞ · {siparisNo}", title: "{tutar} [[yeni sipariş.]]", blocks: ["items", "address"], cta: "Panelde aç", ctaHref: "link", reason: "order" },
  newsletter_confirm: { eyebrow: "THE LAVIONNE LETTER", title: "Aboneliğinizi [[onaylayın.]]", cta: "Aboneliği onayla", ctaHref: "link", reason: "account" },
  marketing: { eyebrow: "THE LAVIONNE LETTER", title: "Yeni koleksiyon [[notları.]]", blocks: ["hero"], cta: "Koleksiyonu keşfet", ctaHref: "shop", reason: "marketing" },
};
const FALLBACK: Meta = { eyebrow: "LA VIONNE", title: "Her detay bir [[sanat.]]", reason: "account" };

function fill(s: string, v: TemplateVars) {
  return s.replace(/\{(\w+)\}/g, (_m, k: string) => (v as Record<string, string | undefined>)[k] ?? "").replace(/\s{2,}/g, " ").trim();
}
function titleHtml(t: string) {
  return esc(t).replace(/\[\[(.*?)\]\]/g, `<i style="font-family:Georgia,'Times New Roman',serif;font-weight:400;color:${C.italic}">$1</i>`);
}

/** Gövde metnini sadeleştirir: selamlama, slogan, bağlantı ve kod blokları ayrıca gösterildiği için metinden çıkarılır. */
export function bodyParagraphs(body: string, v: TemplateVars): string[] {
  const link = v.link ?? "";
  return body.split(/\n{2,}/).map((p) => {
    let t = p.trim();
    // "Siparişinizi takip edin: <bağlantı>" gibi satırlar düğmeyle aynı işi yaptığı için tamamen çıkarılır
    if (link) t = t.split("\n").map((l) => {
      if (!l.includes(link)) return l;
      const rest = l.replace(link, "").trim();
      return /:$/.test(rest) && rest.length <= 48 ? "" : rest.replace(/[:\s]+$/, "");
    }).filter((l) => l.trim()).join("\n");
    if (v.kod) t = t.replace(new RegExp(`[:\\s]*${v.kod.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`), "");
    return t.trim();
  }).filter((t) => t && !/^Merhaba\b[^\n]*,?$/i.test(t) && t !== "Her detay bir sanat." && t !== v.slogan);
}

type OrderData = Awaited<ReturnType<typeof loadOrder>>;
async function loadOrder(number?: string) {
  if (!number) return null;
  return db.order.findUnique({ where: { number }, include: { items: true, shipments: { where: { isReturn: false }, orderBy: { createdAt: "desc" }, take: 1 }, invoices: { orderBy: { createdAt: "desc" }, take: 1 } } });
}

async function heroImage(o: OrderData): Promise<string | null> {
  const fromOrder = o?.items.find((i) => i.imageUrl)?.imageUrl;
  if (fromOrder) return abs(fromOrder);
  const p = await db.product.findFirst({ where: { status: "PUBLISHED", featured: true }, orderBy: { featuredOrder: "asc" }, include: { images: { orderBy: { sortOrder: "asc" }, take: 1, include: { media: true } } } });
  return p?.images[0]?.media.url ? abs(p.images[0].media.url) : null;
}

const label = (t: string) => `<div style="font-size:10px;letter-spacing:.16em;font-weight:700;color:${C.label};margin:0 0 6px">${t}</div>`;
const row = (inner: string, pad = "0 40px") => `<tr><td style="padding:${pad}">${inner}</td></tr>`;

function itemsBlock(o: NonNullable<OrderData>) {
  const lines = o.items.map((i) => `<tr>
<td width="72" style="padding:12px 0;border-bottom:1px solid ${C.line}">${i.imageUrl ? `<img src="${esc(abs(i.imageUrl))}" width="64" height="64" alt="" style="display:block;width:64px;height:64px;object-fit:cover;border-radius:12px">` : `<div style="width:64px;height:64px;border-radius:12px;background:${C.soft}"></div>`}</td>
<td style="padding:12px 12px;border-bottom:1px solid ${C.line};font-size:15px;font-weight:700;letter-spacing:-.01em">${esc(i.productName)}<div style="font-size:12px;font-weight:400;color:${C.label};margin-top:4px">${esc(i.variantName)} · ${i.quantity} adet</div></td>
<td align="right" style="padding:12px 0;border-bottom:1px solid ${C.line};font-size:14px;font-weight:700;white-space:nowrap">${formatTRY(i.lineTotalKurus)}</td></tr>`).join("");
  const sum = (k: string, v: string, strong = false) => `<tr><td style="padding:${strong ? "12px 0 0" : "4px 0"};font-size:${strong ? 17 : 13}px;${strong ? `font-weight:700;color:${C.ink};border-top:1px solid ${C.ink}` : `color:${C.muted}`}">${k}</td><td align="right" style="padding:${strong ? "12px 0 0" : "4px 0"};font-size:${strong ? 17 : 13}px;${strong ? `font-weight:700;color:${C.ink};border-top:1px solid ${C.ink}` : `color:${C.muted}`}">${v}</td></tr>`;
  return `${label("SİPARİŞ ÖZETİ")}<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid ${C.line}">${lines}</table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:10px">${sum("Ara toplam", formatTRY(o.subtotalKurus))}${o.discountKurus ? sum("İndirim", `−${formatTRY(o.discountKurus)}`) : ""}${sum("Kargo", o.shippingKurus ? formatTRY(o.shippingKurus) : "Ücretsiz")}${sum("KDV (dahil)", formatTRY(o.taxKurus))}${sum("Toplam", formatTRY(o.totalKurus), true)}</table>`;
}

function card(title: string, body: string) {
  return `<td valign="top" style="background:${C.soft};border-radius:14px;padding:16px 18px;font-size:13px;line-height:1.6;color:#3d3b35">${label(title)}${body}</td>`;
}

function stepsBlock(active: number) {
  const names = ["Alındı", "Hazırlanıyor", "Kargoda", "Teslim"];
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid ${C.line};border-bottom:1px solid ${C.line}"><tr>${names.map((n, i) => {
    const on = i < active;
    return `<td align="center" width="25%" style="padding:18px 4px"><div style="width:14px;height:14px;border-radius:7px;background:${on ? C.dark : "#d8d4c9"};margin:0 auto 8px"></div><div style="font-size:11px;font-weight:700;color:${on ? C.ink : C.label}">${n}</div></td>`;
  }).join("")}</tr></table>`;
}

function button(text: string, href: string) {
  return `<table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="background:${C.dark};border-radius:100px"><a href="${esc(href)}" style="display:inline-block;padding:15px 26px;font-size:13px;font-weight:700;color:#ffffff;text-decoration:none;font-family:Arial,Helvetica,sans-serif">${esc(text)}&nbsp;&nbsp;→</a></td></tr></table>`;
}

export async function renderEmail(templateKey: string, body: string, vars: TemplateVars, opts: { preview?: boolean } = {}): Promise<string> {
  const meta = META[templateKey] ?? FALLBACK;
  const [brand, company, o] = await Promise.all([getSetting("brand"), getSetting("company"), loadOrder(vars.siparisNo)]);
  const v: TemplateVars = { ...vars };
  const site = siteUrl();
  const href = meta.ctaHref === "shop" ? `${site}/urunler` : meta.ctaHref === "account" ? `${site}/hesabim` : (v.link || o?.shipments[0]?.trackingUrl || "");
  const trackHref = templateKey === "shipping" ? (o?.shipments[0]?.trackingUrl || v.link || "") : href;
  const parts: string[] = [];
  const blocks = meta.blocks ?? [];

  if (blocks.includes("hero")) {
    const img = await heroImage(o);
    if (img) parts.push(row(`<img src="${esc(img)}" width="520" alt="" style="display:block;width:100%;max-width:520px;height:auto;max-height:280px;object-fit:cover;border-radius:14px">`, "32px 40px 0"));
  }
  parts.push(row(`<div style="font-size:10px;letter-spacing:.18em;font-weight:700;color:${C.accent}">${esc(fill(meta.eyebrow, v))}</div>
<h1 style="margin:14px 0 0;font-family:Arial,Helvetica,sans-serif;font-size:32px;line-height:1.1;font-weight:700;letter-spacing:-.04em;color:${C.ink}">${titleHtml(fill(meta.title, v))}</h1>`, "36px 40px 0"));
  const paras = bodyParagraphs(body, v);
  if (paras.length) parts.push(row(paras.map((p) => `<p style="margin:0 0 14px;font-size:15px;line-height:1.7;color:${C.muted}">${esc(p).replace(/\n/g, "<br>")}</p>`).join(""), "18px 40px 0"));
  if (blocks.includes("code") && v.kod) {
    parts.push(row(`<div style="background:${C.soft};border-radius:14px;padding:24px 16px;text-align:center">${label(templateKey === "birthday" ? "SİZE ÖZEL KOD" : "KODUNUZ")}<div style="font-size:36px;letter-spacing:.3em;font-weight:700;color:${C.ink};padding-left:.3em">${esc(v.kod)}</div>${templateKey === "birthday" ? "" : `<div style="font-size:12px;color:${C.label};margin-top:10px">Kod 15 dakika geçerlidir. Kimseyle paylaşmayın.</div>`}</div>`, "6px 40px 0"));
  }
  if (blocks.includes("steps") && meta.step) parts.push(row(stepsBlock(meta.step), "14px 40px 0"));
  if (blocks.includes("track")) {
    const carrier = CARRIER_LABELS[v.kargoFirmasi ?? ""] || v.kargoFirmasi || "";
    parts.push(row(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>${card("KARGO FİRMASI", esc(carrier || "—"))}<td width="12"></td>${card("TAKİP NUMARASI", `<strong style="letter-spacing:.04em;color:${C.ink}">${esc(v.takipNo ?? "—")}</strong>`)}</tr></table>`, "20px 40px 0"));
  }
  if (blocks.includes("items") && o) parts.push(row(itemsBlock(o), "22px 40px 0"));
  if (blocks.includes("address") && o) {
    const a = o.shippingAddress as Record<string, string>;
    parts.push(row(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>${card("TESLİMAT ADRESİ", `${esc(a.fullName ?? "")}<br>${esc(a.line ?? "")}<br>${esc([a.district, a.city].filter(Boolean).join(" / "))}`)}<td width="12"></td>${card("TESLİMAT", `${esc((await getSetting("shipping")).estimate)}<br>Kartla güvenli ödeme`)}</tr></table>`, "22px 40px 0"));
  }
  if (blocks.includes("invoice")) parts.push(row(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>${card("FATURA NO", `<strong style="color:${C.ink}">${esc(v.faturaNo ?? o?.invoices[0]?.number ?? "—")}</strong>`)}</tr></table>`, "20px 40px 0"));
  if (blocks.includes("amount") && v.tutar) parts.push(row(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>${card("İADE TUTARI", `<span style="font-size:22px;font-weight:700;color:${C.ink}">${esc(v.tutar)}</span><br>Bankanıza bağlı olarak hesabınıza yansıması birkaç iş günü sürebilir.`)}</tr></table>`, "20px 40px 0"));
  const ctaUrl = templateKey === "shipping" ? trackHref : href;
  if (meta.cta && ctaUrl) parts.push(row(button(meta.cta, ctaUrl), "28px 40px 0"));

  const reason = meta.reason === "order" ? "Bu e-posta, lavionne.com üzerinden verdiğiniz sipariş nedeniyle gönderilmiştir."
    : meta.reason === "marketing" ? "Bu e-postayı ticari ileti onayınız nedeniyle aldınız."
    : "Bu e-posta, lavionne.com hesabınızla ilgili olduğu için gönderilmiştir.";
  const unsub = meta.reason === "marketing" ? `<br><a href="${esc(v.link || `${site}/hesabim`)}" style="color:${C.ink}">Abonelikten ayrıl</a>` : "";
  const preheader = paras[0]?.slice(0, 110) ?? fill(meta.eyebrow, v);
  return wrap({ brand, company, parts, preheader, reason, unsub, preview: opts.preview });
}

type Brand = Awaited<ReturnType<typeof getSetting<"brand">>>;
type Company = Awaited<ReturnType<typeof getSetting<"company">>>;
function wrap(x: { brand: Brand; company: Company; parts: string[]; preheader: string; reason: string; unsub: string; preview?: boolean; pixel?: string }) {
  const { brand, company, parts } = x;
  const site = siteUrl();
  const legal = [company.legalName, company.address, company.mersis ? `MERSİS ${company.mersis}` : ""].filter(Boolean).map(esc).join(" · ");
  const logo = abs(brand.logoDesktop);
  const preheader = esc(x.preheader);
  const reason = x.reason, unsub = x.unsub, opts = { preview: x.preview };
  return `<!doctype html><html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(brand.name)}</title></head>
<body style="margin:0;padding:0;background:${C.page};-webkit-text-size-adjust:100%">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${preheader}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.page}"><tr><td align="center" style="padding:${opts.preview ? "24px" : "28px"} 12px">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:${C.card};border-radius:20px;overflow:hidden;font-family:Arial,Helvetica,sans-serif;color:${C.ink}">
<tr><td align="center" style="background:${C.dark};color:#f5f2eb;font-size:10px;letter-spacing:.22em;padding:11px 16px">HER DETAY BİR SANAT.</td></tr>
<tr><td align="center" style="padding:30px 40px 24px;border-bottom:1px solid ${C.line}"><a href="${esc(site)}"><img src="${esc(logo)}" width="180" alt="${esc(brand.logoAlt || brand.name)}" style="display:block;width:180px;height:auto;border:0"></a></td></tr>
${parts.join("\n")}
<tr><td style="padding:36px 0 0"></td></tr>
<tr><td style="background:${C.page};padding:26px 40px;font-size:12px;line-height:1.6;color:#5f5d55">
<div style="font-weight:700;margin-bottom:10px"><a href="${esc(site)}/urunler" style="color:${C.ink};text-decoration:none">Koleksiyon</a>&nbsp;&nbsp;&nbsp;<a href="${esc(site)}/hesabim" style="color:${C.ink};text-decoration:none">Hesabım</a>&nbsp;&nbsp;&nbsp;<a href="${esc(site)}/siparis-takibi" style="color:${C.ink};text-decoration:none">Sipariş takibi</a></div>
${reason}${legal ? `<br>${legal}` : ""}${unsub}
<div style="font-family:Georgia,'Times New Roman',serif;font-style:italic;font-size:14px;color:${C.italic};margin-top:10px">Her detay bir sanat.</div>
</td></tr></table>
</td></tr></table>${x.pixel ?? ""}</body></html>`;
}
export type CampaignProduct = { name: string; priceKurus: number; compareKurus?: number | null; image: string | null; url: string };
export type CampaignContent = { eyebrow: string; heading: string; body: string; preheader?: string | null; heroUrl?: string | null; products: CampaignProduct[]; ctaLabel?: string | null; ctaUrl?: string | null };

/** Bülten kampanyası: onaylı kurumsal düzen + ürün kartları. Bağlantılar linkWrap ile tıklama takibine sarılabilir. */
export async function renderCampaign(c: CampaignContent, o: { unsubUrl: string; pixelUrl?: string; linkWrap?: (url: string) => string; preview?: boolean }) {
  const [brand, company] = await Promise.all([getSetting("brand"), getSetting("company")]);
  const L = (u: string) => (o.linkWrap ? o.linkWrap(abs(u)) : abs(u));
  const parts: string[] = [];
  if (c.heroUrl) parts.push(row(`<img src="${esc(abs(c.heroUrl))}" width="520" alt="" style="display:block;width:100%;max-width:520px;height:auto;max-height:300px;object-fit:cover;border-radius:14px">`, "32px 40px 0"));
  parts.push(row(`<div style="font-size:10px;letter-spacing:.18em;font-weight:700;color:${C.accent}">${esc(c.eyebrow)}</div>
<h1 style="margin:14px 0 0;font-family:Arial,Helvetica,sans-serif;font-size:32px;line-height:1.1;font-weight:700;letter-spacing:-.04em;color:${C.ink}">${titleHtml(c.heading)}</h1>`, "36px 40px 0"));
  const paras = c.body.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  if (paras.length) parts.push(row(paras.map((p) => `<p style="margin:0 0 14px;font-size:15px;line-height:1.7;color:${C.muted}">${esc(p).replace(/\n/g, "<br>")}</p>`).join(""), "18px 40px 0"));
  if (c.products.length) {
    const cell = (p: CampaignProduct) => `<td valign="top" width="50%" style="padding:0 6px 14px">
<a href="${esc(L(p.url))}" style="text-decoration:none;color:${C.ink}">${p.image ? `<img src="${esc(abs(p.image))}" width="248" alt="${esc(p.name)}" style="display:block;width:100%;max-width:248px;height:auto;aspect-ratio:1/1;object-fit:cover;border-radius:12px;background:${C.soft}">` : `<div style="height:200px;border-radius:12px;background:${C.soft}"></div>`}
<div style="font-size:15px;font-weight:700;margin-top:10px;letter-spacing:-.01em">${esc(p.name)}</div>
<div style="font-size:14px;margin-top:4px;color:${C.ink}">${p.compareKurus ? `<s style="color:${C.label};font-weight:400">${formatTRY(p.compareKurus)}</s>&nbsp; ` : ""}<strong>${formatTRY(p.priceKurus)}</strong></div>
<div style="font-size:12px;font-weight:700;color:${C.accent};margin-top:6px">İncele →</div></a></td>`;
    const rows: string[] = [];
    for (let i = 0; i < c.products.length; i += 2) rows.push(`<tr>${cell(c.products[i]!)}${c.products[i + 1] ? cell(c.products[i + 1]!) : `<td width="50%"></td>`}</tr>`);
    parts.push(row(`${label("SEÇKİ")}<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 -6px">${rows.join("")}</table>`, "22px 40px 0"));
  }
  if (c.ctaLabel && c.ctaUrl) parts.push(row(button(c.ctaLabel, L(c.ctaUrl)), "18px 40px 0"));
  const unsub = `<br><a href="${esc(o.unsubUrl)}" style="color:${C.ink}">Abonelikten ayrıl</a>`;
  const html = wrap({
    brand, company, parts, preheader: c.preheader || paras[0]?.slice(0, 110) || c.heading.replace(/\[\[|\]\]/g, ""),
    reason: "Bu e-postayı LA VIONNE bülten aboneliğiniz ve ticari ileti onayınız nedeniyle aldınız.", unsub, preview: o.preview,
    pixel: o.pixelUrl ? `<img src="${esc(o.pixelUrl)}" width="1" height="1" alt="" style="display:block;width:1px;height:1px;border:0">` : "",
  });
  const text = [c.heading.replace(/\[\[|\]\]/g, ""), ...paras, ...c.products.map((p) => `${p.name} — ${formatTRY(p.priceKurus)}: ${abs(p.url)}`), c.ctaUrl ? `${c.ctaLabel ?? "Keşfet"}: ${abs(c.ctaUrl)}` : "", "", `Abonelikten ayrıl: ${o.unsubUrl}`].filter((l) => l !== undefined).join("\n\n");
  return { html, text };
}
