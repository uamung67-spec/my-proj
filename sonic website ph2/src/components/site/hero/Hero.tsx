import Link from "next/link";
import { Fragment, type CSSProperties } from "react";
import { Icon } from "@/components/Icon";
import type { HeroData, MotionData, ThemeData } from "@/lib/cms/documents";
import { LoopWorkspaceScene } from "./LoopWorkspaceScene";
import { ProductPreviewPanel, type PanelData } from "./ProductPreviewPanel";

const DEFAULT_POSTER = "/hero/sonic-loop.webp";
const step = (i: number) => ({ "--i": i }) as CSSProperties;

/** SONIC — Digital Motion Identity: brand copy on the right, one hero object with up to two product panels on the left. */
export function Hero({
  hero,
  motion,
  theme,
  services,
  panels,
  modelUrl,
  mobileModelUrl,
  fallbackUrl,
  mobileFallbackUrl,
}: {
  hero: HeroData;
  motion: MotionData;
  theme: ThemeData;
  services: { title: string; slug: string; icon: string }[];
  panels: PanelData[];
  modelUrl?: string;
  mobileModelUrl?: string;
  fallbackUrl?: string;
  mobileFallbackUrl?: string;
}) {
  const words = hero.title.split(/\s+/).filter(Boolean);
  const last = words.length;
  const visiblePanels = hero.composition === "loop" ? [] : panels.slice(0, 2);
  // Never leave the stage empty: without panels the loop is shown whatever the composition.
  const showLoop = hero.composition !== "workspace" || visiblePanels.length === 0;

  return (
    <section
      data-entrance={motion.entranceEffect}
      className="hero-section relative isolate flex flex-col overflow-hidden pt-28 sm:pt-32 lg:min-h-[min(90svh,960px)] lg:pt-24"
    >
      <div aria-hidden="true" className="hero-glow pointer-events-none absolute inset-0 -z-10" style={{ opacity: Math.min(1, motion.glowIntensity * 0.6) }} />
      {motion.subEffects && <div aria-hidden="true" className="hero-texture pointer-events-none absolute inset-0 -z-10" />}

      <div className="container-x grid flex-1 items-center gap-8 lg:grid-cols-[48fr_52fr] lg:gap-6">
        <div className="text-center lg:text-start">
          {hero.eyebrow && (
            <p className="eyebrow enter" style={step(1)}>
              {hero.eyebrow}
            </p>
          )}
          <h1 className="mt-6 text-balance text-[clamp(2.1rem,4.3vw,3.9rem)] font-extrabold leading-[1.45]">
            {words.map((word, i) => (
              <Fragment key={i}>
                <span className="enter inline-block" style={step(i + 2)}>{word}</span>{" "}
              </Fragment>
            ))}
            {hero.highlight && (
              <span className="enter block text-primary" style={step(last + 2)}>{hero.highlight}</span>
            )}
          </h1>
          <p className="enter mx-auto mt-5 max-w-[34rem] text-base leading-8 text-muted sm:text-lg sm:leading-9 lg:mx-0" style={step(last + 4)}>
            {hero.description}
          </p>
          <div className="enter mt-8 flex flex-col justify-center gap-3 sm:flex-row lg:justify-start" style={step(last + 6)}>
            {hero.primaryLabel && (
              <Link href={hero.primaryHref || "/projects"} className="btn btn-primary">
                {hero.primaryLabel}
                <Icon name="arrow" size={18} />
              </Link>
            )}
            {hero.secondaryLabel && (
              <Link href={hero.secondaryHref || "/contact"} className="btn btn-ghost">
                {hero.secondaryLabel}
              </Link>
            )}
          </div>
        </div>

        <div className="mx-auto w-full max-w-[330px] sm:max-w-[460px] lg:max-w-[min(600px,66svh)]">
          <LoopWorkspaceScene
            showLoop={showLoop}
            show3d={motion.show3d}
            reducedMotion={motion.reducedMotion}
            subEffects={motion.subEffects}
            mobileMode={motion.mobileMode}
            mobileScale={motion.mobileScale}
            mobileMotion={motion.mobileMotion}
            modelUrl={modelUrl}
            mobileModelUrl={mobileModelUrl}
            posterUrl={fallbackUrl ?? DEFAULT_POSTER}
            mobilePosterUrl={mobileFallbackUrl ?? fallbackUrl ?? DEFAULT_POSTER}
            scene={{
              primary: theme.primary,
              secondary: theme.secondary,
              accent: theme.accent,
              speed: motion.rotationSpeed,
              float: motion.floatIntensity,
              pointer: motion.pointerIntensity,
              light: motion.lightIntensity,
              reflection: motion.reflectionIntensity,
              scale: motion.modelScale,
              offsetX: motion.offsetX,
              offsetY: motion.offsetY,
              tilt: motion.cameraAngle,
              angle: motion.rotationAngle,
              scrollMotion: motion.scrollMotion,
            }}
          >
            {visiblePanels.map((panel, i) => (
              <ProductPreviewPanel key={i} panel={panel} index={i} solo={!showLoop} />
            ))}
          </LoopWorkspaceScene>
        </div>
      </div>

      {services.length > 0 && (
        <nav aria-label="خدمات" className="container-x enter mt-8 lg:mt-2" style={step(last + 8)}>
          <ul className="grid grid-cols-2 border-t border-ink/10 lg:grid-flow-col lg:auto-cols-fr lg:grid-cols-none">
            {services.map((s) => (
              <li key={s.slug}>
                <Link href={`/services/${s.slug}`} className="group flex h-full items-center gap-2.5 py-4 text-[13px] leading-6 text-muted transition-colors hover:text-ink sm:text-sm lg:py-6">
                  <Icon name={s.icon} size={17} className="shrink-0 text-secondary transition-colors group-hover:text-primary" />
                  {s.title}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}
    </section>
  );
}
