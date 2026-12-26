"use server";
import { db } from "@/lib/db";
import { adminAction, int, kurus, optStr, str } from "@/lib/admin-action";
import { audit } from "@/lib/audit";
import { hashPassword } from "@/lib/crypto";
import { setSetting } from "@/lib/settings";
import { ROLE_LABELS } from "@/lib/rbac";
import { UserError } from "@/lib/errors";
import { cfgSet, loadSecrets } from "@/lib/secrets";
import type { StaffRole } from "@prisma/client";

const ROLES = Object.keys(ROLE_LABELS) as StaffRole[];

async function assertOwnerRemains(exceptId: string) {
  const owners = await db.staffUser.count({ where: { role: "OWNER", active: true, id: { not: exceptId } } });
  if (!owners) throw new UserError("En az bir aktif işletme sahibi (OWNER) kalmalı");
}

export const createStaff = adminAction("settings", async (fd, { staff }) => {
  const email = str(fd, "email").toLowerCase();
  const name = str(fd, "name");
  const role = str(fd, "role") as StaffRole;
  const pw = str(fd, "password");
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || !name) throw new UserError("Ad ve geçerli e-posta zorunlu");
  if (!ROLES.includes(role)) throw new UserError("Geçersiz rol");
  if (role === "OWNER" && staff.role !== "OWNER") throw new UserError("İşletme sahibi rolünü yalnızca bir işletme sahibi verebilir");
  if (pw.length < 14) throw new UserError("Geçici parola en az 14 karakter olmalı");
  if (await db.staffUser.findUnique({ where: { email } })) throw new UserError("Bu e-posta zaten kayıtlı");
  const u = await db.staffUser.create({ data: { email, name, role, passwordHash: await hashPassword(pw) } });
  await audit({ staffId: staff.id, action: "staff.create", entity: "StaffUser", entityId: u.id, after: { email, role } });
  return "Ekip üyesi oluşturuldu. İlk girişte iki adımlı doğrulama (MFA) kurulumu zorunludur.";
});

export const updateStaff = adminAction("settings", async (fd, { staff }) => {
  const id = str(fd, "id");
  const op = str(fd, "op");
  const u = await db.staffUser.findUniqueOrThrow({ where: { id } });
  if (u.role === "OWNER" && staff.role !== "OWNER") throw new UserError("İşletme sahibi hesabını yalnızca işletme sahibi değiştirebilir");
  if (op === "role") {
    const role = str(fd, "role") as StaffRole;
    if (!ROLES.includes(role)) throw new UserError("Geçersiz rol");
    if (role === "OWNER" && staff.role !== "OWNER") throw new UserError("Yetkiniz yok");
    if (u.role === "OWNER" && role !== "OWNER") await assertOwnerRemains(id);
    await db.staffUser.update({ where: { id }, data: { role } });
    await audit({ staffId: staff.id, action: "staff.role", entity: "StaffUser", entityId: id, before: { role: u.role }, after: { role } });
    return "Rol güncellendi";
  }
  if (op === "toggle") {
    if (id === staff.id) throw new UserError("Kendi hesabınızı pasifleştiremezsiniz");
    if (u.active && u.role === "OWNER") await assertOwnerRemains(id);
    await db.$transaction([
      db.staffUser.update({ where: { id }, data: { active: !u.active } }),
      db.staffSession.updateMany({ where: { staffId: id, revokedAt: null }, data: { revokedAt: new Date() } }),
    ]);
    await audit({ staffId: staff.id, action: u.active ? "staff.deactivate" : "staff.activate", entity: "StaffUser", entityId: id });
    return u.active ? "Hesap pasifleştirildi, oturumları kapatıldı" : "Hesap aktifleştirildi";
  }
  if (op === "reset-mfa") {
    await db.$transaction([
      db.staffUser.update({ where: { id }, data: { mfaEnabled: false, mfaSecret: null } }),
      db.staffSession.updateMany({ where: { staffId: id, revokedAt: null }, data: { revokedAt: new Date() } }),
    ]);
    await audit({ staffId: staff.id, action: "staff.reset_mfa", entity: "StaffUser", entityId: id });
    return "MFA sıfırlandı; kullanıcı bir sonraki girişte yeniden kurmalı";
  }
  if (op === "unlock") {
    await db.staffUser.update({ where: { id }, data: { failedLogins: 0, lockedUntil: null } });
    await audit({ staffId: staff.id, action: "staff.unlock", entity: "StaffUser", entityId: id });
    return "Hesap kilidi açıldı";
  }
  throw new UserError("Geçersiz işlem");
});

export const saveCompany = adminAction("settings", async (fd, { staff }) => {
  const data = { legalName: str(fd, "legalName"), mersis: str(fd, "mersis"), taxOffice: str(fd, "taxOffice"), taxNo: str(fd, "taxNo"), address: str(fd, "address"), phone: str(fd, "phone"), email: str(fd, "email"), kep: str(fd, "kep"), orderNotifyEmail: str(fd, "orderNotifyEmail"), showAddress: fd.get("showAddress") === "on" };
  if (data.orderNotifyEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.orderNotifyEmail)) throw new UserError("Sipariş bildirim e-postası geçersiz");
  if (data.taxNo && !/^\d{10,11}$/.test(data.taxNo)) throw new UserError("Vergi numarası 10 (VKN) veya 11 (TCKN) haneli olmalı");
  await setSetting("company", data);
  await audit({ staffId: staff.id, action: "settings.company", entity: "Setting", entityId: "company", after: data });
  return "Şirket bilgileri kaydedildi";
});

export const saveShipping = adminAction("settings", async (fd, { staff }) => {
  const flat = kurus(fd, "flat"); const free = kurus(fd, "freeOver");
  if (flat == null || free == null) throw new UserError("Kargo ücreti ve ücretsiz kargo eşiği zorunlu");
  const data = { flatKurus: flat, freeOverKurus: free, estimate: str(fd, "estimate"), carrier: str(fd, "carrier") || "manual" };
  await setSetting("shipping", data);
  const minutes = int(fd, "reservationMinutes", 15);
  if (minutes < 5 || minutes > 60) throw new UserError("Stok rezervasyon süresi 5–60 dakika olmalı");
  await setSetting("checkout", { reservationMinutes: minutes });
  await audit({ staffId: staff.id, action: "settings.shipping", entity: "Setting", entityId: "shipping", after: data });
  return "Kargo ve ödeme akışı ayarları kaydedildi";
});

export const savePaymentProvider = adminAction("settings", async (fd, { staff }) => {
  const provider = str(fd, "provider") as "mock" | "iyzico" | "paytr";
  if (!["mock", "iyzico", "paytr"].includes(provider)) throw new UserError("Geçersiz sağlayıcı");
  await loadSecrets(0);
  if (provider === "iyzico" && !cfgSet("IYZICO_API_KEY", "IYZICO_SECRET_KEY")) throw new UserError("iyzico bilgileri girilmemiş (Entegrasyon bilgileri ekranı)");
  if (provider === "paytr" && !cfgSet("PAYTR_MERCHANT_ID", "PAYTR_MERCHANT_KEY", "PAYTR_MERCHANT_SALT")) throw new UserError("PayTR bilgileri girilmemiş (Entegrasyon bilgileri ekranı)");
  await setSetting("payment", { provider });
  await audit({ staffId: staff.id, action: "settings.payment_provider", entity: "Setting", entityId: "payment", after: { provider }, reason: optStr(fd, "reason") });
  return "Ödeme sağlayıcısı güncellendi";
});
