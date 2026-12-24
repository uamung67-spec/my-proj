import type { Metadata } from "next";
import { PageHero } from "@/components/site/PageHero";
import { ProjectsExplorer } from "@/components/site/ProjectsExplorer";
import { getProjects } from "@/lib/content";
import { buildMetadata } from "@/lib/seo";

export async function generateMetadata(): Promise<Metadata> {
  return buildMetadata({ path: "/projects", page: "projects", title: "پروژه‌ها", description: "نمونه‌کارها و محصولات دیجیتال SONIC." });
}

export default async function ProjectsPage() {
  const projects = await getProjects();
  return (
    <>
      <PageHero eyebrow="نمونه‌کارها" title="پروژه‌ها و محصولات SONIC" description="محصولاتی که طراحی و ساخته‌ایم؛ برای دیدن جزئیات هر کدام را باز کنید." />
      <div className="container-x pb-10">
        <ProjectsExplorer
          projects={projects.map((p) => ({
            id: p.id, title: p.title, slug: p.slug, summary: p.summary, platform: p.platform, accent: p.accent,
            category: p.category, cover: p.cover, status: p.status, technologies: p.technologies, publishedAt: p.publishedAt,
          }))}
        />
      </div>
    </>
  );
}
