import type { Metadata } from "next";
import { indexingAllowed, siteUrl } from "./env";

/** Sayfa metadata'sı: self canonical, OG, Twitter. Filtre/sıralama/sayfa>1 → canonical temel URL. */
export function pageMeta(input: { title: string; description?: string | null; path: string; image?: string | null; noindex?: boolean; type?: "website" | "article" }): Metadata {
  const url = `${siteUrl()}${input.path}`;
  const index = indexingAllowed() && !input.noindex;
  const images = input.image ? [{ url: input.image.startsWith("http") ? input.image : `${siteUrl()}${input.image}` }] : undefined;
  return {
    title: input.title,
    description: input.description ?? undefined,
    alternates: { canonical: url },
    robots: index ? { index: true, follow: true } : { index: false, follow: true },
    openGraph: { title: input.title, description: input.description ?? undefined, url, type: input.type ?? "website", locale: "tr_TR", siteName: "LAVIONNE", images },
    twitter: { card: "summary_large_image", title: input.title, description: input.description ?? undefined, images: images?.map((i) => i.url) },
  };
}

export function breadcrumbLd(items: { name: string; path: string }[]) {
  return {
    "@context": "https://schema.org", "@type": "BreadcrumbList",
    itemListElement: items.map((it, i) => ({ "@type": "ListItem", position: i + 1, name: it.name, item: `${siteUrl()}${it.path}` })),
  };
}

export function abs(path: string) {
  return path.startsWith("http") ? path : `${siteUrl()}${path}`;
}
