import { UserError } from "../errors";
import type { CustomerStatus, TokenPurpose } from "@prisma/client";
import { db } from "../db";
import { hashPassword, numericCode, sha256, verifyPassword } from "../crypto";
import { rateLimit } from "../rate-limit";
import { audit } from "../audit";
import { queueMessage } from "./notify";
import { revokeAllCustomerSessions } from "../session";

export class AccountError extends UserError {}

const CODE_TTL_MIN = 15;
const MAX_ATTEMPTS = 5;
const RESEND_PER_HOUR = 5;

export function validatePassword(pw: string): string | null {
  if (pw.length < 10) return "Şifre en az 10 karakter olmalı";
  if (!/[A-Za-zÇĞİÖŞÜçğıöşü]/.test(pw) || !/\d/.test(pw)) return "Şifre harf ve rakam içermeli";
  return null;
}

export async function issueCode(customerId: string, purpose: TokenPurpose) {
  const rl = await rateLimit(`code:${purpose}:${customerId}`, RESEND_PER_HOUR, 3600);
  if (!rl.ok) throw new AccountError("Çok fazla kod istendi. Lütfen daha sonra tekrar deneyin.");
  const code = numericCode(6);
  await db.customerToken.updateMany({ where: { customerId, purpose, usedAt: null }, data: { usedAt: new Date() } });
  await db.customerToken.create({ data: { customerId, purpose, codeHash: sha256(`${customerId}:${code}`), expiresAt: new Date(Date.now() + CODE_TTL_MIN * 60_000) } });
  const c = await db.customer.findUniqueOrThrow({ where: { id: customerId } });
  await queueMessage({ channel: "EMAIL", templateKey: purpose === "EMAIL_VERIFY" ? "verify" : "reset", to: c.email, vars: { ad: c.name, kod: code } });
  return process.env.APP_ENV === "test" ? code : undefined;
}

export async function consumeCode(customerId: string, purpose: TokenPurpose, code: string): Promise<boolean> {
  const t = await db.customerToken.findFirst({ where: { customerId, purpose, usedAt: null }, orderBy: { createdAt: "desc" } });
  if (!t || t.expiresAt < new Date()) throw new AccountError("Kodun süresi doldu. Yeni kod isteyin.");
  if (t.attempts >= MAX_ATTEMPTS) throw new AccountError("Deneme hakkı doldu. Yeni kod isteyin.");
  const ok = t.codeHash === sha256(`${customerId}:${code.trim()}`);
  await db.customerToken.update({ where: { id: t.id }, data: ok ? { usedAt: new Date() } : { attempts: { increment: 1 } } });
  return ok;
}

export async function register(input: { name: string; email: string; phone?: string; password: string; marketingEmail: boolean; marketingSms: boolean; kvkkVersion: string; ip: string | null }) {
  const email = input.email.trim().toLowerCase();
  const pwErr = validatePassword(input.password);
  if (pwErr) throw new AccountError(pwErr);
  const exists = await db.customer.findUnique({ where: { email } });
  if (exists) throw new AccountError("Bu e-posta ile kayıtlı bir hesap var. Giriş yapın veya şifrenizi sıfırlayın.");
  const customer = await db.customer.create({
    data: {
      email, name: input.name.trim(), phone: input.phone?.trim() || null, passwordHash: await hashPassword(input.password),
      loyaltyAccount: { create: {} },
      consents: {
        create: [
          { kind: "KVKK_NOTICE", granted: true, docVersion: input.kvkkVersion, source: "account", ip: input.ip, email },
          { kind: "MARKETING_EMAIL", granted: input.marketingEmail, source: "account", ip: input.ip, email },
          { kind: "MARKETING_SMS", granted: input.marketingSms, source: "account", ip: input.ip, email },
        ],
      },
    },
  });
  const devCode = await issueCode(customer.id, "EMAIL_VERIFY");
  return { customer, devCode };
}

export async function authenticate(emailRaw: string, password: string, ip: string | null) {
  const email = emailRaw.trim().toLowerCase();
  const rl = await rateLimit(`login:${email}`, 8, 900);
  const rlIp = await rateLimit(`login-ip:${ip ?? "?"}`, 30, 900);
  if (!rl.ok || !rlIp.ok) throw new AccountError("Çok fazla deneme. Lütfen 15 dakika sonra tekrar deneyin.");
  const c = await db.customer.findUnique({ where: { email } });
  const ok = c ? await verifyPassword(password, c.passwordHash) : await verifyPassword(password, "scrypt$16384$AAAA$AAAA");
  if (!c || !ok) throw new AccountError("E-posta veya şifre hatalı");
  if (c.status === "SUSPENDED") throw new AccountError("Hesabınız askıya alınmıştır. Destek ekibimizle iletişime geçin.");
  return c;
}

export async function verifyEmail(customerId: string, code: string) {
  const ok = await consumeCode(customerId, "EMAIL_VERIFY", code);
  if (!ok) throw new AccountError("Kod hatalı");
  const c = await db.customer.update({ where: { id: customerId }, data: { emailVerifiedAt: new Date() } });
  await queueMessage({ channel: "EMAIL", templateKey: "welcome", to: c.email, vars: { ad: c.name }, dedupeKey: `welcome:${c.id}` });
  return c;
}

export async function requestPasswordReset(emailRaw: string) {
  const c = await db.customer.findUnique({ where: { email: emailRaw.trim().toLowerCase() } });
  if (!c) return; // hesap varlığı ifşa edilmez
  try { await issueCode(c.id, "PASSWORD_RESET"); } catch { /* limit: sessiz */ }
}

export async function resetPassword(emailRaw: string, code: string, newPassword: string) {
  const c = await db.customer.findUnique({ where: { email: emailRaw.trim().toLowerCase() } });
  if (!c) throw new AccountError("Kod hatalı veya süresi dolmuş");
  const pwErr = validatePassword(newPassword);
  if (pwErr) throw new AccountError(pwErr);
  if (!(await consumeCode(c.id, "PASSWORD_RESET", code))) throw new AccountError("Kod hatalı");
  await db.customer.update({ where: { id: c.id }, data: { passwordHash: await hashPassword(newPassword), emailVerifiedAt: c.emailVerifiedAt ?? new Date() } });
  await revokeAllCustomerSessions(c.id);
}

/** Üyelik durumu değişikliği: gerekçe + yetkili + tarih + audit. Veri silinmez. */
export async function changeCustomerStatus(customerId: string, to: CustomerStatus, reason: string, staffId: string) {
  if (!reason.trim()) throw new AccountError("Gerekçe zorunlu");
  const c = await db.customer.findUniqueOrThrow({ where: { id: customerId } });
  if (c.status === to) return c;
  const updated = await db.$transaction(async (tx) => {
    await tx.customerStatusChange.create({ data: { customerId, from: c.status, to, reason, staffId } });
    await audit({ staffId, action: "customer.status", entity: "Customer", entityId: customerId, before: { status: c.status }, after: { status: to }, reason }, tx);
    return tx.customer.update({ where: { id: customerId }, data: { status: to } });
  });
  if (to === "SUSPENDED") await revokeAllCustomerSessions(customerId);
  return updated;
}
