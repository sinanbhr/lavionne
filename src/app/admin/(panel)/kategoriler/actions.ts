"use server";
import { db } from "@/lib/db";
import { adminAction, bool, int, optStr, str } from "@/lib/admin-action";
import { slugify } from "@/lib/slug";
import { audit } from "@/lib/audit";
import { addRedirect } from "@/lib/services/redirects";
import { saveUpload } from "@/lib/storage";
import { UserError } from "@/lib/errors";

export const saveCategory = adminAction("catalog", async (fd, { staff }) => {
  const id = optStr(fd, "id");
  const name = str(fd, "name");
  if (name.length < 2) throw new UserError("Kategori adı zorunlu");
  const slug = slugify(str(fd, "slug") || name);
  const clash = await db.category.findUnique({ where: { slug } });
  if (clash && clash.id !== id) throw new UserError("Bu URL başka bir kategoride kullanılıyor");
  const parentId = optStr(fd, "parentId");
  if (id && parentId === id) throw new UserError("Kategori kendi alt kategorisi olamaz");
  const file = fd.get("image");
  const imageId = file instanceof File && file.size > 0 ? (await saveUpload(file, { alt: name })).id : undefined;
  const data = { name, slug, parentId, description: optStr(fd, "description"), sortOrder: int(fd, "sortOrder"), active: bool(fd, "active"), seoTitle: optStr(fd, "seoTitle"), seoDesc: optStr(fd, "seoDesc"), noindex: bool(fd, "noindex"), ...(imageId ? { imageId } : {}) };
  if (id) {
    const before = await db.category.findUniqueOrThrow({ where: { id } });
    await db.$transaction(async (tx) => {
      await tx.category.update({ where: { id }, data });
      if (before.slug !== slug) await addRedirect(`/koleksiyonlar/${before.slug}`, `/koleksiyonlar/${slug}`, true, tx);
      await audit({ staffId: staff.id, action: "category.update", entity: "Category", entityId: id, before: { name: before.name, slug: before.slug }, after: { name, slug } }, tx);
    });
    return before.slug !== slug ? "Kaydedildi. Eski URL için 301 yönlendirme oluşturuldu." : "Kategori kaydedildi";
  }
  const c = await db.category.create({ data });
  await audit({ staffId: staff.id, action: "category.create", entity: "Category", entityId: c.id, after: { name, slug } });
  return "Kategori oluşturuldu";
});

export const archiveCategory = adminAction("catalog", async (fd, { staff }) => {
  const id = str(fd, "id");
  const restore = str(fd, "op") === "restore";
  const c = await db.category.findUniqueOrThrow({ where: { id }, include: { _count: { select: { products: { where: { status: "PUBLISHED" } }, children: { where: { archivedAt: null } } } } } });
  if (!restore && (c._count.products || c._count.children)) throw new UserError(`Arşivlemeden önce ${c._count.products} yayındaki ürünü ve ${c._count.children} alt kategoriyi taşıyın`);
  await db.category.update({ where: { id }, data: { archivedAt: restore ? null : new Date(), active: restore } });
  await audit({ staffId: staff.id, action: restore ? "category.restore" : "category.archive", entity: "Category", entityId: id });
  return restore ? "Kategori geri alındı" : "Kategori arşivlendi (eski URL 410 yerine ürün listesine yönlenmesi için SEO modülünden yönlendirme ekleyebilirsiniz)";
});

/** Arşivdeki, ürünü ve alt kategorisi olmayan kategoriyi kalıcı siler. */
export const deleteCategory = adminAction("catalog", async (fd, { staff }) => {
  const id = str(fd, "id");
  const c = await db.category.findUniqueOrThrow({ where: { id }, include: { _count: { select: { products: true, children: true } } } });
  if (!c.archivedAt) throw new UserError("Yalnızca arşivdeki kategoriler silinebilir. Önce arşivleyin.");
  if (c._count.products || c._count.children) throw new UserError(`Bu kategoriye bağlı ${c._count.products} ürün ve ${c._count.children} alt kategori var; önce onları başka kategoriye taşıyın`);
  await db.category.delete({ where: { id } });
  await audit({ staffId: staff.id, action: "category.delete", entity: "Category", entityId: id, before: { name: c.name, slug: c.slug } });
  return { message: `"${c.name}" kategorisi kalıcı olarak silindi`, to: "/admin/kategoriler" };
});
