import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Icon } from "@/components/Icon";
import { Markdown } from "@/components/Markdown";
import { PageHero } from "@/components/site/PageHero";
import { ProjectCard } from "@/components/site/ProjectCard";
import { ProcessTimeline } from "@/components/site/sections/ProcessTimeline";
import { getProcessSteps, getProjects, getServices } from "@/lib/content";
import { buildMetadata } from "@/lib/seo";
import { safeDecode } from "@/lib/utils";

type Props = { params: Promise<{ slug: string }> };

async function findService(params: Props["params"]) {
  const slug = safeDecode((await params).slug);
  return (await getServices()).find((s) => s.slug === slug);
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const service = await findService(params);
  if (!service) return { title: "خدمت یافت نشد" };
  return buildMetadata({
    path: `/services/${encodeURIComponent(service.slug)}`,
    title: service.title,
    description: service.summary,
    seoTitle: service.seoTitle,
    seoDescription: service.seoDescription,
    image: service.ogImage ?? service.image,
    noindex: service.noindex,
  });
}

export default async function ServicePage({ params }: Props) {
  const service = await findService(params);
  if (!service) notFound();
  const [projects, processSteps] = await Promise.all([getProjects(), getProcessSteps()]);
  const related = projects.filter((p) => service.relatedProjectIds.includes(p.id) || p.serviceIds.includes(service.id));
  const steps = service.steps.length
    ? service.steps.map((s, i) => ({ id: i, number: String(i + 1).padStart(2, "0"), title: s.title, description: s.description }))
    : processSteps;

  return (
    <>
      <PageHero eyebrow={service.category ?? "خدمات"} title={service.title} description={service.summary}>
        <div className="flex flex-wrap gap-3">
          <Link href="/contact" className="btn btn-primary">
            شروع همکاری
            <Icon name="arrow" size={18} />
          </Link>
          <Link href="/services" className="btn btn-ghost">همه خدمات</Link>
        </div>
      </PageHero>

      <div className="container-x grid gap-10 py-8 lg:grid-cols-[1.2fr_0.8fr]">
        <div>
          {service.image && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={service.image.url} srcSet={service.image.srcSet} sizes="700px" alt={service.image.alt || service.title} className="card mb-8 w-full object-cover" />
          )}
          <Markdown text={service.description} className="text-lg" />
          {service.useCases.length > 0 && (
            <>
              <h2 className="mt-12 text-2xl font-black">موارد استفاده</h2>
              <ul className="mt-5 grid gap-3 sm:grid-cols-2">
                {service.useCases.map((u) => (
                  <li key={u} className="card flex items-center gap-3 px-5 py-4 text-sm font-semibold">
                    <Icon name={service.icon} className="text-secondary" />
                    {u}
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
        {service.features.length > 0 && (
          <aside className="card h-fit p-7 lg:sticky lg:top-28">
            <h2 className="text-lg font-black">امکانات</h2>
            <ul className="mt-5 space-y-3">
              {service.features.map((f) => (
                <li key={f} className="flex items-start gap-3 text-sm leading-7">
                  <Icon name="check" size={18} className="mt-1 shrink-0 text-secondary" />
                  {f}
                </li>
              ))}
            </ul>
          </aside>
        )}
      </div>

      {steps.length > 0 && (
        <section className="container-x py-14">
          <h2 className="mb-8 text-3xl font-black">مراحل انجام کار</h2>
          <div className="max-w-3xl">
            <ProcessTimeline steps={steps} />
          </div>
        </section>
      )}

      {related.length > 0 && (
        <section className="container-x py-10">
          <h2 className="mb-8 text-3xl font-black">نمونه پروژه‌های مرتبط</h2>
          <ul className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {related.map((p) => (
              <li key={p.id}>
                <ProjectCard project={p} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
