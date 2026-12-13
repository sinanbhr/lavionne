import { z } from "zod";
import { route, ok } from "@/lib/http";
import { getCustomer } from "@/lib/session";
import { HttpError } from "@/lib/admin-auth";
import { rateLimit } from "@/lib/rate-limit";
import { saveUpload } from "@/lib/storage";
import { UserError } from "@/lib/errors";
import { RETURN_REASONS, USAGE_LABEL, createReturnRequest } from "@/lib/services/returns";

const schema = z.object({
  number: z.string().max(20),
  type: z.enum(["RETURN", "EXCHANGE"]),
  reason: z.enum(Object.keys(RETURN_REASONS) as [string, ...string[]], { message: "Lütfen bir sebep seçin" }),
  usage: z.enum(Object.keys(USAGE_LABEL) as [string, ...string[]], { message: "Ürünün kullanım durumunu seçin" }),
  note: z.string().max(1000).optional(),
  lines: z.array(z.object({ orderItemId: z.string().max(40), qty: z.number().int().min(0).max(99), exchangeVariantId: z.string().max(40).nullable().optional() })).max(50),
});
const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];

/** Müşteri iade/değişim talebi (çok parçalı form: data=JSON, photos=dosyalar). */
export const POST = route(async (req) => {
  const c = await getCustomer();
  if (!c) throw new HttpError(401, "Oturum gerekli");
  if (!(await rateLimit(`return:${c.id}`, 10, 3600)).ok) throw new HttpError(429, "Çok fazla deneme; lütfen daha sonra tekrar deneyin");
  const fd = await req.formData();
  let raw: unknown;
  try { raw = JSON.parse(String(fd.get("data") ?? "{}")); } catch { throw new HttpError(400, "Geçersiz istek"); }
  const input = schema.parse(raw);
  const files = fd.getAll("photos").filter((f): f is File => f instanceof File && f.size > 0);
  if (files.length > 6) throw new UserError("En fazla 6 fotoğraf ekleyebilirsiniz");
  const photos: string[] = [];
  for (const f of files) {
    if (!PHOTO_TYPES.includes(f.type)) throw new UserError("Fotoğraflar JPG, PNG veya WebP olmalı");
    photos.push((await saveUpload(f, { alt: `İade fotoğrafı ${input.number}` })).url);
  }
  const r = await createReturnRequest(c.id, input.number, { ...input, reason: input.reason as never, usage: input.usage as never, photos });
  return ok({ message: `Talebiniz alındı (${r.number}). Size e-posta ile bilgi vereceğiz.`, redirect: `/hesabim/iadeler/${r.number}` });
});
