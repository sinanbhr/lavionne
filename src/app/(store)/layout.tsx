import { Sprite } from "@/components/store/Sprite";
import { StoreProvider } from "@/components/store/StoreProvider";
import { Announce, BottomNav, Footer, Header } from "@/components/store/Chrome";
import { Drawer } from "@/components/store/Drawer";
import { ConsentAndWelcome } from "@/components/store/Consent";
import { AttributionCapture } from "@/components/store/Attribution";
import { getSetting } from "@/lib/settings";
import { siteUrl } from "@/lib/env";
import { JsonLd } from "@/components/store/JsonLd";
import { currentTheme, themeCss } from "@/lib/themes";
import { Particles } from "@/components/store/SeasonalDecor";
import { ImageGuard } from "@/components/store/ImageGuard";

export default async function StoreLayout({ children }: { children: React.ReactNode }) {
  const [brand, welcome, cookie, seo, company] = await Promise.all([getSetting("brand"), getSetting("welcome"), getSetting("cookie"), getSetting("seo"), getSetting("company")]);
  const theme = await currentTheme();
  const base = siteUrl();
  return (
    <StoreProvider>
      <a className="skip-link" href="#icerik">İçeriğe geç</a>
      <Sprite />
      <JsonLd data={[
        { "@context": "https://schema.org", "@type": "Organization", name: "LA VIONNE", url: base, logo: `${base}${brand.logoDesktop}`, slogan: brand.tagline, ...(company.email ? { email: company.email } : {}) },
        { "@context": "https://schema.org", "@type": "WebSite", name: "LA VIONNE", url: base, inLanguage: "tr-TR", potentialAction: { "@type": "SearchAction", target: `${base}/arama?q={search_term_string}`, "query-input": "required name=search_term_string" } },
      ]} />
      {theme ? <style dangerouslySetInnerHTML={{ __html: themeCss(theme) }} /> : null}
      <div id="store" data-tema={theme?.key}>
        <Announce brand={brand} text={theme?.announce} />
        <Header brand={brand} garland={theme?.garland ? theme.motif : undefined} />
        <main id="icerik">{children}</main>
        <Footer brand={brand} contact={{ legalName: company.legalName, address: company.address, phone: company.phone, email: company.email, taxOffice: company.taxOffice, taxNo: company.taxNo, mersis: company.mersis }} />
        <BottomNav />
      </div>
      {theme?.particles ? <Particles motif={theme.motif} density={theme.density} /> : null}
      <Drawer />
      <ConsentAndWelcome version={cookie.version} reconsentDays={cookie.reconsentDays} welcome={welcome} ga4Id={seo.ga4Id} gtmId={seo.gtmId} adsId={seo.adsId} />
      <AttributionCapture />
      <ImageGuard />
    </StoreProvider>
  );
}
