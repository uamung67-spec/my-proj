"use client";

import { useEffect, useState } from "react";
import { Icon } from "@/components/Icon";

type Image = { id: number; url: string; srcSet?: string; alt: string };

export function Gallery({ images, title }: { images: Image[]; title: string }) {
  const [open, setOpen] = useState<number | null>(null);
  const move = (d: number) => setOpen((i) => (i === null ? i : (i + d + images.length) % images.length));

  useEffect(() => {
    if (open === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(null);
      // RTL: the left arrow goes forward.
      if (e.key === "ArrowLeft") setOpen((i) => (i === null ? i : (i + 1) % images.length));
      if (e.key === "ArrowRight") setOpen((i) => (i === null ? i : (i - 1 + images.length) % images.length));
    };
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", onKey);
    };
  }, [open, images.length]);

  return (
    <>
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {images.map((image, i) => (
          <li key={image.id}>
            <button type="button" onClick={() => setOpen(i)} className="card group block w-full overflow-hidden" aria-label={`بزرگ‌نمایی تصویر ${i + 1}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={image.url} srcSet={image.srcSet} sizes="(min-width: 1024px) 400px, 100vw" alt={image.alt || `${title} — تصویر ${i + 1}`} loading="lazy" className="aspect-[16/10] w-full object-cover transition-transform duration-500 group-hover:scale-105" />
            </button>
          </li>
        ))}
      </ul>
      {open !== null && (
        <div role="dialog" aria-modal="true" aria-label="نمایش تصویر" className="fixed inset-0 z-[70] grid place-items-center bg-black/90 p-4 backdrop-blur" onClick={() => setOpen(null)}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={images[open].url} alt={images[open].alt || title} className="max-h-[82vh] max-w-full rounded-2xl" onClick={(e) => e.stopPropagation()} />
          <button type="button" autoFocus onClick={() => setOpen(null)} className="btn btn-ghost btn-sm absolute end-4 top-4" aria-label="بستن">
            <Icon name="close" />
          </button>
          {images.length > 1 && (
            <div className="absolute bottom-6 flex gap-3" onClick={(e) => e.stopPropagation()}>
              <button type="button" onClick={() => move(-1)} className="btn btn-ghost btn-sm" aria-label="قبلی">
                <Icon name="arrow" className="rotate-180" />
              </button>
              <button type="button" onClick={() => move(1)} className="btn btn-ghost btn-sm" aria-label="بعدی">
                <Icon name="arrow" />
              </button>
            </div>
          )}
        </div>
      )}
    </>
  );
}
