import Link from "next/link";
import { redirect } from "next/navigation";
import { ApiForm } from "@/components/store/ApiForm";
import { getCustomer } from "@/lib/session";
import { pageMeta } from "@/lib/seo";

export const metadata = pageMeta({ title: "Hesap oluştur", path: "/hesabim/kayit", noindex: true });

export default async function RegisterPage({ searchParams }: { searchParams: Promise<{ donus?: string }> }) {
  const { donus } = await searchParams;
  if (await getCustomer()) redirect("/hesabim");
  const back = donus && donus.startsWith("/") && !donus.startsWith("//") ? donus : "/hesabim";
  return (
    <div className="wrap lv-page" style={{ maxWidth: 620 }}>
      <div className="eyebrow">LAVIONNE CIRCLE</div>
      <h1>Hesap oluştur.</h1>
      <p className="muted">Kayıttan sonra e-posta adresinize 6 haneli bir doğrulama kodu gönderilir. Doğrulanmamış hesaplarla sipariş verilemez.</p>
      <ApiForm action="/api/account/register" redirect={`/hesabim/dogrulama?donus=${encodeURIComponent(back)}`} success="Hesabınız oluşturuldu">
        <label>Ad soyad<input name="name" required minLength={2} maxLength={80} autoComplete="name" /></label>
        <label>E-posta<input name="email" type="email" required autoComplete="email" /></label>
        <label>Telefon (isteğe bağlı)<input name="phone" type="tel" autoComplete="tel" placeholder="05xx xxx xx xx" /></label>
        <label>Şifre (en az 10 karakter, harf ve rakam)<input name="password" type="password" required minLength={10} autoComplete="new-password" /></label>
        <label className="check"><input type="checkbox" name="kvkk" required /> <span><Link href="/sayfa/kvkk-aydinlatma-metni" target="_blank">KVKK aydınlatma metnini</Link> okudum.</span></label>
        <label className="check"><input type="checkbox" name="marketingEmail" /> Kampanya ve bülten e-postaları almak istiyorum (isteğe bağlı)</label>
        <label className="check"><input type="checkbox" name="marketingSms" /> Kampanya SMS&apos;leri almak istiyorum (isteğe bağlı)</label>
        <button className="btn">Hesap oluştur</button>
      </ApiForm>
      <p className="small" style={{ marginTop: 18 }}>Zaten üye misiniz? <Link href="/hesabim/giris">Giriş yapın</Link></p>
    </div>
  );
}
