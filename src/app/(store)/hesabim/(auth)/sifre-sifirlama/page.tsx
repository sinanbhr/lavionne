import { ApiForm } from "@/components/store/ApiForm";
import { pageMeta } from "@/lib/seo";

export const metadata = pageMeta({ title: "Şifre sıfırlama", path: "/hesabim/sifre-sifirlama", noindex: true });

export default function ResetPage() {
  return (
    <div className="wrap lv-page" style={{ maxWidth: 560 }}>
      <div className="eyebrow">HESABIM</div>
      <h1>Şifre sıfırlama.</h1>
      <h2 style={{ fontSize: 20 }}>1. Kod isteyin</h2>
      <ApiForm action="/api/account/reset/request">
        <label>E-posta<input name="email" type="email" required autoComplete="email" /></label>
        <button className="btn light">Kod gönder</button>
      </ApiForm>
      <h2 style={{ fontSize: 20, marginTop: 28 }}>2. Yeni şifrenizi belirleyin</h2>
      <ApiForm action="/api/account/reset/confirm" redirect="/hesabim/giris">
        <label>E-posta<input name="email" type="email" required autoComplete="email" /></label>
        <label>6 haneli kod<input name="code" required inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="one-time-code" /></label>
        <label>Yeni şifre<input name="password" type="password" required minLength={10} autoComplete="new-password" /></label>
        <button className="btn">Şifreyi güncelle</button>
      </ApiForm>
      <p className="small muted" style={{ marginTop: 16 }}>Şifre değişikliğinden sonra tüm cihazlardaki oturumlarınız kapatılır.</p>
    </div>
  );
}
