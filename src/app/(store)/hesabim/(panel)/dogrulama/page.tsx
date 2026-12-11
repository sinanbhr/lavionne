import { redirect } from "next/navigation";
import { requireCustomer } from "@/lib/session";
import { ApiButton, ApiForm } from "@/components/store/ApiForm";

export const metadata = { title: "E-posta doğrulama" };

export default async function VerifyPage({ searchParams }: { searchParams: Promise<{ donus?: string }> }) {
  const c = await requireCustomer();
  const { donus } = await searchParams;
  const back = donus && donus.startsWith("/") && !donus.startsWith("//") ? donus : "/hesabim";
  if (c.emailVerifiedAt) redirect(back);
  return (
    <div style={{ maxWidth: 520 }}>
      <h1 style={{ marginTop: 0 }}>E-postanızı doğrulayın.</h1>
      <p>{c.email}</p>
      <p className="demoNote">E-posta adresinize gönderilen 6 haneli kodu girin. Kod 15 dakika geçerlidir; en fazla 5 deneme hakkınız vardır.</p>
      <ApiForm action="/api/account/verify" redirect={back} success="E-posta adresiniz doğrulandı">
        <label>6 haneli kod<input name="code" required inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="one-time-code" /></label>
        <button className="btn">Doğrula</button>
      </ApiForm>
      <div style={{ marginTop: 12 }}><ApiButton action="/api/account/resend" label="Yeni kod iste" className="add" success="Yeni kod gönderildi" /></div>
    </div>
  );
}
