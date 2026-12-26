import { NextResponse, type NextRequest } from "next/server";
import { ZodError, type ZodType } from "zod";
import { HttpError } from "./admin-auth";
import { UserError } from "./errors";

/** Durum değiştiren isteklerde Origin/Host eşleşmesi (CSRF koruması; çerezler ayrıca SameSite). */
export function assertSameOrigin(req: NextRequest) {
  if (req.method === "GET" || req.method === "HEAD") return;
  const origin = req.headers.get("origin");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  if (!origin || !host) throw new HttpError(403, "Geçersiz istek kaynağı");
  try {
    if (new URL(origin).host !== host) throw new HttpError(403, "Geçersiz istek kaynağı");
  } catch (e) {
    if (e instanceof HttpError) throw e;
    throw new HttpError(403, "Geçersiz istek kaynağı");
  }
}

export async function parseJson<T>(req: NextRequest, schema: ZodType<T>): Promise<T> {
  let body: unknown;
  try { body = await req.json(); } catch { throw new HttpError(400, "Geçersiz istek gövdesi"); }
  return schema.parse(body);
}

export function ok<T>(data: T, init?: ResponseInit) {
  return NextResponse.json(data, { ...init, headers: { "Cache-Control": "no-store", ...(init?.headers ?? {}) } });
}

export function fail(e: unknown) {
  if (e instanceof HttpError) return NextResponse.json({ error: e.message }, { status: e.status });
  if (e instanceof ZodError) return NextResponse.json({ error: e.issues[0]?.message ?? "Geçersiz veri", issues: e.issues }, { status: 422 });
  if (e instanceof UserError) return NextResponse.json({ error: e.message }, { status: 400 });
  console.error(e);
  return NextResponse.json({ error: "Beklenmeyen bir hata oluştu. Lütfen tekrar deneyin." }, { status: 500 });
}

type Handler = (req: NextRequest, ctx: { params: Promise<Record<string, string>> }) => Promise<Response>;

/** Ortak sarmalayıcı: CSRF + hata biçimi. */
export function route(h: Handler): Handler {
  return async (req, ctx) => {
    try {
      assertSameOrigin(req);
      return await h(req, ctx);
    } catch (e) {
      return fail(e);
    }
  };
}
