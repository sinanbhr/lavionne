import "server-only";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "./db";
import { randomToken, sha256 } from "./crypto";
import { appEnv } from "./env";
import type { Customer, StaffUser } from "@prisma/client";

const CUSTOMER_COOKIE = "lv_sid";
const STAFF_COOKIE = "lv_admin";
const CUSTOMER_TTL_DAYS = 30;
const STAFF_TTL_HOURS = 12;

const secureCookies = () => appEnv() === "staging" || appEnv() === "production";

async function clientMeta() {
  const h = await headers();
  return {
    ip: (h.get("x-forwarded-for") ?? "").split(",")[0]?.trim() || h.get("x-real-ip") || null,
    userAgent: h.get("user-agent")?.slice(0, 300) ?? null,
  };
}

// ── Müşteri oturumu ──
export async function createCustomerSession(customerId: string) {
  const token = randomToken();
  const meta = await clientMeta();
  const expiresAt = new Date(Date.now() + CUSTOMER_TTL_DAYS * 864e5);
  await db.customerSession.create({ data: { tokenHash: sha256(token), customerId, expiresAt, ...meta } });
  (await cookies()).set(CUSTOMER_COOKIE, token, {
    httpOnly: true, secure: secureCookies(), sameSite: "lax", path: "/", expires: expiresAt,
  });
}

export async function getCustomer(): Promise<Customer | null> {
  const token = (await cookies()).get(CUSTOMER_COOKIE)?.value;
  if (!token) return null;
  const s = await db.customerSession.findUnique({ where: { tokenHash: sha256(token) }, include: { customer: true } });
  if (!s || s.revokedAt || s.expiresAt < new Date()) return null;
  if (s.customer.status === "SUSPENDED") return null;
  return s.customer;
}

export async function destroyCustomerSession() {
  const jar = await cookies();
  const token = jar.get(CUSTOMER_COOKIE)?.value;
  if (token) await db.customerSession.updateMany({ where: { tokenHash: sha256(token) }, data: { revokedAt: new Date() } });
  jar.delete(CUSTOMER_COOKIE);
}

export async function revokeAllCustomerSessions(customerId: string) {
  await db.customerSession.updateMany({ where: { customerId, revokedAt: null }, data: { revokedAt: new Date() } });
}

// ── Personel oturumu ──
export async function createStaffSession(staffId: string, mfaPassed: boolean) {
  const token = randomToken();
  const meta = await clientMeta();
  const expiresAt = new Date(Date.now() + STAFF_TTL_HOURS * 36e5);
  await db.staffSession.create({ data: { tokenHash: sha256(token), staffId, expiresAt, mfaPassed, ...meta } });
  (await cookies()).set(STAFF_COOKIE, token, {
    httpOnly: true, secure: secureCookies(), sameSite: "strict", path: "/", expires: expiresAt,
  });
}

export type StaffContext = { staff: StaffUser; sessionId: string; mfaPassed: boolean };

export async function getStaffSession(): Promise<StaffContext | null> {
  const token = (await cookies()).get(STAFF_COOKIE)?.value;
  if (!token) return null;
  const s = await db.staffSession.findUnique({ where: { tokenHash: sha256(token) }, include: { staff: true } });
  if (!s || s.revokedAt || s.expiresAt < new Date() || !s.staff.active) return null;
  return { staff: s.staff, sessionId: s.id, mfaPassed: s.mfaPassed };
}

export async function markStaffMfaPassed(sessionId: string) {
  await db.staffSession.update({ where: { id: sessionId }, data: { mfaPassed: true } });
}

export async function destroyStaffSession() {
  const jar = await cookies();
  const token = jar.get(STAFF_COOKIE)?.value;
  if (token) await db.staffSession.updateMany({ where: { tokenHash: sha256(token) }, data: { revokedAt: new Date() } });
  jar.delete(STAFF_COOKIE);
}

export async function clientIp() {
  return (await clientMeta()).ip;
}

/** Sayfalar için: oturum yoksa giriş sayfasına yönlendirir (layout ile paralel render edildiğinden her sayfada çağrılır). */
export async function requireCustomer(back?: string): Promise<Customer> {
  const c = await getCustomer();
  if (!c) redirect(`/hesabim/giris${back ? `?donus=${encodeURIComponent(back)}` : ""}`);
  return c;
}
