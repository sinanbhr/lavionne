import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { appEnv } from "@/lib/env";
import { getCustomer } from "@/lib/session";
import { formatTRY } from "@/lib/money";
import { pageMeta } from "@/lib/seo";
import { ApiButton } from "@/components/store/ApiForm";

export const metadata = pageMeta({ title: "Test ödeme", path: "/odeme/test-odeme", noindex: true });

/** Yalnızca geliştirme/staging: test sağlayıcısının 3D Secure benzetimi. Production'da 404. */
export default async function MockPay({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  if (appEnv() === "production") notFound();
  const { token } = await searchParams;
  const c = await getCustomer();
  const p = token && c ? await db.payment.findFirst({ where: { providerToken: token, provider: "mock", order: { customerId: c.id } }, include: { order: true } }) : null;
  if (!p) notFound();
  return (
    <div className="wrap lv-page" style={{ maxWidth: 560 }}>
      <span className="lv-badge-test">TEST ÖDEME SAĞLAYICISI — GERÇEK TAHSİLAT YOK</span>
      <h1 style={{ marginTop: 14 }}>3D Secure benzetimi.</h1>
      <p>{p.order.number} · <strong>{formatTRY(p.amountKurus)}</strong></p>
      <p className="small muted">Bu sayfa yalnızca staging ve geliştirme ortamında vardır. Sonuç, imzalı test webhook&apos;u ile sunucuya iletilir.</p>
      <div style={{ display: "flex", gap: 10, marginTop: 18, flexWrap: "wrap" }}>
        <ApiButton action="/api/payments/mock/simulate" body={{ token, result: "success" }} label="Başarılı ödeme" className="btn" />
        <ApiButton action="/api/payments/mock/simulate" body={{ token, result: "fail" }} label="Başarısız ödeme" className="btn light" />
      </div>
    </div>
  );
}
