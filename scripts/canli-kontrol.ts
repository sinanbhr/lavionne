/**
 * Canlıya geçiş öncesi hazırlık kontrolü. Sunucuda container içinde çalışır:
 *   docker exec lavionne-web npx tsx scripts/canli-kontrol.ts
 * Kritik eksik varsa çıkış kodu 2 döner (geçiş betiği durur). Gizli değer yazdırmaz.
 */
import { PrismaClient } from "@prisma/client";
import { cfg, loadSecrets } from "../src/lib/secrets";

type Row = { ok: boolean; critical: boolean; text: string };
async function main() {
  const db = new PrismaClient();
  await loadSecrets(0);
  const company = ((await db.setting.findUnique({ where: { key: "company" } }))?.value ?? {}) as Record<string, string>;
  const payment = ((await db.setting.findUnique({ where: { key: "payment" } }))?.value ?? {}) as Record<string, string>;
  const [published, drafts, staffNoMfa, testOrders, demo] = await Promise.all([
    db.product.count({ where: { status: "PUBLISHED", archivedAt: null, isDemo: false } }),
    db.page.findMany({ where: { key: { in: ["mesafeli-satis", "on-bilgilendirme", "kvkk", "teslimat-iade", "gizlilik", "cerez"] }, OR: [{ legalDraft: true }, { status: { not: "PUBLISHED" } }] }, select: { title: true } }),
    db.staffUser.count({ where: { active: true, mfaEnabled: false } }),
    db.order.count({ where: { isTest: true } }),
    db.product.count({ where: { isDemo: true } }),
  ]);
  const provider = payment.provider ?? "paytr";
  const rows: Row[] = [
    { critical: true, ok: provider === "paytr" && !!cfg("PAYTR_MERCHANT_ID") && !!cfg("PAYTR_MERCHANT_KEY") && !!cfg("PAYTR_MERCHANT_SALT"), text: "PayTR mağaza bilgileri girilmiş" },
    // PAYTR_ONAY_BEKLENIYOR=1: PayTR mağaza onayı beklenirken site yayına alınabilir; ödeme sayfası "kısa süre içinde açılacak" der, sipariş/tahsilat olmaz
    process.env.PAYTR_ONAY_BEKLENIYOR === "1" && cfg("PAYTR_TEST_MODE") !== "0"
      ? { critical: false, ok: false, text: "PayTR onayı bekleniyor: ödeme sayfası kapalı. Onay e-postası gelince Entegrasyon bilgileri → PayTR → Mod: Canlı yapın" }
      : { critical: true, ok: cfg("PAYTR_TEST_MODE") === "0", text: "PayTR modu: Canlı (Entegrasyon bilgileri → PayTR → Mod)" },
    { critical: true, ok: published > 0, text: `Yayında gerçek ürün var (${published})` },
    { critical: true, ok: !!company.legalName && !!company.address && !!company.taxNo, text: "Şirket bilgileri: unvan, adres, vergi no (Yetkiler ve ayarlar)" },
    { critical: true, ok: demo === 0, text: "Demo ürün yok" },
    { critical: false, ok: !!company.mersis, text: "MERSİS numarası" },
    { critical: false, ok: drafts.length === 0, text: drafts.length ? `Yasal metinler avukat onaylı değil/taslak: ${drafts.map((d) => d.title).join(", ")}` : "Yasal metinler onaylı" },
    { critical: false, ok: !!cfg("SMTP_HOST") && !!cfg("SMTP_USER"), text: "E-posta (SMTP) ayarlı" },
    { critical: false, ok: cfg("SMTP_TLS") !== "none", text: "E-posta şifreli bağlantı (TLS)" },
    { critical: false, ok: staffNoMfa === 0, text: "Tüm yöneticilerde iki adımlı doğrulama açık" },
    { critical: false, ok: true, text: `Silinecek test siparişi: ${testOrders}` },
  ];
  for (const r of rows) console.log(`${r.ok ? "✓" : r.critical ? "✗ KRİTİK" : "! uyarı "} ${r.text}`);
  await db.$disconnect();
  if (rows.some((r) => r.critical && !r.ok)) { console.log("\nKritik eksikler tamamlanmadan canlıya geçilmez."); process.exit(2); }
}
main().catch((e) => { console.error(e); process.exit(1); });
