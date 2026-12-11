import { z } from "zod";
import { db } from "@/lib/db";
import { route, ok, parseJson } from "@/lib/http";
import { clientIp, getCustomer } from "@/lib/session";

export const POST = route(async (req) => {
  const b = await parseJson(req, z.object({ v: z.string().max(40), at: z.string().max(40), functional: z.boolean(), analytics: z.boolean(), marketing: z.boolean() }));
  const c = await getCustomer();
  await db.consentRecord.create({
    data: { customerId: c?.id, kind: "COOKIE", granted: b.analytics || b.marketing || b.functional, docVersion: b.v, detail: { functional: b.functional, analytics: b.analytics, marketing: b.marketing }, source: "cookie-banner", ip: await clientIp(), userAgent: req.headers.get("user-agent")?.slice(0, 300) },
  });
  return ok({ ok: true });
});
