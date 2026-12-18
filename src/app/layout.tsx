import type { Metadata, Viewport } from "next";
import "@/styles/v9.css";
import "@/styles/app.css";
import { getSetting } from "@/lib/settings";
import { indexingAllowed, siteUrl } from "@/lib/env";

export async function generateMetadata(): Promise<Metadata> {
  const [seo, brand] = await Promise.all([getSetting("seo"), getSetting("brand")]);
  return {
    metadataBase: new URL(siteUrl()),
    title: { default: seo.defaultTitle, template: seo.titleTemplate },
    description: seo.defaultDesc,
    applicationName: brand.name,
    icons: { icon: [{ url: brand.favicon, type: "image/png" }, { url: "/favicon.ico" }], apple: brand.favicon },
    openGraph: { type: "website", locale: "tr_TR", siteName: "LAVIONNE", title: seo.defaultTitle, description: seo.defaultDesc },
    twitter: { card: "summary_large_image", title: seo.defaultTitle, description: seo.defaultDesc },
    robots: indexingAllowed() ? { index: true, follow: true } : { index: false, follow: false },
    verification: seo.gscVerification ? { google: seo.gscVerification } : undefined,
  };
}

export const dynamic = "force-dynamic";

export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#faf9f6" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="tr">
      <body>{children}</body>
    </html>
  );
}
