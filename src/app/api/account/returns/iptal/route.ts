import { z } from "zod";
import { route, ok, parseJson } from "@/lib/http";
import { getCustomer } from "@/lib/session";
import { HttpError } from "@/lib/admin-auth";
import { cancelReturnByCustomer } from "@/lib/services/returns";

export const POST = route(async (req) => {
  const c = await getCustomer();
  if (!c) throw new HttpError(401, "Oturum gerekli");
  const { number } = await parseJson(req, z.object({ number: z.string().max(20) }));
  await cancelReturnByCustomer(c.id, number);
  return ok({ message: "Talebiniz iptal edildi" });
});
