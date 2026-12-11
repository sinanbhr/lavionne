import { z } from "zod";
import { route, ok, parseJson } from "@/lib/http";
import { resetPassword } from "@/lib/services/accounts";

export const POST = route(async (req) => {
  const b = await parseJson(req, z.object({ email: z.email(), code: z.string().regex(/^\d{6}$/, "6 haneli kodu girin"), password: z.string().min(10).max(200) }));
  await resetPassword(b.email, b.code, b.password);
  return ok({ message: "Şifreniz güncellendi. Yeni şifrenizle giriş yapın." });
});
