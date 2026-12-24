import Link from "next/link";
import type { CSSProperties } from "react";
import { Icon } from "@/components/Icon";
import type { PanelPosition, PanelShape } from "@/lib/cms/documents";
import type { MediaView } from "@/lib/content";
import { cn, isExternal, textDir } from "@/lib/utils";

export type PanelData = { label: string; href: string; shape: PanelShape; position: PanelPosition; image: MediaView | null };

/* Logical sides: in RTL "start" is the right edge of the stage and "end" the left one. */
const POSITION: Record<PanelPosition, string> = {
  "top-start": "top-[3%] start-0",
  "top-end": "top-[3%] end-0",
  "bottom-start": "bottom-[2%] start-0",
  "bottom-end": "bottom-[2%] end-0",
};

/** Floating glass panel with a real product screenshot. Without an image it is a labelled placeholder (CMS preview only). */
export function ProductPreviewPanel({ panel, index, solo }: { panel: PanelData; index: number; solo: boolean }) {
  const phone = panel.shape === "phone";
  const leftEdge = panel.position.endsWith("end");
  const width = phone ? (solo ? "w-[34%]" : "w-[23%]") : solo ? "w-[74%]" : "w-[45%]";
  const attributes = {
    className: "hero-panel",
    "data-shape": panel.shape,
    style: { "--ry": leftEdge ? "13deg" : "-13deg" } as CSSProperties,
  };

  const content = (
    <>
      <span className={cn("relative block overflow-hidden bg-bg/70", phone ? "aspect-[9/17] rounded-[18px]" : "aspect-[16/10] rounded-[12px]")}>
        {panel.image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={panel.image.url}
            srcSet={panel.image.srcSet}
            sizes="(min-width: 1024px) 300px, 45vw"
            alt={panel.image.alt || `رابط کاربری ${panel.label}`}
            decoding="async"
            className="absolute inset-0 h-full w-full object-cover object-top"
          />
        ) : (
          <span className="absolute inset-1 grid place-content-center justify-items-center gap-2 rounded-[10px] border border-dashed border-ink/25 p-2 text-center text-[10px] leading-5 text-muted">
            <Icon name="image" size={18} />
            جای تصویر واقعی محصول
            <span className="text-secondary">فقط در پیش‌نمایش</span>
          </span>
        )}
      </span>
      {panel.label && (
        <span className={cn("flex items-center gap-1 pb-0.5 pt-1.5 font-bold text-ink", phone ? "justify-center text-center text-[9px] leading-[1.35] sm:text-[11px]" : "justify-between px-1.5 text-[10px] sm:text-[11px]")}>
          <bdi dir={textDir(panel.label)} className={phone ? undefined : "truncate"}>{panel.label}</bdi>
          {!phone && panel.image && panel.href && <Icon name="arrow" size={12} className="shrink-0 text-primary" />}
        </span>
      )}
    </>
  );

  return (
    <div className={cn("enter absolute z-10", width, POSITION[panel.position])} style={{ "--i": 9 + index * 2 } as CSSProperties}>
      <div className="hero-panel-float" style={{ "--d": index === 0 ? 1.6 : -1.1 } as CSSProperties}>
        <div className="hero-panel-idle" style={{ "--idle": `${index * -4}s` } as CSSProperties}>
          {!panel.image || !panel.href ? (
            <div {...attributes}>{content}</div>
          ) : isExternal(panel.href) ? (
            <a href={panel.href} target="_blank" rel="noopener noreferrer" {...attributes}>{content}</a>
          ) : (
            <Link href={panel.href} {...attributes}>{content}</Link>
          )}
        </div>
      </div>
    </div>
  );
}
