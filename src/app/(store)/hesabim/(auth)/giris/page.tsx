import Link from "next/link";
import { redirect } from "next/navigation";
import { ApiForm } from "@/components/store/ApiForm";
import { getCustomer } from "@/lib/session";
import { pageMeta } from "@/lib/seo";

export const metadata = pageMeta({ title: "Giriş yap", path: "/hesabim/giris", noindex: true });

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ donus?: string }> }) {
  const { donus } = await searchParams;
  const back = donus && donus.startsWith("/") && !donus.startsWith("//") ? donus : "/hesabim";
  if (await getCustomer()) redirect(back);
  return (
    <div className="wrap lv-page" style={{ maxWidth: 560 }}>
      <div className="eyebrow">LAVIONNE CIRCLE</div>
      <h1>Giriş yap.</h1>
      <ApiForm action="/api/account/login" redirect={back} success="Giriş yapıldı">
        <label>E-posta<input name="email" type="email" required autoComplete="email" /></label>
        <label>Şifre<input name="password" type="password" required autoComplete="current-password" /></label>
        <button className="btn">Giriş yap</button>
      </ApiForm>
      <p className="small" style={{ marginTop: 18 }}><Link href="/hesabim/sifre-sifirlama">Şifremi unuttum</Link> · <Link href={`/hesabim/kayit${donus ? `?donus=${encodeURIComponent(back)}` : ""}`}>Hesap oluştur</Link></p>
    </div>
  );
}
