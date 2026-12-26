import { db } from "@/lib/db";

const GIF = Buffer.from("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", "base64");

/** Bülten açılma pikseli (yalnızca ilk açılış zamanı tutulur). */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (/^[a-z0-9]{20,40}$/.test(id)) await db.newsletterDelivery.updateMany({ where: { id, openedAt: null }, data: { openedAt: new Date() } }).catch(() => null);
  return new Response(GIF, { headers: { "Content-Type": "image/gif", "Cache-Control": "no-store, max-age=0" } });
}
