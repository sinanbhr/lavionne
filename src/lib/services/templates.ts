/** Varsayılan Türkçe, markalı mesaj şablonları. Panelden düzenlenebilir (MessageTemplate tablosu). */
export const TEMPLATE_VARIABLES = ["ad", "siparisNo", "tutar", "kod", "link", "takipNo", "kargoFirmasi", "faturaNo", "urun", "magaza", "slogan", "talepNo", "aciklama"] as const;
export type TemplateVars = Partial<Record<(typeof TEMPLATE_VARIABLES)[number], string>>;

type Def = { key: string; channel: "EMAIL" | "SMS"; name: string; subject?: string; body: string; marketing?: boolean };

export const DEFAULT_TEMPLATES: Def[] = [
  { key: "verify", channel: "EMAIL", name: "E-posta doğrulama", subject: "LA VIONNE doğrulama kodunuz", body: "Merhaba {{ad}},\n\nLA VIONNE hesabınızı etkinleştirmek için aşağıdaki kodu doğrulama ekranına girin: {{kod}}\n\nBu işlemi siz başlatmadıysanız e-postayı dikkate almayın.\n\n{{slogan}}" },
  { key: "welcome", channel: "EMAIL", name: "Hoş geldiniz", subject: "LA VIONNE dünyasına hoş geldiniz", body: "Merhaba {{ad}},\n\nLavionne Dünyası'na hoş geldiniz. Yeni koleksiyonlar ve size özel ayrıcalıklar sizi bekliyor.\n\n{{slogan}}" },
  { key: "reset", channel: "EMAIL", name: "Şifre yenileme", subject: "Şifre yenileme kodunuz", body: "Merhaba {{ad}},\n\nŞifrenizi yenilemek için aşağıdaki kodu kullanın: {{kod}}\n\nBu talebi siz yapmadıysanız bu e-postayı dikkate almayın; şifreniz değişmez." },
  { key: "order", channel: "EMAIL", name: "Sipariş alındı", subject: "{{siparisNo}} numaralı siparişiniz alındı", body: "Merhaba {{ad}},\n\n{{siparisNo}} numaralı siparişiniz alındı. Ödenecek tutar: {{tutar}}.\n\nSiparişinizi takip edin: {{link}}" },
  { key: "payment_success", channel: "EMAIL", name: "Ödeme başarılı", subject: "Siparişiniz alındı, ödemeniz onaylandı · {{siparisNo}}", body: "Merhaba {{ad}},\n\n{{siparisNo}} numaralı siparişinizin ödemesi ({{tutar}}) onaylandı. Siparişiniz özenle hazırlanıyor." },
  { key: "payment_failed", channel: "EMAIL", name: "Ödeme başarısız", subject: "Ödemeniz tamamlanamadı · {{siparisNo}}", body: "Merhaba {{ad}},\n\n{{siparisNo}} numaralı siparişinizin ödemesi tamamlanamadı. Tekrar denemek için: {{link}}" },
  { key: "shipping", channel: "EMAIL", name: "Kargoya verildi", subject: "Siparişiniz yolda · {{siparisNo}}", body: "Merhaba {{ad}},\n\n{{siparisNo}} numaralı siparişiniz {{kargoFirmasi}} ile kargoya verildi. Takip no: {{takipNo}}\n{{link}}" },
  { key: "shipping", channel: "SMS", name: "Kargoya verildi (SMS)", body: "LA VIONNE: {{siparisNo}} siparisiniz kargoda. Takip: {{takipNo}}" },
  { key: "delivered", channel: "EMAIL", name: "Teslimat / yorum daveti", subject: "Siparişiniz teslim edildi, deneyiminizi değerlendirir misiniz?", body: "Merhaba {{ad}},\n\n{{siparisNo}} numaralı siparişiniz teslim edildi. Deneyiminizi değerlendirmek ister misiniz? {{link}}" },
  { key: "invoice", channel: "EMAIL", name: "Fatura hazır", subject: "Faturanız hazır · {{siparisNo}}", body: "Merhaba {{ad}},\n\n{{siparisNo}} numaralı siparişinizin faturası ({{faturaNo}}) hesabınızda: {{link}}" },
  { key: "cancel", channel: "EMAIL", name: "Sipariş iptali", subject: "Siparişiniz iptal edildi · {{siparisNo}}", body: "Merhaba {{ad}},\n\n{{siparisNo}} numaralı siparişiniz iptal edildi. Ödeme yapıldıysa iade süreci başlatılmıştır." },
  { key: "refund", channel: "EMAIL", name: "İade", subject: "İadeniz işlendi · {{siparisNo}}", body: "Merhaba {{ad}},\n\n{{siparisNo}} numaralı siparişiniz için {{tutar}} tutarındaki iadeniz işlendi." },
  { key: "return_requested", channel: "EMAIL", name: "İade/değişim talebi alındı", subject: "Talebiniz alındı · {{talepNo}}", body: "Merhaba {{ad}},\n\n{{siparisNo}} numaralı siparişiniz için {{talepNo}} numaralı talebiniz alındı. En kısa sürede inceleyip size dönüş yapacağız.\n\nTalebinizi takip edin: {{link}}" },
  { key: "return_approved", channel: "EMAIL", name: "İade/değişim talebi onaylandı", subject: "Talebiniz onaylandı, ürünü gönderebilirsiniz · {{talepNo}}", body: "Merhaba {{ad}},\n\n{{talepNo}} numaralı talebiniz onaylandı. Ürünü aşağıdaki bilgilerle bize gönderebilirsiniz:\n\n{{aciklama}}\n\nÜrün bize ulaşıp kontrol edildikten sonra sonucu size bildireceğiz.\n\nTalebinizi takip edin: {{link}}" },
  { key: "return_rejected", channel: "EMAIL", name: "İade/değişim talebi reddedildi", subject: "Talebiniz hakkında · {{talepNo}}", body: "Merhaba {{ad}},\n\n{{talepNo}} numaralı talebinizi maalesef onaylayamadık.\n\nGerekçe: {{aciklama}}\n\nSorularınız için bu e-postayı yanıtlayabilirsiniz. Talebiniz: {{link}}" },
  { key: "return_received", channel: "EMAIL", name: "İade ürünü teslim alındı", subject: "Ürününüz bize ulaştı · {{talepNo}}", body: "Merhaba {{ad}},\n\n{{talepNo}} numaralı talebinize ait ürün bize ulaştı ve kontrol ediliyor. Sonucu en kısa sürede bildireceğiz.\n\nTalebiniz: {{link}}" },
  { key: "return_resolved", channel: "EMAIL", name: "İade/değişim sonucu", subject: "Talebiniz sonuçlandı · {{talepNo}}", body: "Merhaba {{ad}},\n\n{{talepNo}} numaralı talebiniz sonuçlandı.\n\n{{aciklama}}\n\nAyrıntılar ve itiraz için: {{link}}" },
  { key: "admin_return", channel: "EMAIL", name: "İade/değişim bildirimi (mağaza sahibine)", subject: "{{aciklama}} · {{talepNo}}", body: "{{aciklama}}\n\nTalep: {{talepNo}}\nSipariş: {{siparisNo}}\nMüşteri: {{ad}}\n\nYönetim panelinde açın: {{link}}" },
  { key: "review", channel: "EMAIL", name: "Değerlendirme hatırlatma", subject: "{{urun}} hakkında ne düşünüyorsunuz?", body: "Merhaba {{ad}},\n\n{{urun}} ile ilgili deneyiminizi paylaşın: {{link}}" },
  { key: "back_in_stock", channel: "EMAIL", name: "Stok geldi", subject: "{{urun}} yeniden stokta", body: "Merhaba,\n\nBeklediğiniz {{urun}} yeniden stokta: {{link}}", marketing: false },
  { key: "abandoned_cart", channel: "EMAIL", name: "Terk edilen sepet", subject: "Sepetiniz sizi bekliyor", body: "Merhaba {{ad}},\n\nSepetinizdeki parçalar sizi bekliyor: {{link}}", marketing: true },
  { key: "birthday", channel: "EMAIL", name: "Doğum günü", subject: "İyi ki doğdunuz, {{ad}}", body: "Merhaba {{ad}},\n\nDoğum gününüzü kutlarız. Size özel kodunuz: {{kod}}", marketing: true },
  { key: "admin_new_order", channel: "SMS", name: "Yeni sipariş (yönetici SMS)", body: "LA VIONNE: Yeni siparis olustu. No: {{siparisNo}} Tutar: {{tutar}} Musteri: {{ad}}" },
  { key: "admin_new_order", channel: "EMAIL", name: "Yeni sipariş (mağaza sahibine)", subject: "Yeni sipariş · {{siparisNo}} · {{tutar}}", body: "Yeni bir sipariş ödendi.\n\nSipariş: {{siparisNo}}\nMüşteri: {{ad}}\nTutar: {{tutar}}\n\nYönetim panelinde görüntüleyin: {{link}}" },
  { key: "newsletter_confirm", channel: "EMAIL", name: "Bülten onayı", subject: "The Lavionne Letter aboneliğinizi onaylayın", body: "Merhaba,\n\nAboneliğinizi onaylamak için: {{link}}\n\n{{slogan}}" },
  { key: "marketing", channel: "EMAIL", name: "Koleksiyon bülteni", subject: "The Lavionne Letter", body: "Yeni koleksiyon notları...\n\nAbonelikten ayrılmak için: {{link}}", marketing: true },
];

