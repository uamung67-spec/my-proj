"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/Icon";
import { cn, faDigits, faNumber } from "@/lib/utils";

export function CountUp({ value }: { value: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const target = Number(value);
  const numeric = value !== "" && Number.isFinite(target);

  useEffect(() => {
    const el = ref.current;
    if (!el || !numeric || el.getBoundingClientRect().top < window.innerHeight) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let frame = 0;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      const start = performance.now();
      const tick = (now: number) => {
        const t = Math.min(1, (now - start) / 1400);
        el.textContent = faNumber(Math.round(target * (1 - Math.pow(1 - t, 3))));
        if (t < 1) frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    });
    observer.observe(el);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [numeric, target]);

  return <span ref={ref}>{numeric ? faNumber(target) : faDigits(value)}</span>;
}

export function FaqList({ items }: { items: { id: number; question: string; answer: string }[] }) {
  const [open, setOpen] = useState<number | null>(items[0]?.id ?? null);
  return (
    <div className="space-y-3">
      {items.map((item) => {
        const expanded = open === item.id;
        return (
          <div key={item.id} className={cn("card overflow-hidden transition-colors", expanded && "border-secondary/40")}>
            <h3>
              <button
                type="button"
                id={`faq-q-${item.id}`}
                aria-expanded={expanded}
                aria-controls={`faq-a-${item.id}`}
                onClick={() => setOpen(expanded ? null : item.id)}
                className="flex w-full items-center justify-between gap-4 px-6 py-5 text-start font-bold"
              >
                {item.question}
                <Icon name="plus" className={cn("shrink-0 text-secondary transition-transform duration-300", expanded && "rotate-45")} />
              </button>
            </h3>
            <div
              id={`faq-a-${item.id}`}
              role="region"
              aria-labelledby={`faq-q-${item.id}`}
              className={cn("grid transition-[grid-template-rows,visibility] duration-300", expanded ? "grid-rows-[1fr]" : "invisible grid-rows-[0fr]")}
            >
              <div className="overflow-hidden">
                <p className="px-6 pb-6 text-sm leading-8 text-muted">{item.answer}</p>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

type Testimonial = { id: number; name: string; role: string; quote: string; image: { url: string } | null };

export function TestimonialSlider({ items }: { items: Testimonial[] }) {
  const [index, setIndex] = useState(0);
  const item = items[index % items.length];
  if (!item) return null;
  const go = (d: number) => setIndex((i) => (i + d + items.length) % items.length);
  return (
    <div className="card relative mx-auto max-w-3xl p-8 text-center sm:p-12">
      <Icon name="quote" size={40} className="mx-auto text-secondary" />
      <div key={item.id} data-entrance="blur" className="enter" aria-live="polite">
        <blockquote className="mt-6 text-xl font-medium leading-10">«{item.quote}»</blockquote>
        <div className="mt-8 flex items-center justify-center gap-3">
          {item.image ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={item.image.url} alt={item.name} className="size-12 rounded-full object-cover" />
          ) : (
            <span className="grid size-12 place-items-center rounded-full bg-primary/20 font-black">{item.name.slice(0, 1)}</span>
          )}
          <div className="text-start">
            <p className="font-bold">{item.name}</p>
            <p className="text-xs text-muted">{item.role}</p>
          </div>
        </div>
      </div>
      {items.length > 1 && (
        <div className="mt-8 flex items-center justify-center gap-4">
          <button type="button" onClick={() => go(-1)} aria-label="نظر قبلی" className="btn btn-ghost btn-sm">
            <Icon name="arrow" className="rotate-180" />
          </button>
          <span className="text-xs text-muted">
            {faNumber(index + 1)} از {faNumber(items.length)}
          </span>
          <button type="button" onClick={() => go(1)} aria-label="نظر بعدی" className="btn btn-ghost btn-sm">
            <Icon name="arrow" />
          </button>
        </div>
      )}
    </div>
  );
}
