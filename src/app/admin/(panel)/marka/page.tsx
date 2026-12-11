import { requireStaffPage } from "@/lib/admin-auth";
import { getSetting } from "@/lib/settings";
import { AdminHeader } from "@/components/admin/Header";
import { Panel, type SP } from "@/components/admin/ui";
import { resetBrandAsset, saveBrand } from "./actions";

const SLOTS = [["logoDesktop", "Masaüstü logo"], ["logoMobile", "Mobil logo"], ["logoFooter", "Footer logo"], ["logoAdmin", "Yönetim paneli logosu"], ["favicon", "Favicon (kare, en az 48×48)"]] as const;

export default async function Brand({ searchParams }: { searchParams: SP }) {
  await requireStaffPage("brand");
  const sp = await searchParams;
  const b = await getSetting("brand");
  return (
    <>
      <AdminHeader title="Logo ve marka kimliği" sp={sp} desc="PNG, WebP veya güvenli hâle getirilmiş SVG yükleyebilirsiniz. SVG dosyalarındaki betikler ve dış bağlantılar otomatik temizlenir." />
      <Panel title="Marka">
        <form className="vform" action={saveBrand}>
          <input type="hidden" name="_back" value="/admin/marka" />
          <div className="row2"><label>Marka adı<input name="name" defaultValue={b.name} required /></label><label>Logo alt metni<input name="logoAlt" defaultValue={b.logoAlt} required /></label></div>
          <div className="row2"><label>Slogan<input name="tagline" defaultValue={b.tagline} required /></label><label>Slogan (EN)<input name="taglineEn" defaultValue={b.taglineEn} /></label></div>
          <div className="picklist">
            {SLOTS.map(([k, label]) => (
              <div className="pick" key={k}>
                <label style={{ flex: 1 }}>
                  <span style={{ background: k === "logoAdmin" ? "#22221f" : "#f4f1ea", padding: 8, borderRadius: 8, display: "inline-flex" }}><img src={b[k]} alt="" style={{ maxHeight: 40, width: "auto", objectFit: "contain" }} /></span>
                  <span>{label}<small>{b[k]}</small></span>
                </label>
                <input type="file" name={k} accept={k === "favicon" ? "image/png,image/x-icon,image/vnd.microsoft.icon,image/svg+xml" : "image/png,image/webp,image/svg+xml"} aria-label={label} />
              </div>
            ))}
          </div>
          <button className="btn">Kaydet</button>
        </form>
        <div className="btnrow" style={{ marginTop: 12 }}>
          {SLOTS.map(([k, label]) => <form key={k} action={resetBrandAsset}><input type="hidden" name="_back" value="/admin/marka" /><input type="hidden" name="slot" value={k} /><button className="mini">{label}: orijinale dön</button></form>)}
        </div>
      </Panel>
    </>
  );
}
