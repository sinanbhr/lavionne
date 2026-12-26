import { z } from "zod";
import { route, ok, parseJson } from "@/lib/http";
import { getCustomer } from "@/lib/session";
import { HttpError } from "@/lib/admin-auth";
import { rateLimit } from "@/lib/rate-limit";
import { objectReturn } from "@/lib/services/returns";

export const POST = route(async (req) => {
  const c = await getCustomer();
  if (!c) throw new HttpError(401, "Oturum gerekli");
  if (!(await rateLimit(`return-obj:${c.id}`, 5, 3600)).ok) throw new HttpError(429, "Çok fazla deneme; lütfen daha sonra tekrar deneyin");
  const { number, text } = await parseJson(req, z.object({ number: z.string().max(20), text: z.string().max(2000) }));
  await objectReturn(c.id, number, text);
  return ok({ message: "İtirazınız alındı; en kısa sürede yanıtlayacağız" });
});
