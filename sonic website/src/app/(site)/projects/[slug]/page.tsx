import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Icon } from "@/components/Icon";
import { Markdown } from "@/components/Markdown";
import { Gallery } from "@/components/site/Gallery";
import { PLATFORM_META, ProjectCard } from "@/components/site/ProjectCard";
import { Reveal } from "@/components/site/Reveal";
import { ConceptArt, SpeedStreaks } from "@/components/site/visuals";
import { getProjects, getServices } from "@/lib/content";
import { buildMetadata } from "@/lib/seo";
import { faDate, faDigits, safeDecode, textDir } from "@/lib/utils";

type Props = { params: Promise<{ slug: string }> };

async function findProject(params: Props["params"]) {
  const slug = safeDecode((await params).slug);
  const projects = await getProjects();
  return { project: projects.find((p) => p.slug === slug), projects };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { project } = await findProject(params);
  if (!project) return { title: "پروژه یافت نشد" };
  return buildMetadata({
    path: `/projects/${encodeURIComponent(project.slug)}`,
    title: project.title,
    description: project.summary,
    seoTitle: project.seoTitle,
    seoDescription: project.seoDescription,
    image: project.ogImage ?? project.cover,
    noindex: project.noindex,
  });
}

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Reveal>
      <section className="container-x py-10">
        <h2 className="mb-7 flex items-center gap-3 text-2xl font-black sm:text-3xl">
          <span className="h-8 w-1.5 rounded-full bg-gradient-to-b from-primary to-secondary" />
          {title}
        </h2>
        {children}
      </section>
    </Reveal>
  );
}

