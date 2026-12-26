import { z } from "zod";
import { route, ok, parseJson } from "@/lib/http";
import { authenticate } from "@/lib/services/accounts";
import { clientIp, createCustomerSession } from "@/lib/session";

export const POST = route(async (req) => {
  const b = await parseJson(req, z.object({ email: z.string().max(200), password: z.string().max(200) }));
  const c = await authenticate(b.email, b.password, await clientIp());
  await createCustomerSession(c.id);
  return ok({ message: "Giriş yapıldı", verified: !!c.emailVerifiedAt, redirect: c.emailVerifiedAt ? undefined : "/hesabim/dogrulama" });
});
