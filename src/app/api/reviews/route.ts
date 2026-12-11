import { z } from "zod";
import { db } from "@/lib/db";
import { route, ok, parseJson } from "@/lib/http";
import { getCustomer } from "@/lib/session";
import { HttpError } from "@/lib/admin-auth";

/** Doğrulanmış yorum: yalnızca teslim edilmiş siparişteki kendi kalemi için, kalem başına bir kez. */
export const POST = route(async (req) => {
  const c = await getCustomer();
  if (!c) throw new HttpError(401, "Oturum gerekli");
  const b = await parseJson(req, z.object({ orderItemId: z.string(), rating: z.coerce.number().int().min(1).max(5), title: z.string().trim().max(80).optional(), body: z.string().trim().min(10, "Yorum en az 10 karakter olmalı").max(2000) }));
  const item = await db.orderItem.findFirst({ where: { id: b.orderItemId, order: { customerId: c.id, status: { in: ["DELIVERED", "PARTIALLY_REFUNDED"] } } }, include: { review: true } });
  if (!item) throw new HttpError(403, "Yalnızca teslim edilmiş siparişlerinizdeki ürünleri değerlendirebilirsiniz");
  if (item.review) throw new HttpError(409, "Bu ürünü bu sipariş için zaten değerlendirdiniz");
  await db.review.create({ data: { productId: item.productId, customerId: c.id, orderItemId: item.id, rating: b.rating, title: b.title || null, body: b.body } });
  return ok({ message: "Değerlendirmeniz alındı; onay sonrası yayınlanacak." });
});
