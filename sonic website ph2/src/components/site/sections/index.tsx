import Link from "next/link";
import { Icon } from "@/components/Icon";
import { ProjectCard, type CardProject } from "@/components/site/ProjectCard";
import { Reveal } from "@/components/site/Reveal";
import { SectionHeading } from "@/components/site/SectionHeading";
import { CoreFallback, SpeedStreaks } from "@/components/site/visuals";
import type { AboutData, HomeSection } from "@/lib/cms/documents";
import type { ContactLink } from "@/lib/contact-links";
import type { ServiceView, StatView } from "@/lib/content";
import { cn, faDigits } from "@/lib/utils";
import { CountUp, FaqList, TestimonialSlider } from "./Interactive";
import { ProcessTimeline } from "./ProcessTimeline";

const heading = (s: HomeSection) => ({
  eyebrow: s.eyebrow,
  title: s.title,
  description: s.description,
  action: s.ctaLabel && s.ctaHref ? { label: s.ctaLabel, href: s.ctaHref } : undefined,
});

export function IntroSection({ section, about }: { section: HomeSection; about: AboutData }) {
  return (
    <section className="container-x py-20 sm:py-28">
      <div className="grid gap-12 lg:grid-cols-[1fr_1.1fr]">
        <Reveal>
          <p className="eyebrow">{section.eyebrow}</p>
          <h2 className="mt-4 text-3xl font-black sm:text-5xl">{section.title}</h2>
          <p className="mt-6 text-lg leading-10 text-ink/85 sm:text-xl sm:leading-[2.6rem]">{section.description || about.intro}</p>
          {section.ctaLabel && section.ctaHref && (
            <Link href={section.ctaHref} className="btn btn-ghost mt-8">
              {section.ctaLabel}
              <Icon name="arrow" size={18} />
            </Link>
          )}
        </Reveal>
        <ul className="grid gap-4 sm:grid-cols-2">
          {about.highlights.map((h, i) => (
            <li key={h.title}>
              <Reveal delay={i * 90} className="h-full">
                <article className={cn("card spotlight h-full p-6", i % 2 === 1 && "sm:translate-y-6")}>
                  <span className="text-gradient text-sm font-black">{faDigits(String(i + 1).padStart(2, "0"))}</span>
                  <h3 className="mt-3 text-lg font-extrabold">{h.title}</h3>
                  <p className="mt-2 text-sm leading-7 text-muted">{h.description}</p>
                </article>
              </Reveal>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

export function FeaturedSection({ section, projects }: { section: HomeSection; projects: CardProject[] }) {
  if (!projects.length) return null;
  return (
    <section className="container-x py-20">
      <SectionHeading {...heading(section)} />
      <ul className={cn("grid gap-6", projects.length > 1 && "md:grid-cols-2")}>
        {projects.map((p, i) => (
          <li key={p.slug}>
            <Reveal delay={(i % 2) * 120} className="h-full">
              <ProjectCard project={p} />
            </Reveal>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function ServicesSection({ section, services }: { section: HomeSection; services: ServiceView[] }) {
  if (!services.length) return null;
  const bento = services.length === 5;
  return (
    <section className="container-x py-20">
      <SectionHeading {...heading(section)} />
      <ul className="grid gap-5 md:grid-cols-2 lg:grid-cols-6">
        {services.map((s, i) => (
          <li key={s.id} className={cn(bento && i < 2 ? "lg:col-span-3" : "lg:col-span-2")}>
            <Reveal delay={(i % 3) * 90} className="h-full">
              <Link href={`/services/${s.slug}`} className="card spotlight group flex h-full flex-col overflow-hidden p-7">
                {s.image && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={s.image.url} srcSet={s.image.srcSet} sizes="600px" alt={s.image.alt} loading="lazy" className="-mx-7 -mt-7 mb-6 aspect-[16/7] w-[calc(100%+3.5rem)] max-w-none object-cover" />
                )}
                <span className="grid size-14 place-items-center rounded-2xl border border-primary/30 bg-gradient-to-br from-primary/25 to-secondary/10 text-secondary transition-transform duration-500 group-hover:-rotate-6 group-hover:scale-110">
                  <Icon name={s.icon} size={28} />
                </span>
                <h3 className="mt-6 text-xl font-extrabold">{s.title}</h3>
                <p className="mt-3 flex-1 text-sm leading-7 text-muted">{s.summary}</p>
                <ul className="mt-5 flex flex-wrap gap-2">
                  {s.features.slice(0, 3).map((f) => (
                    <li key={f} className="chip">{f}</li>
                  ))}
                </ul>
                <span className="mt-6 inline-flex items-center gap-2 text-sm font-bold text-secondary">
                  جزئیات خدمت
                  <Icon name="arrow" size={16} className="transition-transform group-hover:-translate-x-1" />
                </span>
              </Link>
            </Reveal>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function ProcessSection({ section, steps }: { section: HomeSection; steps: { id: number; number: string; title: string; description: string }[] }) {
  if (!steps.length) return null;
  return (
    <section className="container-x py-20">
      <div className="grid gap-10 lg:grid-cols-[0.8fr_1.2fr]">
        <div className="lg:sticky lg:top-32 lg:self-start">
          <SectionHeading {...heading(section)} />
          <Link href="/contact" className="btn btn-primary">
            شروع گفت‌وگو
            <Icon name="arrow" size={18} />
          </Link>
        </div>
        <ProcessTimeline steps={steps} />
      </div>
    </section>
  );
}

export function IdentitySection({ section, about }: { section: HomeSection; about: AboutData }) {
  const statements = [
    { title: "مأموریت", text: about.mission, icon: "rocket" },
    { title: "چشم‌انداز", text: about.vision, icon: "eye" },
    { title: "فلسفه", text: about.philosophy, icon: "spark" },
  ].filter((s) => s.text);
  return (
    <section className="relative overflow-hidden py-24">
      <p aria-hidden="true" dir="ltr" className="pointer-events-none absolute inset-x-0 top-6 select-none text-center text-[20vw] font-black leading-none tracking-[0.1em] text-transparent" style={{ WebkitTextStroke: "1px color-mix(in srgb, var(--c-text) 7%, transparent)" }}>
        SONIC
      </p>
      <div className="container-x relative">
        <SectionHeading {...heading(section)} center />
        <div className="grid items-center gap-8 lg:grid-cols-[1fr_0.9fr]">
          <div className="space-y-4">
            {statements.map((s, i) => (
              <Reveal key={s.title} delay={i * 100}>
                <div className="card spotlight flex gap-4 p-6">
                  <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-primary/15 text-secondary">
                    <Icon name={s.icon} />
                  </span>
                  <div>
                    <h3 className="font-extrabold">{s.title}</h3>
                    <p className="mt-1.5 text-sm leading-7 text-muted">{s.text}</p>
                  </div>
                </div>
              </Reveal>
            ))}
          </div>
          <Reveal className="mx-auto hidden w-full max-w-md lg:block">
            <CoreFallback />
          </Reveal>
        </div>
        {about.values.length > 0 && (
          <ul className="mt-10 flex flex-wrap justify-center gap-3">
            {about.values.map((v) => (
              <li key={v.title} className="card flex items-center gap-2 !rounded-full px-5 py-3 text-sm font-bold" title={v.description}>
                <span className="size-2 rounded-full bg-gradient-to-br from-primary to-secondary" />
                {v.title}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

export function StatsSection({ section, stats }: { section: HomeSection; stats: StatView[] }) {
  if (!stats.length) return null;
  return (
    <section className="container-x py-20">
      <SectionHeading {...heading(section)} center />
      <dl className={cn("mx-auto grid gap-5 sm:grid-cols-2", stats.length >= 4 ? "lg:grid-cols-4" : stats.length === 3 ? "lg:grid-cols-3" : "max-w-3xl")}>
        {stats.map((s, i) => (
          <Reveal key={s.id} delay={i * 80}>
            <div className="card spotlight relative overflow-hidden p-8 text-center">
              <span aria-hidden="true" className="absolute inset-x-8 top-0 h-px bg-gradient-to-r from-transparent via-secondary to-transparent" />
              <dt className="text-sm text-muted">{s.title}</dt>
              <dd className="mt-3 text-6xl font-black">
                <span className="text-gradient">
                  <CountUp value={s.value} />
                </span>
                {s.unit && <span className="ms-1 text-2xl text-secondary">{s.unit}</span>}
              </dd>
              {s.description && <dd className="mt-2 text-xs leading-6 text-muted">{s.description}</dd>}
            </div>
          </Reveal>
        ))}
      </dl>
    </section>
  );
}

export function TestimonialsSection({ section, items }: { section: HomeSection; items: Parameters<typeof TestimonialSlider>[0]["items"] }) {
  if (!items.length) return null;
  return (
    <section className="container-x py-20">
      <SectionHeading {...heading(section)} center />
      <TestimonialSlider items={items} />
    </section>
  );
}

export function FaqSection({ section, items }: { section: HomeSection; items: { id: number; question: string; answer: string }[] }) {
  if (!items.length) return null;
  return (
    <section className="container-x py-20">
      <div className="grid gap-10 lg:grid-cols-[0.8fr_1.2fr]">
        <div>
          <SectionHeading {...heading(section)} />
          <p className="text-sm leading-7 text-muted">
            پاسخ سؤالتان اینجا نیست؟{" "}
            <Link href="/contact" className="font-bold text-secondary">
              از ما بپرسید
            </Link>
          </p>
        </div>
        <FaqList items={items} />
      </div>
    </section>
  );
}

export function CtaSection({ section, links }: { section: HomeSection; links: ContactLink[] }) {
  const direct = links.filter((l) => l.key === "telegram" || l.key === "email");
  return (
    <section className="container-x py-20">
      <div className="relative overflow-hidden rounded-[36px] border border-primary/30 p-8 text-center sm:p-16" style={{ background: "radial-gradient(120% 140% at 80% 0%, color-mix(in srgb, var(--c-primary) 45%, var(--c-surface)), var(--c-surface) 55%, color-mix(in srgb, var(--c-secondary) 18%, var(--c-bg)))" }}>
        <SpeedStreaks />
        <div className="pointer-events-none absolute -end-24 -bottom-28 w-80 opacity-50">
          <CoreFallback />
        </div>
        <div className="relative mx-auto max-w-2xl">
          <p className="eyebrow">{section.eyebrow}</p>
          <h2 className="mt-5 text-3xl font-black leading-[1.5] sm:text-5xl">{section.title}</h2>
          <p className="mt-4 leading-8 text-muted">{section.description}</p>
          <div className="mt-9 flex flex-col flex-wrap justify-center gap-3 sm:flex-row">
            <Link href={section.ctaHref || "/contact"} className="btn btn-primary">
              {section.ctaLabel || "تماس با ما"}
              <Icon name="arrow" size={18} />
            </Link>
            {direct.map((l) => (
              <a key={l.key} href={l.href} target={l.key === "telegram" ? "_blank" : undefined} rel="noopener noreferrer" className="btn btn-ghost">
                <Icon name={l.icon} size={18} />
                {l.key === "telegram" ? "پیام در تلگرام" : "ارسال ایمیل"}
              </a>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
