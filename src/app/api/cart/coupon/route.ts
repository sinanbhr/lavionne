import { z } from "zod";
import { route, ok, parseJson } from "@/lib/http";
import { cartView, setCartCoupon } from "@/lib/services/cart";
import { rateLimit } from "@/lib/rate-limit";
import { clientIp } from "@/lib/session";
import { HttpError } from "@/lib/admin-auth";

export const POST = route(async (req) => {
  const { code } = await parseJson(req, z.object({ code: z.string().max(40).nullable() }));
  const rl = await rateLimit(`coupon:${await clientIp()}`, 20, 600);
  if (!rl.ok) throw new HttpError(429, "Çok fazla deneme. Lütfen daha sonra tekrar deneyin.");
  await setCartCoupon(code);
  return ok(await cartView());
});
