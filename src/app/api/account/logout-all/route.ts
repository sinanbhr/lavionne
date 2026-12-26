import { route, ok } from "@/lib/http";
import { destroyCustomerSession, getCustomer, revokeAllCustomerSessions } from "@/lib/session";
import { HttpError } from "@/lib/admin-auth";

export const POST = route(async () => {
  const c = await getCustomer();
  if (!c) throw new HttpError(401, "Oturum gerekli");
  await revokeAllCustomerSessions(c.id);
  await destroyCustomerSession();
  return ok({ message: "Tüm cihazlardan çıkış yapıldı", redirect: "/" });
});