/** Yalnızca izin verilen değişkenler değiştirilir; diğerleri boş kalır. HTML kaçışı uygulanır. */
export function renderTemplate(body: string, vars: TemplateVars, opts: { html?: boolean } = {}): string {
  return body.replace(/\{\{\s*([a-zA-Z]+)\s*\}\}/g, (_m, k: string) => {
    if (!(TEMPLATE_VARIABLES as readonly string[]).includes(k)) return "";
    const v = vars[k as keyof TemplateVars] ?? "";
    return opts.html ? v.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!) : v;
  });
}

export function emailHtml(text: string): string {
  const paragraphs = text.split(/\n{2,}/).map((p) => `<p style="margin:0 0 16px;line-height:1.7">${p.replace(/\n/g, "<br>")}</p>`).join("");
  return `<!doctype html><html lang="tr"><body style="margin:0;background:#faf9f6;font-family:Arial,Helvetica,sans-serif;color:#22221f"><div style="max-width:560px;margin:0 auto;padding:32px 24px"><div style="font-family:Georgia,serif;font-size:24px;letter-spacing:.08em;margin-bottom:24px">LA VIONNE</div>${paragraphs}<hr style="border:0;border-top:1px solid #e3dfd7;margin:24px 0"><p style="font-size:12px;color:#77756d">Her detay bir sanat.</p></div></body></html>`;
}
