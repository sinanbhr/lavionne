/** Hikâyemiz sayfası: görsel yerleşim ayarları ve sayfa metninin bölümlere ayrılması. */
export type StoryIcon = "damla" | "el" | "yildiz" | "yaprak" | "alev" | "kalp";
export const STORY_ICONS: Record<StoryIcon, string> = { damla: "Damla (doğal içerik)", el: "El (el işçiliği)", yildiz: "Pusula (karakter, tasarım)", yaprak: "Yaprak (doğa)", alev: "Alev (mum)", kalp: "Kalp (özen)" };

export const STORY_DEFAULTS = {
  heroImage: "/media/site/hikayemiz.webp",
  heroLead: "Doğadan ilham aldık. Ellerimizle şekillendirdik. Yaşamınıza ruh katmak için tasarladık.",
  images: ["/media/site/atolye.webp", "/media/demo/urun-2.webp", "/media/demo/urun-3.webp", "/media/demo/urun-1.webp", "/media/demo/urun-2.webp"],
  eyebrows: ["Başlangıç", "Üretim", "Felsefemiz"],
  values: [
    { icon: "damla" as StoryIcon, title: "%100 doğal soya wax", text: "Mumlarımızda yalnızca doğal soya wax kullanıyoruz; temiz ve uzun ömürlü bir yanış için." },
    { icon: "el" as StoryIcon, title: "Tamamen el işçiliği", text: "Her döküm, her doku ve her form elde şekillenir; emeğimizi ve sabrımızı taşır." },
    { icon: "yildiz" as StoryIcon, title: "Kendine özgü karakter", text: "Seri üretimin kusursuz tekrarları yerine, küçük dokusal farklılıklarla kendi kimliğini taşıyan parçalar." },
  ],
  quote: "Gerçek güzellik, birbirinin aynısı olmakta değil, kendine özgü olmaktadır.",
  ctaEyebrow: "Koleksiyon", ctaText: "El yapımı mumlar ve heykelsi objelerle yaşam alanınıza ruh katın.", ctaLabel: "Koleksiyonu keşfet", ctaHref: "/urunler",
  ctaImage: "/media/site/hikayemiz-kapanis.webp",
};
export type StorySettings = typeof STORY_DEFAULTS;

export type StorySection = { title: string | null; paras: string[] };

/** Sayfa metnini başlıklara (# / ##) göre bölümlere ayırır; paragrafı olmayan başlıklar atlanır. */
export function parseStory(body: string): StorySection[] {
  const blocks = body.replace(/\r/g, "").split(/\n{2,}/).map((b) => b.trim()).filter(Boolean)
    .flatMap((b) => { const m = /^(#{1,3} [^\n]+)\n([\s\S]+)$/.exec(b); return m ? [m[1]!, m[2]!.trim()] : [b]; });
  const out: StorySection[] = [];
  let cur: StorySection | null = null;
  for (const b of blocks) {
    const h = /^#{1,3} (.+)$/.exec(b);
    if (h && !b.includes("\n")) { cur = { title: h[1]!.trim(), paras: [] }; out.push(cur); continue; }
    if (!cur) { cur = { title: null, paras: [] }; out.push(cur); }
    cur.paras.push(b);
  }
  return out.filter((s) => s.paras.length);
}

const norm = (s: string) => s.toLocaleLowerCase("tr-TR").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
export const sameText = (a: string, b: string) => norm(a) === norm(b);

/** Başlığı düz + italik iki parçaya böler: virgülden sonrası, yoksa son iki kelime italik. */
export function titleParts(t: string): [string, string] {
  const c = t.indexOf(", ");
  if (c > 0) return [t.slice(0, c + 1) + " ", t.slice(c + 2)];
  const w = t.split(" ");
  if (w.length < 3) return [t, ""];
  return [w.slice(0, -2).join(" ") + " ", w.slice(-2).join(" ")];
}
