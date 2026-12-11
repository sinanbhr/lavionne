import { readFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse, type NextRequest } from "next/server";

const TYPES: Record<string, string> = { webp: "image/webp", png: "image/png", jpg: "image/jpeg", svg: "image/svg+xml", ico: "image/x-icon", avif: "image/avif" };

/** Yerel depolama sunucusu (yalnızca S3 yapılandırılmadığında). Yol geçişi engellenir. */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ key: string[] }> }) {
  const { key } = await params;
  const rel = key.join("/");
  if (!/^[\w-]+\/[\w-]+\.(webp|png|jpg|svg|ico|avif)$/.test(rel)) return new NextResponse("Bulunamadı", { status: 404 });
  const root = path.join(process.cwd(), "storage", "uploads");
  const file = path.join(root, rel);
  if (!file.startsWith(root)) return new NextResponse("Bulunamadı", { status: 404 });
  try {
    const body = await readFile(file);
    const ext = rel.split(".").pop()!;
    return new NextResponse(body, { headers: { "Content-Type": TYPES[ext]!, "Cache-Control": "public, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff", ...(ext === "svg" ? { "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'" } : {}) } });
  } catch {
    return new NextResponse("Bulunamadı", { status: 404 });
  }
}
