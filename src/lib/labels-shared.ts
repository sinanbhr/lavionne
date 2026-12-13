/** Kargo firması görünen adları (etiket ve e-postalar). */
export const CARRIER_LABELS: Record<string, string> = {
  manual: "", yurtici: "Yurtiçi Kargo", aras: "Aras Kargo", mng: "MNG Kargo", ptt: "PTT Kargo", surat: "Sürat Kargo",
};

/** "yurtici" → "Yurtiçi Kargo"; bilinmeyen değer aynen. */
export const carrierName = (c: string) => CARRIER_LABELS[c] || (c === "manual" ? "Kargo" : c);

/** Para iadesi durum etiketleri (yönetim). */
export const REFUND_STATUS: Record<string, string> = {
  APPROVED: "Sırada", REQUESTED: "Sırada", PROCESSING: "PayTR'ye gönderiliyor", COMPLETED: "Tamamlandı", REJECTED: "Reddedildi",
  PROVIDER_PENDING: "Sağlayıcı panelinden elle yapılmalı", FAILED: "Başarısız", UNKNOWN: "Sonuç belirsiz · PayTR panelinden kontrol edin",
};
