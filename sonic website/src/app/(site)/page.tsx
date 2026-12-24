import type { Metadata } from "next";
import { Fragment } from "react";
import { Hero } from "@/components/site/hero/Hero";
import {
  CtaSection,
  FaqSection,
  FeaturedSection,
  IdentitySection,
  IntroSection,
  ProcessSection,
  ServicesSection,
  StatsSection,
  TestimonialsSection,
} from "@/components/site/sections";
import { Showcase } from "@/components/site/sections/Showcase";
import type { PanelData } from "@/components/site/hero/ProductPreviewPanel";
import { SectionHeading } from "@/components/site/SectionHeading";
import type { HomeSection } from "@/lib/cms/documents";
import { contactLinks } from "@/lib/contact-links";
import {
  getDoc,
  getFaqs,
  getMediaMap,
  getProcessSteps,
  getProjects,
  getServices,
  getStats,
  getTestimonials,
  isPreview,
} from "@/lib/content";
import { buildMetadata, getSiteUrl } from "@/lib/seo";

export async function generateMetadata(): Promise<Metadata> {
  return buildMetadata({ path: "/", page: "home" });
}

export default async function HomePage() {
  const [homepage, hero, motion, theme, about, contact, projects, services, steps, faqs, testimonials, stats, siteUrl, preview] = await Promise.all([
    getDoc("homepage"),
    getDoc("hero"),
    getDoc("motion"),
    getDoc("theme"),
    getDoc("about"),
    getDoc("contact"),
    getProjects(),
    getServices(),
    getProcessSteps(),
    getFaqs(),
    getTestimonials(),
    getStats(),
    getSiteUrl(),
    isPreview(),
  ]);
  const heroModelId = motion.modelVariant === "alt" ? motion.altModelId : motion.modelId;
  const media = await getMediaMap([heroModelId, motion.mobileModelId, motion.fallbackImageId, motion.mobileFallbackImageId, hero.panelOneImageId, hero.panelTwoImageId]);
  const mediaUrl = (id: number | null) => (id ? media.get(id)?.url : undefined);
  // Panels need a real product image. Without one, only the CMS preview shows a labelled placeholder.
  const heroPanels: PanelData[] = [
    { enabled: hero.panelOneEnabled, id: hero.panelOneImageId, label: hero.panelOneLabel, href: hero.panelOneHref, shape: hero.panelOneShape, position: hero.panelOnePosition },
    { enabled: hero.panelTwoEnabled, id: hero.panelTwoImageId, label: hero.panelTwoLabel, href: hero.panelTwoHref, shape: hero.panelTwoShape, position: hero.panelTwoPosition },
  ].flatMap(({ enabled, id, ...panel }) => {
    const image = id ? (media.get(id) ?? null) : null;
    return enabled && (image || preview) ? [{ ...panel, image }] : [];
  });
  const heroServices = (hero.serviceIds.length ? hero.serviceIds.flatMap((id) => services.find((s) => s.id === id) ?? []) : services).slice(0, 4);
  const links = contactLinks(contact);
  const chosen = homepage.featuredProjectIds.flatMap((id) => projects.find((p) => p.id === id) ?? []);
  const featured = chosen.length ? chosen : projects.filter((p) => p.featured);
  const showcase = (featured.length ? featured : projects).slice(0, 6).map((p) => ({
    id: p.id, title: p.title, slug: p.slug, summary: p.summary, accent: p.accent, platform: p.platform, cover: p.cover,
    gallery: p.gallery, video: p.video, videoUrl: p.videoUrl, features: p.features, steps: p.steps, demoUrl: p.demoUrl,
  }));

  const render = (section: HomeSection) => {
    switch (section.key) {
      case "hero":
        return (
          <Hero
            hero={hero}
            motion={motion}
            theme={theme}
            services={hero.serviceRowEnabled ? heroServices : []}
            panels={heroPanels}
            modelUrl={mediaUrl(heroModelId)}
            mobileModelUrl={mediaUrl(motion.mobileModelId)}
            fallbackUrl={mediaUrl(motion.fallbackImageId)}
            mobileFallbackUrl={mediaUrl(motion.mobileFallbackImageId)}
          />
        );
      case "intro":
        return <IntroSection section={section} about={about} />;
      case "featured":
        return <FeaturedSection section={section} projects={featured} />;
      case "showcase":
        return showcase.length ? (
          <section className="container-x py-20">
            <SectionHeading eyebrow={section.eyebrow} title={section.title} description={section.description} />
            <Showcase items={showcase} />
          </section>
        ) : null;
      case "services":
        return <ServicesSection section={section} services={services} />;
      case "process":
        return <ProcessSection section={section} steps={steps} />;
      case "identity":
        return <IdentitySection section={section} about={about} />;
      case "stats":
        return <StatsSection section={section} stats={stats} />;
      case "testimonials":
        return <TestimonialsSection section={section} items={testimonials} />;
      case "faq":
        return <FaqSection section={section} items={faqs} />;
      case "cta":
        return <CtaSection section={section} links={links} />;
      default:
        return null;
    }
  };

  const sections = homepage.sections.filter((s) => s.enabled);
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: "SONIC",
    description: about.intro,
    ...(siteUrl ? { url: siteUrl } : {}),
    ...(links.length ? { sameAs: links.filter((l) => l.key !== "email").map((l) => l.href) } : {}),
    ...(contact.emailEnabled && contact.email ? { email: contact.email } : {}),
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      {sections[0]?.key !== "hero" && <div className="h-28" />}
      {sections.map((section) => (
        <Fragment key={section.key}>{render(section)}</Fragment>
      ))}
    </>
  );
}
