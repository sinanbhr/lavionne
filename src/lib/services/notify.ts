import type { Prisma } from "@prisma/client";
import { db } from "../db";
import { enqueue } from "../jobs";
import type { Prisma as P } from "@prisma/client";
import { DEFAULT_TEMPLATES, emailHtml, renderTemplate, type TemplateVars } from "./templates";
import { renderEmail } from "./email-layout";
import { sendEmail, sendSms } from "../integrations/messaging";

type Tx = Prisma.TransactionClient;

async function template(key: string, channel: "EMAIL" | "SMS") {
  const row = await db.messageTemplate.findUnique({ where: { key_channel: { key, channel } } });
  if (row) return row.active ? row : null;
  const def = DEFAULT_TEMPLATES.find((t) => t.key === key && t.channel === channel);
  return def ? { subject: def.subject ?? null, body: def.body, marketing: !!def.marketing, active: true } : null;
}

/** Mesajı kuyruğa alır (dedupeKey ile tekrar gönderim engellenir). */
export async function queueMessage(
  input: { channel: "EMAIL" | "SMS"; templateKey: string; to: string; vars: TemplateVars; dedupeKey?: string },
  tx: Tx = db,
) {
  const t = await template(input.templateKey, input.channel);
  if (!t) return null;
  const vars = { magaza: "LA VIONNE", slogan: "Her detay bir sanat.", ...input.vars };
  if (input.dedupeKey) {
    const ex = await tx.outboundMessage.findUnique({ where: { dedupeKey: input.dedupeKey } });
    if (ex) return ex;
  }
  const msg = await tx.outboundMessage.create({
    data: {
      channel: input.channel, templateKey: input.templateKey, to: input.to, dedupeKey: input.dedupeKey,
      subject: t.subject ? renderTemplate(t.subject, vars) : null, body: renderTemplate(t.body, vars),
      data: vars as P.InputJsonValue,
    },
  });
  await enqueue("message.send", { id: msg.id }, { dedupeKey: `msg:${msg.id}` }, tx);
  return msg;
}

/** Worker tarafından çağrılır. */
export async function deliverMessage(id: string) {
  const m = await db.outboundMessage.findUnique({ where: { id } });
  if (!m || m.status === "SENT" || m.status === "TEST_LOGGED") return;
  const r = m.channel === "EMAIL"
    ? await sendEmail(m.to, m.subject ?? "LA VIONNE", await htmlFor(m), m.body)
    : await sendSms(m.to, m.body);
  await db.outboundMessage.update({
    where: { id },
    data: { status: r.status, provider: r.provider, providerMsgId: r.providerMsgId, error: r.error, attempts: { increment: 1 }, sentAt: r.status === "SENT" ? new Date() : null },
  });
  if (r.status === "FAILED") throw new Error(r.error ?? "Gönderim başarısız");
}

/** Kurumsal düzen; bir sorun olursa sade düzene düşer (e-posta yine gider). */
async function htmlFor(m: { templateKey: string; body: string; data: unknown }) {
  try { return await renderEmail(m.templateKey, m.body, (m.data ?? {}) as TemplateVars); } catch (e) {
    console.error("E-posta düzeni oluşturulamadı:", (e as Error).message);
    return emailHtml(escapeHtml(m.body));
  }
}

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}
