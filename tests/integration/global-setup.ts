import { execSync } from "node:child_process";

/** Entegrasyon testleri yalnızca adı _test ile biten veritabanında çalışır (gerçek veriye dokunmamak için). */
export default function setup() {
  const url = process.env.TEST_DATABASE_URL!;
  const name = new URL(url).pathname.slice(1);
  if (!name.endsWith("_test")) throw new Error(`TEST_DATABASE_URL veritabanı adı _test ile bitmeli (şu an: ${name})`);
  execSync("npx prisma migrate deploy", { env: { ...process.env, DATABASE_URL: url }, stdio: "inherit" });
}
