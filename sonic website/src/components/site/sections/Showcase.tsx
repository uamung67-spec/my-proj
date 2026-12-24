"use client";

import Link from "next/link";
import { useState } from "react";
import { Icon } from "@/components/Icon";
import { PLATFORM_META } from "@/components/site/ProjectCard";
import { ConceptArt } from "@/components/site/visuals";
import type { ProjectView } from "@/lib/content";
import { cn, faDigits, textDir } from "@/lib/utils";

export type ShowcaseItem = Pick<
  ProjectView,
  "id" | "title" | "slug" | "summary" | "accent" | "platform" | "cover" | "gallery" | "video" | "videoUrl" | "features" | "steps" | "demoUrl"
>;

type Slide = { type: "image" | "video"; url: string; alt: string };

export function Showcase({ items }: { items: ShowcaseItem[] }) {
  const [active, setActive] = useState(0);
  const [slide, setSlide] = useState(0);
  const [feature, setFeature] = useState(0);
  const item = items[active] ?? items[0];
  if (!item) return null;

  const videoUrl = item.video?.url ?? item.videoUrl;
  const slides: Slide[] = [
    ...[item.cover, ...item.gallery].flatMap((m) => (m ? [{ type: "image" as const, url: m.url, alt: m.alt || item.title }] : [])),
    ...(videoUrl ? [{ type: "video" as const, url: videoUrl, alt: `ویدئوی ${item.title}` }] : []),
  ];
  const current = slides[slide % Math.max(1, slides.length)];
  const phone = item.platform === "telegram" || item.platform === "miniapp";

  const select = (index: number) => {
    setActive(index);
    setSlide(0);
    setFeature(0);
  };

  return (
    <div>
      <div role="tablist" aria-label="انتخاب محصول" className="flex gap-2 overflow-x-auto pb-2">
        {items.map((p, i) => (
          <button
            key={p.id}
            role="tab"
            type="button"
            aria-selected={i === active}
            onClick={() => select(i)}
            className={cn(
              "flex shrink-0 items-center gap-2 rounded-full border px-5 py-2.5 text-sm font-bold transition-all",
              i === active ? "border-secondary/60 bg-secondary/10 text-ink" : "border-ink/10 text-muted hover:text-ink",
            )}
          >
            <span className="size-2 rounded-full" style={{ background: p.accent || "var(--c-primary)" }} />
            <bdi dir={textDir(p.title)}>{p.title}</bdi>
          </button>
        ))}
      </div>

      <div key={item.id} data-entrance="fade" className="card enter mt-4 grid gap-8 p-4 sm:p-7 lg:grid-cols-[1.35fr_1fr]">
        <div className="min-w-0">
          <div className="relative grid place-items-center overflow-hidden rounded-[20px] border border-ink/10 bg-bg/60 p-3 sm:p-6">
            <div className="pointer-events-none absolute size-72 rounded-full blur-[90px]" style={{ background: item.accent || "var(--c-primary)", opacity: 0.22 }} />
            <div className={cn("relative w-full overflow-hidden border border-ink/15 bg-surface shadow-2xl", phone ? "max-w-[280px] rounded-[36px] p-2" : "rounded-2xl")}>
              {phone ? (
                <div className="mx-auto mb-2 h-1.5 w-20 rounded-full bg-ink/15" />
              ) : (
                <div className="flex items-center gap-1.5 border-b border-ink/10 px-3 py-2.5" dir="ltr">
                  <span className="size-2.5 rounded-full bg-accent/80" />
                  <span className="size-2.5 rounded-full bg-ink/20" />
                  <span className="size-2.5 rounded-full bg-secondary/70" />
                  <span className="ms-3 truncate rounded-md bg-ink/5 px-3 text-[11px] text-muted">sonic / {item.slug}</span>
                </div>
              )}
              <div className={cn("relative", phone ? "aspect-[9/16] overflow-hidden rounded-[28px]" : "aspect-[16/10]")}>
                {current?.type === "video" ? (
                  <video key={current.url} src={current.url} controls playsInline preload="metadata" className="h-full w-full bg-black object-contain" aria-label={current.alt} />
                ) : current ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={current.url} alt={current.alt} loading="lazy" className="h-full w-full object-cover" />
                ) : (
                  <ConceptArt title={item.title} accent={item.accent} label="تصویر مفهومی — اسکرین‌شات واقعی به‌زودی" className="h-full w-full" />
                )}
              </div>
            </div>
          </div>
          {slides.length > 1 && (
            <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
              {slides.map((s, i) => (
                <button
                  key={s.url}
                  type="button"
                  onClick={() => setSlide(i)}
                  aria-label={`نمایش ${s.type === "video" ? "ویدئو" : "تصویر"} ${i + 1}`}
                  aria-current={i === slide}
                  className={cn("grid h-14 w-20 shrink-0 place-items-center overflow-hidden rounded-xl border", i === slide ? "border-secondary" : "border-ink/10 opacity-60")}
                >
                  {s.type === "video" ? (
                    <Icon name="play" />
                  ) : (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={s.url} alt="" loading="lazy" className="h-full w-full object-cover" />
                  )}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex min-w-0 flex-col">
          <span className="chip self-start">
            <Icon name={(PLATFORM_META[item.platform] ?? PLATFORM_META.other).icon} size={14} />
            {(PLATFORM_META[item.platform] ?? PLATFORM_META.other).label}
          </span>
          <h3 className="mt-4 text-3xl font-black">
            <bdi dir={textDir(item.title)}>{item.title}</bdi>
          </h3>
          <p className="mt-3 text-sm leading-7 text-muted">{item.summary}</p>

          {item.features.length > 0 ? (
            <ul className="mt-6 space-y-2" aria-label="قابلیت‌ها">
              {item.features.slice(0, 6).map((f, i) => (
                <li key={f.title}>
                  <button
                    type="button"
                    aria-expanded={feature === i}
                    onClick={() => {
                      setFeature(i);
                      if (slides.length) setSlide(i % slides.length);
                    }}
                    className={cn("w-full rounded-2xl border px-4 py-3 text-start transition-colors", feature === i ? "border-primary/60 bg-primary/10" : "border-ink/8 hover:border-ink/20")}
                  >
                    <span className="flex items-center gap-2 text-sm font-bold">
                      <Icon name="check" size={16} className="text-secondary" />
                      {f.title}
                    </span>
                    {feature === i && f.description && <span className="mt-1.5 block text-xs leading-6 text-muted">{f.description}</span>}
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-6 rounded-2xl border border-dashed border-ink/15 p-4 text-sm leading-7 text-muted">
              قابلیت‌ها و مراحل کار این محصول پس از تکمیل اطلاعات، همین‌جا نمایش داده می‌شوند.
            </p>
          )}

          {item.steps.length > 0 && (
            <ol className="mt-5 flex flex-wrap gap-2" aria-label="مراحل عملکرد">
              {item.steps.map((s, i) => (
                <li key={s.title} className="chip" title={s.description}>
                  <b className="text-secondary">{faDigits(String(i + 1))}</b>
                  {s.title}
                </li>
              ))}
            </ol>
          )}

          <div className="mt-auto flex flex-wrap gap-3 pt-7">
            <Link href={`/projects/${item.slug}`} className="btn btn-primary btn-sm">
              جزئیات محصول
              <Icon name="arrow" size={16} />
            </Link>
            {item.demoUrl && (
              <a href={item.demoUrl} target="_blank" rel="noopener noreferrer" className="btn btn-ghost btn-sm">
                مشاهده دمو
                <Icon name="external" size={15} />
              </a>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
