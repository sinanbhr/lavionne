import { db } from "@/lib/db";
import { requireCustomer } from "@/lib/session";
import { ApiButton, ApiForm } from "@/components/store/ApiForm";

export const metadata = { title: "Adreslerim" };

export default async function AddressesPage() {
  const c = await requireCustomer();
  const list = await db.address.findMany({ where: { customerId: c.id }, orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }] });
  return (
    <>
      <h1 style={{ marginTop: 0 }}>Adreslerim.</h1>
      {list.map((a) => (
        <div className="lv-card" key={a.id}>
          <strong>{a.title}</strong>{a.isDefault ? " · Varsayılan" : ""}
          <p className="small">{a.fullName} · {a.phone}<br />{a.line}, {a.district}/{a.city} {a.postalCode ?? ""}</p>
          <ApiButton action="/api/account/addresses/delete" body={{ id: a.id }} label="Sil" confirm="Adres silinsin mi?" />
        </div>
      ))}
      <section className="lv-card">
        <h2>Yeni adres</h2>
        <ApiForm action="/api/account/addresses" success="Adres kaydedildi">
          <div className="row2"><label>Adres başlığı<input name="title" required placeholder="Ev" /></label><label>Ad soyad<input name="fullName" required /></label></div>
          <div className="row3"><label>Telefon<input name="phone" type="tel" required /></label><label>İl<input name="city" required /></label><label>İlçe<input name="district" required /></label></div>
          <label>Açık adres<textarea name="line" required /></label>
          <label>Posta kodu (isteğe bağlı)<input name="postalCode" /></label>
          <label className="check"><input type="checkbox" name="isDefault" /> Varsayılan adres yap</label>
          <button className="btn">Kaydet</button>
        </ApiForm>
      </section>
    </>
  );
}
