import { route, ok } from "@/lib/http";
import { destroyCustomerSession } from "@/lib/session";

export const POST = route(async () => {
  await destroyCustomerSession();
  return ok({ message: "Çıkış yapıldı", redirect: "/" });
});
