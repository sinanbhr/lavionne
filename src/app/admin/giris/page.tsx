import { getStaffSession } from "@/lib/session";
import { getSetting } from "@/lib/settings";
import { staffLogin, staffMfa } from "../actions-auth";
import { Flash } from "@/components/admin/ui";
import { redirect } from "next/navigation";

export default async function AdminLogin({ searchParams }: { searchParams: Promise<{ adim?: string; hata?: string }> }) {
  const sp = await searchParams;
  const brand = await getSetting("brand");
  const ctx = await getStaffSession();
  if (ctx && (!ctx.staff.mfaEnabled || ctx.mfaPassed) && sp.adim !== "mfa") redirect("/admin");
  return (
    <div className="admin-login">
      <section className="panel vpanel">
        <img src={brand.logoDesktop} alt={brand.logoAlt} style={{ width: 200, height: "auto", marginBottom: 18 }} />
        <div className="eyebrow">STUDIO / ADMIN</div>
        <h3 style={{ marginTop: 10 }}>{sp.adim === "mfa" ? "İki aşamalı doğrulama" : "Yönetim girişi"}</h3>
        <Flash err={sp.hata} />
        {sp.adim === "mfa" ? (
          <form className="vform" action={staffMfa}>
            <label>Doğrulama uygulamasındaki 6 haneli kod<input name="code" required inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="one-time-code" autoFocus /></label>
            <button className="btn">Doğrula</button>
          </form>
        ) : (
          <form className="vform" action={staffLogin}>
            <label>E-posta<input name="email" type="email" required autoComplete="username" /></label>
            <label>Şifre<input name="password" type="password" required autoComplete="current-password" /></label>
            <button className="btn">Giriş yap</button>
          </form>
        )}
        <p className="small muted">Yalnızca yetkili personel içindir. Tüm girişler kayıt altına alınır.</p>
      </section>
    </div>
  );
}
