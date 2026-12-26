"use server";
import { db } from "@/lib/db";
import { adminAction, bool, optStr, str } from "@/lib/admin-action";
import { audit } from "@/lib/audit";
import { UserError } from "@/lib/errors";
import type { PublishStatus } from "@prisma/client";

export const savePage = adminAction("content", async (fd, { staff }) => {
  const id = str(fd, "id");
  const before = await db.page.findUniqueOrThrow({ where: { id } });
  const title = str(fd, "title"); const body = str(fd, "body");
  if (!title || !body) throw new UserError("Başlık ve içerik zorunlu");
  const version = str(fd, "version") || before.version;
  if (before.legalDraft !== bool(fd, "legalDraft") || body !== before.body) {
    if (version === before.version && body !== before.body && before.key !== "hikayemiz") throw new UserError("Yasal metin değiştiğinde yeni bir sürüm adı girin (ör. 2027-01-v1)");
  }
  const data = { title, body, version, status: str(fd, "status") as PublishStatus, legalDraft: bool(fd, "legalDraft"), seoTitle: optStr(fd, "seoTitle"), seoDesc: optStr(fd, "seoDesc"), noindex: bool(fd, "noindex") };
  await db.page.update({ where: { id }, data });
  await audit({ staffId: staff.id, action: "page.update", entity: "Page", entityId: id, before: { version: before.version, legalDraft: before.legalDraft }, after: { version, legalDraft: data.legalDraft } });
  return "Sayfa kaydedildi";
});
