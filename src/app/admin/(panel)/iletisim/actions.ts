"use server";
import { db } from "@/lib/db";
import { adminAction, bool, optStr, str } from "@/lib/admin-action";
import { audit } from "@/lib/audit";
import { DEFAULT_TEMPLATES, TEMPLATE_VARIABLES } from "@/lib/services/templates";
import { queueMessage } from "@/lib/services/notify";
import { enqueue } from "@/lib/jobs";
import { UserError } from "@/lib/errors";

export const saveTemplate = adminAction("communication", async (fd, { staff }) => {
  const key = str(fd, "key"); const channel = str(fd, "channel");
  const def = DEFAULT_TEMPLATES.find((t) => t.key === key && t.channel === channel);
  if (!def) throw new UserError("Şablon bulunamadı");
  const body = str(fd, "body");
  if (!body) throw new UserError("İçerik boş olamaz");
  const unknown = [...body.matchAll(/\{\{\s*([a-zA-Z]+)\s*\}\}/g)].map((m) => m[1]!).filter((v) => !(TEMPLATE_VARIABLES as readonly string[]).includes(v));
  if (unknown.length) throw new UserError(`Tanımsız değişken: ${unknown.join(", ")}`);
  if (def.marketing && channel === "EMAIL" && !body.includes("{{link}}")) throw new UserError("Ticari iletide abonelikten çıkış bağlantısı ({{link}}) zorunlu");
  if (channel === "SMS" && body.length > 300) throw new UserError("SMS en fazla 300 karakter olmalı");
  const data = { name: def.name, subject: channel === "EMAIL" ? optStr(fd, "subject") : null, body, active: bool(fd, "active"), marketing: !!def.marketing };
  await db.messageTemplate.upsert({ where: { key_channel: { key, channel } }, create: { key, channel, ...data }, update: data });
  await audit({ staffId: staff.id, action: "template.update", entity: "MessageTemplate", entityId: `${key}:${channel}` });
  return "Şablon kaydedildi";
});

export const testSend = adminAction("communication", async (fd, { staff }) => {
  const key = str(fd, "key"); const channel = str(fd, "channel") as "EMAIL" | "SMS";
  const to = channel === "EMAIL" ? staff.email : str(fd, "phone");
  if (channel === "SMS" && !/^(\+?90|0)?5\d{9}$/.test(to.replace(/\s/g, ""))) throw new UserError("Test için geçerli bir cep telefonu girin");
  const m = await queueMessage({ channel, templateKey: key, to, vars: { ad: staff.name, siparisNo: "LV-TEST", tutar: "1.190 ₺", kod: "123456", link: "https://lavionne.com.tr", takipNo: "TEST123", kargoFirmasi: "Test Kargo", faturaNo: "TEST-0001", urun: "Colonne Mum Seti" } });
  if (!m) throw new UserError("Şablon pasif");
  await audit({ staffId: staff.id, action: "template.test_send", entity: "MessageTemplate", entityId: `${key}:${channel}`, after: { to } });
  return `Test mesajı kuyruğa alındı (${to}). Sonucu gönderim kaydında görebilirsiniz.`;
});

export const retryMessage = adminAction("communication", async (fd, { staff }) => {
  const id = str(fd, "id");
  const m = await db.outboundMessage.findUniqueOrThrow({ where: { id } });
  if (m.status !== "FAILED" && m.status !== "SKIPPED_NO_PROVIDER") throw new UserError("Yalnızca başarısız mesajlar yeniden denenebilir");
  await db.outboundMessage.update({ where: { id }, data: { status: "QUEUED", error: null } });
  await db.job.deleteMany({ where: { dedupeKey: `msg:${id}` } });
  await enqueue("message.send", { id }, { dedupeKey: `msg:${id}` });
  await audit({ staffId: staff.id, action: "message.retry", entity: "OutboundMessage", entityId: id });
  return "Mesaj yeniden kuyruğa alındı";
});
