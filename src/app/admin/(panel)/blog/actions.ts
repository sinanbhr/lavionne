"use server";
import { fromTrInput } from "@/lib/tr-time";
import { db } from "@/lib/db";
import { adminAction, bool, optStr, str } from "@/lib/admin-action";
import { slugify, uniqueSlug } from "@/lib/slug";
import { audit } from "@/lib/audit";
import { addRedirect } from "@/lib/services/redirects";
import { saveUpload } from "@/lib/storage";
import { UserError } from "@/lib/errors";
import type { PublishStatus } from "@prisma/client";

export const createPost = adminAction("content", async (fd, { staff }) => {
  const title = str(fd, "title");
  if (title.length < 3) throw new UserError("Başlık zorunlu");
  const slug = await uniqueSlug(title, async (s) => !!(await db.blogPost.findUnique({ where: { slug: s } })));
  const p = await db.blogPost.create({ data: { title, slug, body: "", author: staff.name } });
  await audit({ staffId: staff.id, action: "blog.create", entity: "BlogPost", entityId: p.id });
  return { message: "Taslak oluşturuldu", to: `/admin/blog/${p.id}` };
});

export const savePost = adminAction("content", async (fd, { staff }) => {
  const id = str(fd, "id");
  const before = await db.blogPost.findUniqueOrThrow({ where: { id } });
  const title = str(fd, "title");
  const slug = slugify(str(fd, "slug") || title);
  if (!title || !slug) throw new UserError("Başlık ve URL zorunlu");
  const clash = await db.blogPost.findUnique({ where: { slug } });
  if (clash && clash.id !== id) throw new UserError("Bu URL başka bir yazıda kullanılıyor");
  const status = str(fd, "status") as PublishStatus;
  const body = str(fd, "body");
  if (status === "PUBLISHED" && body.length < 50) throw new UserError("Yayınlamak için içerik en az 50 karakter olmalı");
  const publishAt = optStr(fd, "publishAt");
  if (status === "SCHEDULED" && !publishAt) throw new UserError("Zamanlanmış yayın için tarih girin");
  const file = fd.get("cover");
  const coverAlt = optStr(fd, "coverAlt");
  const coverId = file instanceof File && file.size > 0 ? (await saveUpload(file, { alt: coverAlt ?? title })).id : undefined;
  const words = body.split(/\s+/).filter(Boolean).length;
  const data = {
    title, slug, status, body, excerpt: optStr(fd, "excerpt"), category: optStr(fd, "category"), author: optStr(fd, "author"), coverAlt,
    publishAt: publishAt ? new Date(fromTrInput(publishAt)!) : status === "PUBLISHED" ? before.publishAt ?? new Date() : null,
    readMinutes: Math.max(1, Math.round(words / 200)), seoTitle: optStr(fd, "seoTitle"), seoDesc: optStr(fd, "seoDesc"), focusKeyword: optStr(fd, "focusKeyword"),
    noindex: bool(fd, "noindex"), relatedProductIds: fd.getAll("relatedProductIds").map(String), ...(coverId ? { coverId } : {}),
  };
  await db.$transaction(async (tx) => {
    await tx.blogPost.update({ where: { id }, data });
    if (before.slug !== slug) await addRedirect(`/blog/${before.slug}`, `/blog/${slug}`, true, tx);
    await audit({ staffId: staff.id, action: "blog.update", entity: "BlogPost", entityId: id, before: { slug: before.slug, status: before.status }, after: { slug, status } }, tx);
  });
  return before.slug !== slug ? "Kaydedildi. Eski URL için 301 yönlendirme oluşturuldu." : "Yazı kaydedildi";
});
