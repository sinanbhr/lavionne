import { route, ok } from "@/lib/http";
import { issueCode } from "@/lib/services/accounts";
import { getCustomer } from "@/lib/session";
import { HttpError } from "@/lib/admin-auth";

export const POST = route(async () => {
  const c = await getCustomer();
  if (!c) throw new HttpError(401, "Önce giriş yapın");
  if (c.emailVerifiedAt) return ok({ message: "E-posta adresiniz zaten doğrulanmış" });
  const devCode = await issueCode(c.id, "EMAIL_VERIFY");
  return ok({ message: "Yeni kod gönderildi", ...(devCode ? { devCode } : {}) });
});
