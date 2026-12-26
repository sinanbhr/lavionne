/** Ortam yapılandırması. Sırlar yalnızca sunucu tarafında okunur; istemciye çıkmaz. */
export type AppEnv = "development" | "test" | "staging" | "production";

export function appEnv(): AppEnv {
  const v = process.env.APP_ENV;
  if (v === "staging" || v === "production" || v === "test") return v;
  return "development";
}

export const isProduction = () => appEnv() === "production";
export const isStaging = () => appEnv() === "staging";
/** Demo seed ve demo giriş yalnızca geliştirme/test ortamında. */
export const demoAllowed = () => appEnv() === "development" || appEnv() === "test";

export function siteUrl(): string {
  return (process.env.SITE_URL ?? "http://localhost:3000").replace(/\/$/, "");
}

export function requireSecret(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Eksik ortam değişkeni: ${name}`);
  return v;
}

/** Arama motorlarına açık mı? Yalnızca production + açıkça izin verildiyse. */
export function indexingAllowed(): boolean {
  return isProduction() && process.env.ALLOW_INDEXING === "true";
}
