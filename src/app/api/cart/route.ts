import { z } from "zod";
import { route, ok, parseJson } from "@/lib/http";
import { cartView, setCartItem } from "@/lib/services/cart";

export const GET = route(async (req) => {
  const puan = Math.max(0, Math.min(10_000_000, Math.floor(Number(req.nextUrl.searchParams.get("puan") ?? 0) || 0)));
  const v = await cartView({ loyaltyPoints: puan || undefined });
  if (req.nextUrl.searchParams.get("ozet")) return ok({ count: v.count });
  return ok(v);
});

const Body = z.object({ variantId: z.string().min(1).max(40), quantity: z.number().int().min(0).max(20), mode: z.enum(["add", "set"]), full: z.boolean().optional() });

export const POST = route(async (req) => {
  const b = await parseJson(req, Body);
  await setCartItem(b.variantId, b.quantity, b.mode);
  const v = await cartView();
  return ok(b.full ? v : { count: v.count });
});
