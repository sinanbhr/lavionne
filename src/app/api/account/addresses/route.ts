import { z } from "zod";
import { db } from "@/lib/db";
import { route, ok, parseJson } from "@/lib/http";
import { getCustomer } from "@/lib/session";
import { HttpError } from "@/lib/admin-auth";

const AddressSchema = z.object({
  title: z.string().trim().min(1).max(40), fullName: z.string().trim().min(2).max(80), phone: z.string().trim().min(10).max(20),
  city: z.string().trim().min(2).max(40), district: z.string().trim().min(2).max(60), line: z.string().trim().min(5).max(300),
  postalCode: z.string().trim().max(10).optional(), isDefault: z.boolean().optional(),
});

export const POST = route(async (req) => {
  const c = await getCustomer();
  if (!c) throw new HttpError(401, "Oturum gerekli");
  const b = await parseJson(req, AddressSchema);
  if (b.isDefault) await db.address.updateMany({ where: { customerId: c.id }, data: { isDefault: false } });
  await db.address.create({ data: { ...b, isDefault: !!b.isDefault, customerId: c.id } });
  return ok({ message: "Adres kaydedildi" });
});
