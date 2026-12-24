import type { Metadata } from "next";
import type { ReactNode } from "react";
import { BrandLogo } from "@/components/brand/Logo";
import { Footer } from "@/components/site/Footer";
import { Header } from "@/components/site/Header";
import { SpotlightTracker } from "@/components/site/Reveal";
import { contactLinks } from "@/lib/contact-links";
import { getDoc, getMediaMap, getNav, getProjects, getServices, isPreview } from "@/lib/content";
import { getSiteUrl } from "@/lib/seo";
import { isLightColor, themeCss } from "@/lib/theme";

export const dynamic = "force-dynamic";

async function brand() {
  const [logo, theme, general] = await Promise.all([getDoc("logo"), getDoc("theme"), getDoc("general")]);
  const media = await getMediaMap([logo.mainLogoId, logo.altLogoId, logo.darkLogoId, logo.lightLogoId, logo.faviconId]);
  const url = (id: number | null) => (id ? media.get(id)?.url : undefined);
  const chosen = url(logo.variant === "alt" ? logo.altLogoId : logo.mainLogoId) ?? url(logo.mainLogoId);
  const src = (isLightColor(theme.background) ? url(logo.lightLogoId) : url(logo.darkLogoId)) ?? chosen;
  return { src, favicon: url(logo.faviconId), logo, theme, general };
}

export async function generateMetadata(): Promise<Metadata> {
  const [seo, { favicon }, siteUrl] = await Promise.all([getDoc("seo"), brand(), getSiteUrl()]);
  return {
    metadataBase: siteUrl ? new URL(siteUrl) : undefined,
    title: { default: seo.defaultTitle, template: seo.titleTemplate.includes("%s") ? seo.titleTemplate : "%s | SONIC" },
    description: seo.defaultDescription,
    // Without an uploaded favicon the full icon set of the root layout applies.
    ...(favicon ? { icons: { icon: favicon } } : {}),
    applicationName: "SONIC",
  };
}

export default async function SiteLayout({ children }: { children: ReactNode }) {
  const [{ src, logo, theme, general }, contact, motion, headerNav, footerNav, services, projects, preview] = await Promise.all([
    brand(),
    getDoc("contact"),
    getDoc("motion"),
    getNav("header"),
    getNav("footer"),
    getServices(),
    getProjects(),
    isPreview(),
  ]);

  const logoVariant = isLightColor(theme.background) ? "light" : "full";
  const logoNode = <BrandLogo src={src} height={logo.height} showName={logo.showName} name={general.siteName} variant={logoVariant} />;
  const withBlog = (links: { label: string; href: string }[]) =>
    general.blogEnabled
      ? links.some((l) => l.href === "/insights") ? links : [...links, { label: "مقالات", href: "/insights" }]
      : links.filter((l) => !l.href.startsWith("/insights"));

  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: themeCss(theme) }} />
      <div className="overflow-x-clip" data-button={theme.buttonStyle} data-card={theme.cardStyle} data-motion={motion.reducedMotion ? "reduced" : "full"}>
        <a href="#main" className="skip-link">پرش به محتوا</a>
        <Header
          logo={logoNode}
          nav={withBlog(headerNav)}
          cta={general.headerCtaLabel && general.headerCtaHref ? { label: general.headerCtaLabel, href: general.headerCtaHref } : null}
        />
        <main id="main" className="min-h-[70vh]">{children}</main>
        <Footer
          logo={logoNode}
          text={general.footerText}
          copyright={general.copyright}
          pages={withBlog(footerNav)}
          services={services.slice(0, 6).map((s) => ({ label: s.title, href: `/services/${s.slug}` }))}
          projects={projects.slice(0, 6).map((p) => ({ label: p.title, href: `/projects/${p.slug}` }))}
          contacts={contactLinks(contact)}
        />
        <SpotlightTracker />
        {preview && (
          <div className="fixed bottom-4 start-4 z-[60] flex items-center gap-3 rounded-full border border-accent/50 bg-bg/90 px-4 py-2 text-xs shadow-2xl backdrop-blur">
            <span className="size-2 animate-pulse rounded-full bg-accent" />
            حالت پیش‌نمایش: پیش‌نویس‌ها نمایش داده می‌شوند
            <a href="/api/admin/preview?exit=1&path=/" className="font-bold text-secondary">خروج</a>
          </div>
        )}
      </div>
    </>
  );
}
