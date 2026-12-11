import "server-only";
import { redirect } from "next/navigation";
import { getStaffSession, type StaffContext } from "./session";
import { can, type Permission } from "./rbac";
import { appEnv } from "./env";

/** Staging ve production ortamında yöneticiler için MFA zorunludur. */
export const mfaRequired = () => appEnv() === "staging" || appEnv() === "production" || process.env.REQUIRE_ADMIN_MFA === "true";

export class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

/** Sayfalar için: yetkisiz → giriş sayfası. */
export async function requireStaffPage(perm?: Permission): Promise<StaffContext> {
  const ctx = await getStaffSession();
  if (!ctx) redirect("/admin/giris");
  if (ctx.staff.mfaEnabled && !ctx.mfaPassed) redirect("/admin/giris?adim=mfa");
  if (!ctx.staff.mfaEnabled && mfaRequired()) redirect("/admin/mfa-kurulum");
  if (perm && !can(ctx.staff.role, ctx.staff.permissions, perm)) redirect("/admin?yetki=yok");
  return ctx;
}

/** API / server action için: 401 / 403 fırlatır. */
export async function requireStaff(perm?: Permission): Promise<StaffContext> {
  const ctx = await getStaffSession();
  if (!ctx) throw new HttpError(401, "Oturum gerekli");
  if (ctx.staff.mfaEnabled && !ctx.mfaPassed) throw new HttpError(401, "MFA doğrulaması gerekli");
  if (!ctx.staff.mfaEnabled && mfaRequired()) throw new HttpError(401, "MFA kurulumu gerekli");
  if (perm && !can(ctx.staff.role, ctx.staff.permissions, perm)) throw new HttpError(403, "Bu işlem için yetkiniz yok");
  return ctx;
}
