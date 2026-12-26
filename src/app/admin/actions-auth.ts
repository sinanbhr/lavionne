"use server";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { decrypt, encrypt, newTotpSecret, verifyPassword, verifyTotp } from "@/lib/crypto";
import { clientIp, createStaffSession, destroyStaffSession, getStaffSession, markStaffMfaPassed } from "@/lib/session";
import { rateLimit } from "@/lib/rate-limit";
import { audit } from "@/lib/audit";
import { mfaRequired } from "@/lib/admin-auth";

const fail = (m: string, step = "") => redirect(`/admin/giris?${step ? `adim=${step}&` : ""}hata=${encodeURIComponent(m)}`);

export async function staffLogin(fd: FormData) {
  const email = String(fd.get("email") ?? "").trim().toLowerCase();
  const password = String(fd.get("password") ?? "");
  const ip = await clientIp();
  const rl = await rateLimit(`admin-login:${ip}`, 10, 900);
  if (!rl.ok) fail("Çok fazla deneme. 15 dakika sonra tekrar deneyin.");
  const s = await db.staffUser.findUnique({ where: { email } });
  if (s?.lockedUntil && s.lockedUntil > new Date()) fail("Hesap geçici olarak kilitlendi. Daha sonra tekrar deneyin.");
  const ok = s && s.active ? await verifyPassword(password, s.passwordHash) : await verifyPassword(password, "scrypt$16384$AAAA$AAAA");
  if (!s || !s.active || !ok) {
    if (s) {
      const failed = s.failedLogins + 1;
      await db.staffUser.update({ where: { id: s.id }, data: { failedLogins: failed, lockedUntil: failed >= 5 ? new Date(Date.now() + 15 * 60_000) : null } });
      await audit({ staffId: s.id, action: "staff.login_failed", entity: "StaffUser", entityId: s.id, ip });
    }
    fail("E-posta veya şifre hatalı");
  }
  await db.staffUser.update({ where: { id: s!.id }, data: { failedLogins: 0, lockedUntil: null, lastLoginAt: new Date() } });
  await createStaffSession(s!.id, false);
  await audit({ staffId: s!.id, action: "staff.login", entity: "StaffUser", entityId: s!.id, ip });
  if (s!.mfaEnabled) redirect("/admin/giris?adim=mfa");
  if (mfaRequired()) redirect("/admin/mfa-kurulum");
  redirect("/admin");
}

export async function staffMfa(fd: FormData) {
  const ctx = await getStaffSession();
  if (!ctx || !ctx.staff.mfaSecret) redirect("/admin/giris");
  const rl = await rateLimit(`admin-mfa:${ctx.staff.id}`, 6, 600);
  if (!rl.ok) fail("Çok fazla deneme", "mfa");
  if (!verifyTotp(decrypt(ctx.staff.mfaSecret), String(fd.get("code") ?? ""))) fail("Kod hatalı", "mfa");
  await markStaffMfaPassed(ctx.sessionId);
  redirect("/admin");
}

export async function startMfaSetup() {
  const ctx = await getStaffSession();
  if (!ctx) redirect("/admin/giris");
  if (ctx.staff.mfaEnabled) redirect("/admin");
  await db.staffUser.update({ where: { id: ctx.staff.id }, data: { mfaSecret: encrypt(newTotpSecret()) } });
  redirect("/admin/mfa-kurulum");
}

export async function confirmMfaSetup(fd: FormData) {
  const ctx = await getStaffSession();
  if (!ctx || !ctx.staff.mfaSecret) redirect("/admin/giris");
  if (!verifyTotp(decrypt(ctx.staff.mfaSecret), String(fd.get("code") ?? ""))) redirect("/admin/mfa-kurulum?hata=Kod%20hatal%C4%B1");
  await db.staffUser.update({ where: { id: ctx.staff.id }, data: { mfaEnabled: true } });
  await markStaffMfaPassed(ctx.sessionId);
  await audit({ staffId: ctx.staff.id, action: "staff.mfa_enabled", entity: "StaffUser", entityId: ctx.staff.id });
  redirect("/admin?ok=%C4%B0ki%20a%C5%9Famal%C4%B1%20do%C4%9Frulama%20etkin");
}

export async function staffLogout() {
  await destroyStaffSession();
  redirect("/admin/giris");
}
