import "server-only";
import { redirect, unstable_rethrow } from "next/navigation";
import { ZodError } from "zod";
import { requireStaff, HttpError } from "./admin-auth";
import type { Permission } from "./rbac";
import type { StaffContext } from "./session";
import { UserError } from "./errors";

/**
 * Yönetim server action sarmalayıcı: yetki kontrolü (sunucu tarafı RBAC), hata → kullanıcı mesajı,
 * sonuç → ?ok= / ?hata= ile aynı sayfaya dönüş. Server Actions Origin kontrolü ile CSRF'e karşı korunur.
 */
/** Sorguyu #bölüm işaretinden önce ekler (/a#b → /a?ok=..#b). */
export function withQuery(url: string, q: string): string {
  const [path, hash] = url.split("#", 2) as [string, string | undefined];
  return `${path}${path.includes("?") ? "&" : "?"}${q}${hash ? `#${hash}` : ""}`;
}

export function adminAction(perm: Permission, fn: (fd: FormData, ctx: StaffContext) => Promise<string | { message: string; to?: string } | void>) {
  return async (fd: FormData) => {
    const back = String(fd.get("_back") ?? "/admin");
    const safeBack = back.startsWith("/admin") ? back.split("?")[0]! : "/admin";
    let target: string;
    try {
      const ctx = await requireStaff(perm);
      const r = await fn(fd, ctx);
      const msg = typeof r === "string" ? r : r?.message ?? "Kaydedildi";
      const to = typeof r === "object" && r?.to ? r.to : safeBack;
      target = withQuery(to, `ok=${encodeURIComponent(msg)}`);
    } catch (e) {
      unstable_rethrow(e);
      const msg = e instanceof HttpError || e instanceof UserError ? e.message : e instanceof ZodError ? (e.issues[0]?.message ?? "Geçersiz veri") : "İşlem tamamlanamadı";
      if (!(e instanceof HttpError || e instanceof UserError || e instanceof ZodError)) console.error(e);
      target = withQuery(safeBack, `hata=${encodeURIComponent(msg)}`);
    }
    redirect(target);
  };
}

export const str = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
export const optStr = (fd: FormData, k: string) => { const v = str(fd, k); return v === "" ? null : v; };
export const bool = (fd: FormData, k: string) => fd.get(k) === "on" || fd.get(k) === "true";
export const int = (fd: FormData, k: string, def = 0) => { const v = str(fd, k); const n = Number(v); return v === "" || !Number.isFinite(n) ? def : Math.trunc(n); };
export function kurus(fd: FormData, k: string): number | null {
  const v = str(fd, k);
  if (!v) return null;
  const n = Number(v.replace(/\./g, "").replace(",", "."));
  if (!Number.isFinite(n) || n < 0) throw new UserError(`Geçersiz tutar: ${k}`);
  return Math.round(n * 100);
}
export const kurusToInput = (k: number | null | undefined) => (k == null ? "" : (k / 100).toFixed(2).replace(".", ","));
