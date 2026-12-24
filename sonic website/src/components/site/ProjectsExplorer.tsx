"use client";

import { useState } from "react";
import { Icon } from "@/components/Icon";
import { ProjectCard, type CardProject } from "@/components/site/ProjectCard";
import { cn, faNumber } from "@/lib/utils";

export type ExplorerProject = CardProject & { id: number; technologies: string[]; publishedAt: Date | null };

export function ProjectsExplorer({ projects }: { projects: ExplorerProject[] }) {
  const [category, setCategory] = useState("all");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState("order");

  const categories = [...new Map(projects.flatMap((p) => (p.category ? [[p.category.slug, p.category.title]] : []))).entries()];
  const q = query.trim().toLowerCase();
  const visible = projects.filter(
    (p) =>
      (category === "all" || p.category?.slug === category) &&
      (!q || `${p.title} ${p.summary} ${p.technologies.join(" ")}`.toLowerCase().includes(q)),
  );
  if (sort === "newest") visible.sort((a, b) => new Date(b.publishedAt ?? 0).getTime() - new Date(a.publishedAt ?? 0).getTime());
  if (sort === "title") visible.sort((a, b) => a.title.localeCompare(b.title, "fa"));

  return (
    <div>
      <div className="card flex flex-col gap-4 p-4 lg:flex-row lg:items-center lg:justify-between">
        <div role="group" aria-label="فیلتر دسته‌بندی" className="flex gap-2 overflow-x-auto">
          {[["all", "همه"], ...categories].map(([slug, title]) => (
            <button
              key={slug}
              type="button"
              aria-pressed={category === slug}
              onClick={() => setCategory(slug)}
              className={cn(
                "shrink-0 rounded-full border px-4 py-2 text-sm font-semibold transition-colors",
                category === slug ? "border-secondary/60 bg-secondary/10 text-ink" : "border-ink/10 text-muted hover:text-ink",
              )}
            >
              {title}
            </button>
          ))}
        </div>
        <div className="flex gap-3">
          <label className="relative flex-1 lg:w-64">
            <span className="sr-only">جست‌وجو</span>
            <Icon name="search" size={17} className="absolute start-3.5 top-1/2 -translate-y-1/2 text-muted" />
            <input className="input !py-2.5 !ps-10 text-sm" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="جست‌وجوی پروژه…" />
          </label>
          <label>
            <span className="sr-only">مرتب‌سازی</span>
            <select className="input !w-auto !py-2.5 text-sm" value={sort} onChange={(e) => setSort(e.target.value)}>
              <option value="order">ترتیب پیشنهادی</option>
              <option value="newest">جدیدترین</option>
              <option value="title">نام</option>
            </select>
          </label>
        </div>
      </div>

      <p className="mt-6 text-sm text-muted" aria-live="polite">
        {faNumber(visible.length)} پروژه
      </p>
      {visible.length ? (
        <ul key={`${category}-${sort}`} data-entrance="rise" className="mt-4 grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {visible.map((p, i) => (
            <li key={p.id} className="enter" style={{ "--i": i } as React.CSSProperties}>
              <ProjectCard project={p} priority={i < 3} />
            </li>
          ))}
        </ul>
      ) : (
        <div className="card mt-4 p-12 text-center text-muted">پروژه‌ای با این مشخصات پیدا نشد.</div>
      )}
    </div>
  );
}
