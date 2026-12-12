import { z } from "zod";
import { db } from "@/lib/db";
import { route, ok, parseJson } from "@/lib/http";
import { getCustomer } from "@/lib/session";
import { HttpError } from "@/lib/admin-auth";

export const POST = route(async (req) => {
  const c = await getCustomer();
  if (!c) throw new HttpError(401, "Oturum gerekli");
  const { id } = await parseJson(req, z.object({ id: z.string() }));
  const r = await db.address.deleteMany({ where: { id, customerId: c.id } });
  if (!r.count) throw new HttpError(404, "Adres bulunamadı");
  return ok({ message: "Adres silindi" });
});
