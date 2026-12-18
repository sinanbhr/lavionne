"use server";
import { adminAction, str } from "@/lib/admin-action";
import { audit } from "@/lib/audit";
import { getSetting, setSetting } from "@/lib/settings";
import { saveUpload } from "@/lib/storage";
import { UserError } from "@/lib/errors";

const SLOTS = ["logoDesktop", "logoMobile", "logoFooter", "logoAdmin", "favicon"] as const;

export const saveBrand = adminAction("brand", async (fd, { staff }) => {
  const before = await getSetting("brand");
  const patch: Record<string, string> = {};
  for (const slot of SLOTS) {
    const f = fd.get(slot);
    if (f instanceof File && f.size > 0) patch[slot] = (await saveUpload(f, { kind: slot === "favicon" ? "favicon" : "image", alt: "LAVIONNE" })).url;
  }
  const name = str(fd, "name"); const tagline = str(fd, "tagline"); const logoAlt = str(fd, "logoAlt");
  if (!name || !tagline || !logoAlt) throw new UserError("Marka adı, slogan ve logo alt metni zorunlu");
  await setSetting("brand", { ...patch, name, tagline, taglineEn: str(fd, "taglineEn"), logoAlt });
  await audit({ staffId: staff.id, action: "brand.update", entity: "Setting", entityId: "brand", before, after: { ...patch, name, tagline } });
  return Object.keys(patch).length ? `Kaydedildi (${Object.keys(patch).length} görsel güncellendi). Değişiklik tüm sayfalarda hemen geçerli.` : "Marka bilgileri kaydedildi";
});

export const resetBrandAsset = adminAction("brand", async (fd, { staff }) => {
  const slot = str(fd, "slot") as (typeof SLOTS)[number];
  if (!SLOTS.includes(slot)) throw new UserError("Geçersiz alan");
  const defaults = { logoDesktop: "/media/brand/logo.png", logoMobile: "/media/brand/logo.png", logoFooter: "/media/brand/logo.png", logoAdmin: "/media/brand/logo-admin.png", favicon: "/media/brand/favicon.png" };
  await setSetting("brand", { [slot]: defaults[slot] });
  await audit({ staffId: staff.id, action: "brand.reset", entity: "Setting", entityId: "brand", after: { slot } });
  return "Orijinal LAVIONNE görseline dönüldü";
});
