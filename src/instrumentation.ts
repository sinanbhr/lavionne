/** Sunucu açılışında panelde kayıtlı entegrasyon ayarlarını önbelleğe alır. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || !process.env.DATABASE_URL) return;
  try {
    const { loadSecrets } = await import("./lib/secrets");
    await loadSecrets(0);
  } catch (e) {
    console.error("Entegrasyon ayarları yüklenemedi:", (e as Error).message);
  }
}
