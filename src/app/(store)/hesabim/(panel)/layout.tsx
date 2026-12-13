import Link from "next/link";
import { redirect } from "next/navigation";
import { getCustomer } from "@/lib/session";

export const metadata = { robots: { index: false, follow: false } };

export default async function AccountLayout({ children }: { children: React.ReactNode }) {
  const c = await getCustomer();
  if (!c) redirect("/hesabim/giris");
  return (
    <div className="wrap lv-page">
      <div className="eyebrow">HESABIM / LAVIONNE CIRCLE</div>
      <div className="lv-account" style={{ marginTop: 18 }}>
        <nav aria-label="Hesap menüsü">
          <Link href="/hesabim">Genel bakış</Link>
          <Link href="/hesabim/siparisler">Siparişlerim ve faturalarım</Link>
          <Link href="/hesabim/iadeler">İade ve değişimlerim</Link>
          <Link href="/hesabim/adresler">Adreslerim</Link>
          <Link href="/hesabim/izinler">İletişim izinlerim</Link>
        </nav>
        <div>{children}</div>
      </div>
    </div>
  );
}
