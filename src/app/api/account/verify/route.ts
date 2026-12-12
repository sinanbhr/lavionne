import { z } from "zod";
import { route, ok, parseJson } from "@/lib/http";
import { verifyEmail } from "@/lib/services/accounts";
import { getCustomer } from "@/lib/session";
import { HttpError } from "@/lib/admin-auth";

export const POST = route(async (req) => {
  const { code } = await parseJson(req, z.object({ code: z.string().regex(/^\d{6}$/, "6 haneli kodu girin") }));
  const c = await getCustomer();
  if (!c) throw new HttpError(401, "Önce giriş yapın");
  await verifyEmail(c.id, code);
  return ok({ message: "E-posta adresiniz doğrulandı" });
});
