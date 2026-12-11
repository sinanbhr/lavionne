import { z } from "zod";
import { db } from "@/lib/db";
import { route, ok, parseJson } from "@/lib/http";
import { clientIp, getCustomer } from "@/lib/session";
import { HttpError } from "@/lib/admin-auth";

export const POST = route(async (req) => {
  const c = await getCustomer();
  if (!c) throw new HttpError(401, "Oturum gerekli");
  const b = await parseJson(req, z.object({ marketingEmail: z.boolean(), marketingSms: z.boolean() }));
  const ip = await clientIp();
  await db.consentRecord.createMany({ data: [
    { customerId: c.id, email: c.email, kind: "MARKETING_EMAIL", granted: b.marketingEmail, source: "account", ip },
    { customerId: c.id, email: c.email, kind: "MARKETING_SMS", granted: b.marketingSms, source: "account", ip },
  ] });
  return ok({ message: "İzin tercihleriniz kaydedildi" });
});
