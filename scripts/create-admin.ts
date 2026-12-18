/**
 * İlk yönetici hesabı (staging/production). Parola terminalden okunur, sohbet veya repoya yazılmaz.
 * Kullanım: npx tsx scripts/create-admin.ts eposta@ornek.com "Ad Soyad"
 */
import { createInterface } from "node:readline/promises";
import { PrismaClient } from "@prisma/client";
import { hashPassword } from "../src/lib/crypto";

async function main() {
  const [email, name] = process.argv.slice(2);
  if (!email || !name) throw new Error("Kullanım: create-admin.ts <eposta> <ad soyad>");
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const pw = await rl.question("Parola (en az 14 karakter): ");
  rl.close();
  if (pw.length < 14) throw new Error("Parola en az 14 karakter olmalı");
  const db = new PrismaClient();
  await db.staffUser.create({ data: { email: email.toLowerCase(), name, role: "OWNER", passwordHash: await hashPassword(pw) } });
  await db.auditLog.create({ data: { actorType: "system", action: "staff.create", entity: "StaffUser", after: { email, role: "OWNER" } } });
  console.log("Yönetici oluşturuldu. İlk girişte MFA kurulumu zorunludur.");
  await db.$disconnect();
}
main().catch((e) => { console.error(e.message); process.exit(1); });