export default async function ProjectPage({ params }: Props) {
  const { project, projects } = await findProject(params);
  if (!project) notFound();
  const services = (await getServices()).filter((s) => project.serviceIds.includes(s.id));
  const manual = project.relatedIds.flatMap((id) => projects.find((p) => p.id === id && p.id !== project.id) ?? []);
  const related = (manual.length ? manual : projects.filter((p) => p.id !== project.id && p.category?.slug === project.category?.slug)).slice(0, 3);
  const meta = PLATFORM_META[project.platform] ?? PLATFORM_META.other;
  const video = project.video?.url ?? project.videoUrl;

  return (
    <article>
      <header data-entrance="rise" className="relative overflow-hidden pb-10 pt-32 sm:pt-40">
        <div className="pointer-events-none absolute -top-32 start-1/4 size-[520px] rounded-full opacity-20 blur-[150px]" style={{ background: project.accent || "var(--c-primary)" }} />
        <SpeedStreaks />
        <div className="container-x relative">
          <Link href="/projects" className="inline-flex items-center gap-2 text-sm text-muted hover:text-ink">
            <Icon name="arrow" size={16} className="rotate-180" />
            همه پروژه‌ها
          </Link>
          <div className="enter mt-6 flex flex-wrap items-center gap-2">
            {project.logo && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={project.logo.url} alt={project.logo.alt || `لوگوی ${project.title}`} className="me-2 size-14 rounded-2xl object-contain" />
            )}
            <span className="chip">
              <Icon name={meta.icon} size={14} />
              {meta.label}
            </span>
            {project.category && <span className="chip">{project.category.title}</span>}
            {project.publishedAt && <span className="chip">{faDate(project.publishedAt)}</span>}
            {project.status === "draft" && <span className="chip border-accent/50 text-accent">پیش‌نویس</span>}
          </div>
          <h1 className="enter mt-5 text-4xl font-black leading-[1.35] sm:text-7xl" style={{ "--i": 1 } as React.CSSProperties}>
            <bdi dir={textDir(project.title)}>{project.title}</bdi>
          </h1>
          <p className="enter mt-5 max-w-3xl text-lg leading-9 text-muted" style={{ "--i": 2 } as React.CSSProperties}>{project.summary}</p>
          <div className="enter mt-8 flex flex-wrap gap-3" style={{ "--i": 3 } as React.CSSProperties}>
            {project.demoUrl && (
              <a href={project.demoUrl} target="_blank" rel="noopener noreferrer" className="btn btn-primary">
                مشاهده دمو / محصول
                <Icon name="external" size={17} />
              </a>
            )}
            {project.links.map((l) => (
              <a key={l.url} href={l.url} target="_blank" rel="noopener noreferrer" className="btn btn-ghost">
                <Icon name="link" size={16} />
                {l.label}
              </a>
            ))}
            <Link href="/contact" className="btn btn-ghost">پروژه مشابه می‌خواهم</Link>
          </div>
        </div>
      </header>

      <div className="container-x">
        <div className="card overflow-hidden p-2">
          {video ? (
            <video src={video} poster={project.cover?.url} controls playsInline preload="metadata" className="aspect-video w-full rounded-[calc(var(--r-card)-8px)] bg-black" aria-label={`ویدئوی ${project.title}`} />
          ) : project.cover ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={project.cover.url} srcSet={project.cover.srcSet} sizes="(min-width: 1200px) 1200px, 100vw" alt={project.cover.alt || project.title} className="w-full rounded-[calc(var(--r-card)-8px)]" />
          ) : (
            <ConceptArt title={project.title} accent={project.accent} className="aspect-[21/9] min-h-56 w-full rounded-[calc(var(--r-card)-8px)]" />
          )}
        </div>
      </div>

      {project.description && (
        <Block title="درباره پروژه">
          <Markdown text={project.description} className="max-w-3xl" />
        </Block>
      )}

      {(project.problem || project.solution) && (
        <Block title="از مسئله تا راهکار">
          <div className="grid gap-5 md:grid-cols-2">
            {project.problem && (
              <div className="card border-accent/25 p-7">
                <h3 className="font-extrabold text-accent">مسئله / نیاز</h3>
                <p className="mt-3 whitespace-pre-line text-sm leading-8 text-muted">{project.problem}</p>
              </div>
            )}
            {project.solution && (
              <div className="card border-secondary/25 p-7">
                <h3 className="font-extrabold text-secondary">راهکار</h3>
                <p className="mt-3 whitespace-pre-line text-sm leading-8 text-muted">{project.solution}</p>
              </div>
            )}
          </div>
        </Block>
      )}

      {project.features.length > 0 && (
        <Block title="امکانات و قابلیت‌ها">
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {project.features.map((f) => (
              <li key={f.title} className="card spotlight p-6">
                <span className="grid size-10 place-items-center rounded-xl bg-secondary/10 text-secondary">
                  <Icon name="check" />
                </span>
                <h3 className="mt-4 font-extrabold">{f.title}</h3>
                {f.description && <p className="mt-2 text-sm leading-7 text-muted">{f.description}</p>}
              </li>
            ))}
          </ul>
        </Block>
      )}

      {project.gallery.length > 0 && (
        <Block title="تصاویر رابط کاربری">
          <Gallery images={project.gallery} title={project.title} />
        </Block>
      )}

      {project.steps.length > 0 && (
        <Block title="محصول چگونه کار می‌کند؟">
          <ol className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {project.steps.map((s, i) => (
              <li key={s.title} className="card p-6">
                <span className="text-gradient text-3xl font-black">{faDigits(String(i + 1).padStart(2, "0"))}</span>
                <h3 className="mt-3 font-extrabold">{s.title}</h3>
                {s.description && <p className="mt-2 text-sm leading-7 text-muted">{s.description}</p>}
              </li>
            ))}
          </ol>
        </Block>
      )}

      {project.technologies.length > 0 && (
        <Block title="تکنولوژی‌ها">
          <ul className="flex flex-wrap gap-3">
            {project.technologies.map((t) => (
              <li key={t} dir="ltr" className="card !rounded-full px-5 py-2.5 text-sm font-bold">{t}</li>
            ))}
          </ul>
        </Block>
      )}

      {project.results && (
        <Block title="نتیجه و دستاوردها">
          <p className="card max-w-3xl whitespace-pre-line p-7 leading-9">{project.results}</p>
        </Block>
      )}

      {services.length > 0 && (
        <Block title="خدمات مرتبط">
          <ul className="flex flex-wrap gap-3">
            {services.map((s) => (
              <li key={s.id}>
                <Link href={`/services/${s.slug}`} className="btn btn-ghost btn-sm">
                  <Icon name={s.icon} size={16} />
                  {s.title}
                </Link>
              </li>
            ))}
          </ul>
        </Block>
      )}

      {related.length > 0 && (
        <Block title="پروژه‌های مرتبط">
          <ul className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {related.map((p) => (
              <li key={p.id}>
                <ProjectCard project={p} />
              </li>
            ))}
          </ul>
        </Block>
      )}
    </article>
  );
}
