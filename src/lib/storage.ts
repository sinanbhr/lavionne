import "server-only";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { db } from "./db";
import { randomToken } from "./crypto";
import { UserError } from "./errors";
import { cfg, loadSecrets } from "./secrets";

const MAX_BYTES = 8 * 1024 * 1024;
const RASTER = ["image/jpeg", "image/png", "image/webp", "image/avif"];

/**
 * Güvenli medya yükleme: boyut sınırı, içerik doğrulama (sharp ile gerçek görsel mi), EXIF temizliği,
 * WebP'ye dönüştürme ve en fazla 2000px. SVG yalnızca sanitize edilerek kabul edilir; ICO favicon için.
 * Depolama: S3 uyumlu (S3_BUCKET tanımlıysa) veya yerel disk (storage/uploads → /media/u/...).
 */
export async function saveUpload(file: File, opts: { alt?: string; kind?: "image" | "favicon" } = {}) {
  if (!file || file.size === 0) throw new UserError("Dosya seçilmedi");
  if (file.size > MAX_BYTES) throw new UserError("Dosya en fazla 8 MB olabilir");
  const buf = Buffer.from(await file.arrayBuffer());
  let out: Buffer; let mime: string; let ext: string; let width: number | undefined; let height: number | undefined;

  if (file.type === "image/svg+xml" || file.name.toLowerCase().endsWith(".svg")) {
    out = Buffer.from(sanitizeSvg(buf.toString("utf8")), "utf8"); mime = "image/svg+xml"; ext = "svg";
  } else if (opts.kind === "favicon" && (file.type.includes("icon") || file.name.toLowerCase().endsWith(".ico"))) {
    if (!(buf[0] === 0 && buf[1] === 0 && buf[2] === 1 && buf[3] === 0)) throw new UserError("Geçersiz ICO dosyası");
    out = buf; mime = "image/x-icon"; ext = "ico";
  } else {
    let meta: Awaited<ReturnType<ReturnType<typeof sharp>["metadata"]>>;
    try { meta = await sharp(buf).metadata(); } catch { throw new UserError("Dosya geçerli bir görsel değil"); }
    if (!meta.format || !["jpeg", "png", "webp", "avif", "gif"].includes(meta.format)) throw new UserError("Desteklenen biçimler: JPG, PNG, WebP, AVIF");
    if (!RASTER.includes(file.type) && file.type !== "image/gif") throw new UserError("Dosya türü desteklenmiyor");
    const keepPng = opts.kind === "favicon" || meta.format === "png" && (meta.width ?? 0) < 600; // logo/favicon şeffaflık
    const pipeline = sharp(buf).rotate().resize({ width: 2000, height: 2000, fit: "inside", withoutEnlargement: true });
    out = keepPng ? await pipeline.png({ compressionLevel: 9 }).toBuffer() : await pipeline.webp({ quality: 82 }).toBuffer();
    const m2 = await sharp(out).metadata();
    width = m2.width; height = m2.height; mime = keepPng ? "image/png" : "image/webp"; ext = keepPng ? "png" : "webp";
  }
  const key = `${new Date().toISOString().slice(0, 7)}/${randomToken(12)}.${ext}`;
  const url = await put(key, out, mime);
  return db.media.create({ data: { url, storageKey: key, mime, width, height, sizeBytes: out.length, alt: opts.alt ?? null } });
}

async function put(key: string, body: Buffer, mime: string): Promise<string> {
  await loadSecrets();
  if (cfg("S3_BUCKET")) {
    const s3 = new S3Client({
      region: cfg("S3_REGION") || "auto", endpoint: cfg("S3_ENDPOINT") || undefined,
      credentials: cfg("S3_ACCESS_KEY_ID") ? { accessKeyId: cfg("S3_ACCESS_KEY_ID")!, secretAccessKey: cfg("S3_SECRET_ACCESS_KEY") ?? "" } : undefined,
    });
    await s3.send(new PutObjectCommand({ Bucket: cfg("S3_BUCKET"), Key: key, Body: body, ContentType: mime, CacheControl: "public, max-age=31536000, immutable" }));
    return `${(cfg("MEDIA_PUBLIC_URL") || "").replace(/\/$/, "")}/${key}`;
  }
  const dir = path.join(process.cwd(), "storage", "uploads", path.dirname(key));
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(process.cwd(), "storage", "uploads", key), body);
  return `/media/u/${key}`;
}

/** Basit ve katı SVG temizleyici: script, foreignObject, olay öznitelikleri, harici/javascript bağlantıları reddedilir. */
export function sanitizeSvg(svg: string): string {
  if (!/^\s*(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*<svg[\s>]/i.test(svg)) throw new UserError("Geçersiz SVG");
  if (/<!DOCTYPE|<!ENTITY/i.test(svg)) throw new UserError("SVG içinde DOCTYPE/ENTITY kullanılamaz");
  const cleaned = svg
    .replace(/<script[\s\S]*?<\/script\s*>/gi, "")
    .replace(/<foreignObject[\s\S]*?<\/foreignObject\s*>/gi, "")
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/(href|xlink:href)\s*=\s*("|')\s*(javascript:|data:(?!image\/(png|jpeg|webp))|https?:)[^"']*\2/gi, "");
  if (/<script|javascript:|<iframe|<embed|<object/i.test(cleaned)) throw new UserError("SVG güvenli değil");
  return cleaned;
}
