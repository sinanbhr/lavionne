import { z } from "zod";
import { db } from "@/lib/db";
import { route, ok, parseJson } from "@/lib/http";
import { register } from "@/lib/services/accounts";
import { clientIp, createCustomerSession } from "@/lib/session";
import { rateLimit } from "@/lib/rate-limit";
import { HttpError } from "@/lib/admin-auth";

const Body = z.object({
  name: z.string().trim().min(2, "Ad soyad girin").max(80),
  email: z.email("Geçerli bir e-posta girin").max(200),
  phone: z.string().trim().max(20).optional().or(z.literal("")),
  password: z.string().min(10, "Şifre en az 10 karakter olmalı").max(200),
  kvkk: z.literal(true, { error: "KVKK aydınlatma metnini onaylayın" }),
  marketingEmail: z.boolean().default(false),
  marketingSms: z.boolean().default(false),
});

export const POST = route(async (req) => {
  const b = await parseJson(req, Body);
  const ip = await clientIp();
  const rl = await rateLimit(`register:${ip}`, 10, 3600);
  if (!rl.ok) throw new HttpError(429, "Çok fazla kayıt denemesi. Lütfen daha sonra tekrar deneyin.");
  const kvkk = await db.page.findUnique({ where: { key: "kvkk" } });
  const { customer, devCode } = await register({ ...b, phone: b.phone || undefined, kvkkVersion: kvkk?.version ?? "taslak", ip });
  await createCustomerSession(customer.id);
  return ok({ message: "Hesabınız oluşturuldu. E-postanıza gelen kodla doğrulayın.", ...(devCode ? { devCode } : {}) });
});
