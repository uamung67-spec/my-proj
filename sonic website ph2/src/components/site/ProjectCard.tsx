import Link from "next/link";
import { Icon } from "@/components/Icon";
import { ConceptArt } from "@/components/site/visuals";
import type { ProjectView } from "@/lib/content";
import { textDir } from "@/lib/utils";

export const PLATFORM_META: Record<string, { label: string; icon: string }> = {
  telegram: { label: "ربات تلگرام", icon: "bot" },
  miniapp: { label: "Mini App", icon: "miniapp" },
  web: { label: "وب", icon: "web" },
  automation: { label: "اتوماسیون", icon: "automation" },
  software: { label: "نرم‌افزار", icon: "tools" },
  other: { label: "محصول دیجیتال", icon: "spark" },
};

export type CardProject = Pick<ProjectView, "title" | "slug" | "summary" | "platform" | "accent" | "category" | "cover" | "status">;

export function ProjectCard({ project, priority }: { project: CardProject; priority?: boolean }) {
  const meta = PLATFORM_META[project.platform] ?? PLATFORM_META.other;
  return (
    <Link href={`/projects/${project.slug}`} className="card spotlight group flex h-full flex-col overflow-hidden">
      <div className="relative aspect-[16/10] overflow-hidden">
        {project.cover ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={project.cover.url}
            srcSet={project.cover.srcSet}
            sizes="(min-width: 768px) 600px, 100vw"
            alt={project.cover.alt || `کاور ${project.title}`}
            loading={priority ? "eager" : "lazy"}
            decoding="async"
            className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-105"
          />
        ) : (
          <ConceptArt title={project.title} accent={project.accent} className="h-full w-full transition-transform duration-700 group-hover:scale-105" />
        )}
        <span className="absolute start-3 top-3 grid size-11 place-items-center rounded-2xl border border-white/15 bg-black/45 text-white backdrop-blur" style={{ color: project.accent || undefined }}>
          <Icon name={meta.icon} />
        </span>
      </div>
      <div className="flex flex-1 flex-col p-6">
        <div className="flex flex-wrap gap-2">
          <span className="chip">{project.category?.title ?? meta.label}</span>
          {project.status === "draft" && <span className="chip border-accent/50 text-accent">پیش‌نویس</span>}
        </div>
        <h3 className="mt-4 text-2xl font-black">
          <bdi dir={textDir(project.title)}>{project.title}</bdi>
        </h3>
        <p className="mt-2 line-clamp-3 flex-1 text-sm leading-7 text-muted">{project.summary}</p>
        <span className="mt-5 inline-flex items-center gap-2 text-sm font-bold text-secondary">
          مشاهده جزئیات
          <Icon name="arrow" size={16} className="transition-transform group-hover:-translate-x-1" />
        </span>
      </div>
    </Link>
  );
}
