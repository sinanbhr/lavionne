/**
 * E-Fatura / E-Arşiv entegratör adaptörü.
 * Gerçek GİB yetkili entegratör seçilene kadar yalnızca "mock" çalışır: belgeler açıkça
 * "TEST — YASAL BELGE DEĞİLDİR" olarak işaretlenir ve isLegal=false kalır.
 */
export type InvoiceRequest = {
  orderNumber: string; issueDate: Date; type: "INDIVIDUAL" | "CORPORATE";
  buyer: { name: string; taxOffice?: string; taxId?: string; address: string; email: string };
  lines: { name: string; quantity: number; unitKurus: number; taxRateBps: number; totalKurus: number }[];
  totalKurus: number;
};
export type InvoiceResult =
  | { ok: true; kind: "E_ARSIV" | "E_FATURA"; number: string; uuid: string; pdfUrl: string | null; isLegal: boolean; mode: "mock" | "sandbox" | "live" }
  | { ok: false; error: string; retryable: boolean };

export interface InvoiceProvider {
  name: string;
  configured(): boolean;
  /** Alıcının e-Fatura mükellefi olup olmadığı (VKN sorgusu). */
  isEInvoiceTaxpayer(taxId: string): Promise<boolean | null>;
  issue(req: InvoiceRequest): Promise<InvoiceResult>;
  cancel(uuid: string): Promise<{ ok: boolean; error?: string }>;
}

export const mockInvoiceProvider: InvoiceProvider = {
  name: "mock",
  configured: () => process.env.APP_ENV !== "production",
  async isEInvoiceTaxpayer() { return null; },
  async issue(req) {
    if (process.env.APP_ENV === "production") return { ok: false, error: "Test fatura sağlayıcısı production ortamında kullanılamaz", retryable: false };
    const uuid = crypto.randomUUID();
    return { ok: true, kind: req.type === "CORPORATE" ? "E_FATURA" : "E_ARSIV", number: `TEST${req.orderNumber.replace(/\D/g, "")}`, uuid, pdfUrl: null, isLegal: false, mode: "mock" };
  },
  async cancel() { return { ok: true }; },
};

export function invoiceProvider(name: string): InvoiceProvider {
  // Gerçek entegratör (ör. seçilecek GİB özel entegratörü) burada eklenecek.
  void name;
  return mockInvoiceProvider;
}
