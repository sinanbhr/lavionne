import { z } from "zod";
import { route, ok, parseJson } from "@/lib/http";
import { requestPasswordReset } from "@/lib/services/accounts";
import { rateLimit } from "@/lib/rate-limit";
import { clientIp } from "@/lib/session";
import { HttpError } from "@/lib/admin-auth";

export const POST = route(async (req) => {
  const { email } = await parseJson(req, z.object({ email: z.email("Geçerli bir e-posta girin") }));
  const rl = await rateLimit(`reset:${await clientIp()}`, 10, 3600);
  if (!rl.ok) throw new HttpError(429, "Çok fazla istek. Lütfen daha sonra tekrar deneyin.");
  await requestPasswordReset(email);
  return ok({ message: "Bu adrese kayıtlı bir hesap varsa sıfırlama kodu gönderildi." });
});
