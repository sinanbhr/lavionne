import { redirect } from "next/navigation";
import { getStaffSession } from "@/lib/session";
import { decrypt } from "@/lib/crypto";
import { confirmMfaSetup, startMfaSetup } from "../actions-auth";
import { Flash } from "@/components/admin/ui";

export default async function MfaSetup({ searchParams }: { searchParams: Promise<{ hata?: string }> }) {
  const sp = await searchParams;
  const ctx = await getStaffSession();
  if (!ctx) redirect("/admin/giris");
  if (ctx.staff.mfaEnabled) redirect("/admin");
  const secret = ctx.staff.mfaSecret ? decrypt(ctx.staff.mfaSecret) : null;
  const uri = secret ? `otpauth://totp/${encodeURIComponent(`LA VIONNE:${ctx.staff.email}`)}?secret=${secret}&issuer=${encodeURIComponent("LA VIONNE")}` : null;
  return (
    <div className="admin-login">
      <section className="panel vpanel">
        <div className="eyebrow">GÜVENLİK</div>
        <h3 style={{ marginTop: 10 }}>İki aşamalı doğrulama kurulumu</h3>
        <p className="small">Yönetim paneline erişim için bir doğrulama uygulaması (Google Authenticator, 1Password, Authy vb.) gereklidir.</p>
        <Flash err={sp.hata} />
        {!secret ? (
          <form action={startMfaSetup}><button className="btn">Kurulumu başlat</button></form>
        ) : (
          <>
            <p className="small">Uygulamanıza aşağıdaki anahtarı ekleyin (veya bağlantıyı açın):</p>
            <p className="demoNote" style={{ fontFamily: "monospace", overflowWrap: "anywhere" }}>{secret}</p>
            <p className="small"><a href={uri!}>Doğrulama uygulamasında aç ↗︎</a></p>
            <form className="vform" action={confirmMfaSetup}>
              <label>Uygulamadaki 6 haneli kod<input name="code" required inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="one-time-code" /></label>
              <button className="btn">Doğrula ve etkinleştir</button>
            </form>
          </>
        )}
      </section>
    </div>
  );
}
