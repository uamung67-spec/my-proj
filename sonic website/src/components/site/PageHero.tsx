import type { ReactNode } from "react";
import { SpeedStreaks } from "@/components/site/visuals";

export function PageHero({ eyebrow, title, description, children }: { eyebrow: string; title: ReactNode; description?: string; children?: ReactNode }) {
  return (
    <section data-entrance="rise" className="relative overflow-hidden pb-12 pt-36 sm:pt-44">
      <div className="grid-bg pointer-events-none absolute inset-0" />
      <div className="pointer-events-none absolute -top-32 start-1/3 size-[460px] rounded-full bg-primary/20 blur-[140px]" />
      <SpeedStreaks />
      <div className="container-x relative">
        <p className="eyebrow enter">{eyebrow}</p>
        <h1 className="enter mt-5 max-w-3xl text-4xl font-black leading-[1.4] sm:text-6xl" style={{ "--i": 1 } as React.CSSProperties}>
          {title}
        </h1>
        {description && (
          <p className="enter mt-5 max-w-2xl text-lg leading-9 text-muted" style={{ "--i": 2 } as React.CSSProperties}>
            {description}
          </p>
        )}
        {children && (
          <div className="enter mt-8" style={{ "--i": 3 } as React.CSSProperties}>
            {children}
          </div>
        )}
      </div>
    </section>
  );
}
