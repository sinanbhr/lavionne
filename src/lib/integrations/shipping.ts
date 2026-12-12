/**
 * Kargo adaptörü. Anlaşmalı firma API bilgisi gelene kadar "manual" mod:
 * takip numarası personel tarafından girilir, durumlar elle güncellenir ve bu durum müşteriye açıkça gösterilir.
 */
export type CarrierEvent = { status: "IN_TRANSIT" | "OUT_FOR_DELIVERY" | "DELIVERED" | "RETURNED" | "EXCEPTION"; location?: string; message?: string; occurredAt: Date };

export interface CarrierAdapter {
  name: string;
  mode: "manual" | "sandbox" | "live";
  createShipment(input: { orderNumber: string; recipient: { name: string; phone: string; address: string; city: string; district: string }; weightGr: number }):
    Promise<{ ok: true; trackingNo: string; labelUrl: string | null; trackingUrl: string | null } | { ok: false; error: string }>;
  track(trackingNo: string): Promise<CarrierEvent[]>;
}

export const manualCarrier: CarrierAdapter = {
  name: "manual",
  mode: "manual",
  async createShipment() { return { ok: false, error: "Manuel kargo modunda takip numarasını panelden girin" }; },
  async track() { return []; },
};

export const CARRIER_TRACKING_URLS: Record<string, string> = {
  yurtici: "https://www.yurticikargo.com/tr/online-servisler/gonderi-sorgula?code=",
  aras: "https://kargotakip.araskargo.com.tr/mainpage.aspx?code=",
  mng: "https://www.mngkargo.com.tr/gonderitakip/",
  ptt: "https://gonderitakip.ptt.gov.tr/Track/Verify?q=",
  surat: "https://www.suratkargo.com.tr/KargoTakip/?kargotakipno=",
};

export function carrierAdapter(name: string): CarrierAdapter {
  void name;
  return manualCarrier;
}
