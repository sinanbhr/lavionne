/**
 * E-posta (SMTP) ve SMS (Netgsm) adaptörleri.
 * Sağlayıcı tanımlı değilse mesaj "TEST_LOGGED" / "SKIPPED_NO_PROVIDER" olarak işaretlenir — asla "gönderildi" denmez.
 */
import nodemailer from "nodemailer";
import { cfg, loadSecrets } from "../secrets";

export type SendResult = { status: "SENT" | "FAILED" | "TEST_LOGGED" | "SKIPPED_NO_PROVIDER"; provider: string; providerMsgId?: string; error?: string };

export function emailConfigured() {
  return !!cfg("SMTP_HOST") && !!cfg("MAIL_FROM");
}
export function smsConfigured() {
  return !!cfg("NETGSM_USERCODE") && !!cfg("NETGSM_PASSWORD") && !!cfg("NETGSM_HEADER");
}

/** SMTP bağlantısı: 465 → doğrudan TLS, diğerleri STARTTLS zorunlu; sertifika her zaman doğrulanır. "Şifresiz" yalnızca panelde açıkça seçilirse. */
export function smtpTransport() {
  const port = Number(cfg("SMTP_PORT") || 587);
  const plain = cfg("SMTP_TLS") === "none";
  const secure = !plain && (port === 465 || cfg("SMTP_SECURE") === "true");
  const servername = cfg("SMTP_TLS_SERVERNAME");
  return nodemailer.createTransport({
    host: cfg("SMTP_HOST"), port, secure, requireTLS: !secure && !plain, ignoreTLS: plain,
    auth: cfg("SMTP_USER") ? { user: cfg("SMTP_USER")!, pass: cfg("SMTP_PASSWORD") ?? "" } : undefined,
    tls: { minVersion: "TLSv1.2", ...(servername ? { servername } : {}) },
    connectionTimeout: 15_000, greetingTimeout: 15_000, socketTimeout: 30_000,
  });
}

export async function sendEmail(to: string, subject: string, html: string, text: string, opts: { headers?: Record<string, string> } = {}): Promise<SendResult> {
  await loadSecrets();
  if (!emailConfigured()) {
    if (process.env.APP_ENV !== "production") console.info(`[e-posta TEST] ${to} · ${subject}\n${text}`);
    return { status: process.env.APP_ENV === "production" ? "SKIPPED_NO_PROVIDER" : "TEST_LOGGED", provider: "none" };
  }
  try {
    const t = smtpTransport();
    const info = await t.sendMail({ from: cfg("MAIL_FROM"), to, subject, html, text, headers: opts.headers });
    return { status: "SENT", provider: "smtp", providerMsgId: info.messageId };
  } catch (e) {
    return { status: "FAILED", provider: "smtp", error: (e as Error).message };
  }
}

/** Netgsm REST v2 SMS gönderimi. */
export async function sendSms(phone: string, message: string): Promise<SendResult> {
  await loadSecrets();
  if (!smsConfigured()) {
    if (process.env.APP_ENV !== "production") console.info(`[SMS TEST] ${phone}: ${message}`);
    return { status: process.env.APP_ENV === "production" ? "SKIPPED_NO_PROVIDER" : "TEST_LOGGED", provider: "none" };
  }
  try {
    const auth = Buffer.from(`${cfg("NETGSM_USERCODE")}:${cfg("NETGSM_PASSWORD")}`).toString("base64");
    const res = await fetch("https://api.netgsm.com.tr/sms/rest/v2/send", {
      method: "POST",
      headers: { Authorization: `Basic ${auth}`, "Content-Type": "application/json" },
      body: JSON.stringify({ msgheader: cfg("NETGSM_HEADER"), encoding: "TR", messages: [{ msg: message, no: phone.replace(/\D/g, "") }] }),
    });
    const r = (await res.json()) as { code?: string; jobid?: string; description?: string };
    if (r.code === "00") return { status: "SENT", provider: "netgsm", providerMsgId: r.jobid };
    return { status: "FAILED", provider: "netgsm", error: `${r.code} ${r.description ?? ""}` };
  } catch (e) {
    return { status: "FAILED", provider: "netgsm", error: (e as Error).message };
  }
}
