/**
 * E-posta (SMTP) ve SMS (Netgsm) adaptörleri.
 * Sağlayıcı tanımlı değilse mesaj "TEST_LOGGED" / "SKIPPED_NO_PROVIDER" olarak işaretlenir — asla "gönderildi" denmez.
 */
import nodemailer from "nodemailer";

export type SendResult = { status: "SENT" | "FAILED" | "TEST_LOGGED" | "SKIPPED_NO_PROVIDER"; provider: string; providerMsgId?: string; error?: string };

export function emailConfigured() {
  return !!process.env.SMTP_HOST && !!process.env.MAIL_FROM;
}
export function smsConfigured() {
  return !!process.env.NETGSM_USERCODE && !!process.env.NETGSM_PASSWORD && !!process.env.NETGSM_HEADER;
}

export async function sendEmail(to: string, subject: string, html: string, text: string): Promise<SendResult> {
  if (!emailConfigured()) {
    if (process.env.APP_ENV !== "production") console.info(`[e-posta TEST] ${to} · ${subject}\n${text}`);
    return { status: process.env.APP_ENV === "production" ? "SKIPPED_NO_PROVIDER" : "TEST_LOGGED", provider: "none" };
  }
  try {
    const t = nodemailer.createTransport({
      host: process.env.SMTP_HOST, port: Number(process.env.SMTP_PORT ?? 587), secure: process.env.SMTP_SECURE === "true",
      auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD } : undefined,
    });
    const info = await t.sendMail({ from: process.env.MAIL_FROM, to, subject, html, text });
    return { status: "SENT", provider: "smtp", providerMsgId: info.messageId };
  } catch (e) {
    return { status: "FAILED", provider: "smtp", error: (e as Error).message };
  }
}

/** Netgsm REST v2 SMS gönderimi. */
export async function sendSms(phone: string, message: string): Promise<SendResult> {
  if (!smsConfigured()) {
    if (process.env.APP_ENV !== "production") console.info(`[SMS TEST] ${phone}: ${message}`);
    return { status: process.env.APP_ENV === "production" ? "SKIPPED_NO_PROVIDER" : "TEST_LOGGED", provider: "none" };
  }
  try {
    const auth = Buffer.from(`${process.env.NETGSM_USERCODE}:${process.env.NETGSM_PASSWORD}`).toString("base64");
    const res = await fetch("https://api.netgsm.com.tr/sms/rest/v2/send", {
      method: "POST",
      headers: { Authorization: `Basic ${auth}`, "Content-Type": "application/json" },
      body: JSON.stringify({ msgheader: process.env.NETGSM_HEADER, encoding: "TR", messages: [{ msg: message, no: phone.replace(/\D/g, "") }] }),
    });
    const r = (await res.json()) as { code?: string; jobid?: string; description?: string };
    if (r.code === "00") return { status: "SENT", provider: "netgsm", providerMsgId: r.jobid };
    return { status: "FAILED", provider: "netgsm", error: `${r.code} ${r.description ?? ""}` };
  } catch (e) {
    return { status: "FAILED", provider: "netgsm", error: (e as Error).message };
  }
}
