import { z } from "zod";
import { db } from "@/lib/db";
import { route, ok, parseJson } from "@/lib/http";
import { randomToken, sha256 } from "@/lib/crypto";
import { rateLimit } from "@/lib/rate-limit";
import { clientIp } from "@/lib/session";
import { HttpError } from "@/lib/admin-auth";
import { queueMessage } from "@/lib/services/notify";
import { siteUrl } from "@/lib/env";

const CONSENT_TEXT = "Bülten ve kampanya e-postaları almak istiyorum. Kişisel verilerle ilgili bilgilendirmeyi okudum.";

/** Çift onaylı (double opt-in) bülten kaydı. */
export const POST = route(async (req) => {
  const b = await parseJson(req, z.object({ email: z.email("Geçerli bir e-posta girin").trim().toLowerCase(), consent: z.literal(true, { error: "Bülten için izin kutusunu işaretleyin" }) }));
  const ip = await clientIp();
  const rl = await rateLimit(`nl:${ip}`, 10, 3600);
  if (!rl.ok) throw new HttpError(429, "Çok fazla istek. Lütfen daha sonra tekrar deneyin.");
  const existing = await db.newsletterSubscriber.findUnique({ where: { email: b.email } });
  if (existing?.status === "SUBSCRIBED") return ok({ message: "Bu adres bültenimize zaten kayıtlı." });
  const confirm = randomToken(24);
  await db.newsletterSubscriber.upsert({
    where: { email: b.email },
    create: { email: b.email, status: "PENDING", confirmHash: sha256(confirm), unsubToken: randomToken(24), source: "footer", consentText: CONSENT_TEXT },
    update: { status: "PENDING", confirmHash: sha256(confirm), consentText: CONSENT_TEXT },
  });
  await db.consentRecord.create({ data: { email: b.email, kind: "MARKETING_EMAIL", granted: true, source: "newsletter", ip, detail: { text: CONSENT_TEXT, stage: "requested" } } });
  await queueMessage({ channel: "EMAIL", templateKey: "newsletter_confirm", to: b.email, vars: { link: `${siteUrl()}/api/newsletter/onay?t=${confirm}` } });
  return ok({ message: "Teşekkürler! Aboneliğinizi onaylamanız için e-posta adresinize bir bağlantı gönderdik." });
});
