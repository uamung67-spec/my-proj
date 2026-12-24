"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { createHeroMotion } from "./HeroMotion";
import type { LoopController, LoopOptions } from "./sonic-loop";

type Props = {
  /** Panels, rendered on the server and layered above the object. */
  children?: ReactNode;
  showLoop: boolean;
  show3d: boolean;
  reducedMotion: boolean;
  subEffects: boolean;
  mobileMode: "light" | "static";
  mobileScale: number;
  mobileMotion: boolean;
  modelUrl?: string;
  mobileModelUrl?: string;
  posterUrl: string;
  mobilePosterUrl: string;
  scene: Omit<LoopOptions, "quality" | "still" | "modelUrl">;
};

/** Owns the stage: lazy WebGL lifecycle, still-image fallback, pointer and scroll response. */
export function LoopWorkspaceScene(props: Props) {
  const { children, showLoop, show3d, reducedMotion, subEffects, posterUrl, mobilePosterUrl } = props;
  const stageRef = useRef<HTMLDivElement>(null);
  const mountRef = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<"loading" | "live" | "still">("loading");
  const live3d = showLoop && show3d;
  const showPoster = showLoop && (!show3d || state === "still");
  const settings = JSON.stringify({
    scene: props.scene,
    mobileMode: props.mobileMode,
    mobileScale: props.mobileScale,
    mobileMotion: props.mobileMotion,
    modelUrl: props.modelUrl,
    mobileModelUrl: props.mobileModelUrl,
  });

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const config = JSON.parse(settings) as Pick<Props, "scene" | "mobileMode" | "mobileScale" | "mobileMotion" | "modelUrl" | "mobileModelUrl">;
    const small = window.matchMedia("(max-width: 767px)").matches;
    const touch = !window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    const calm = reducedMotion || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let cancelled = false;
    let controller: LoopController | null = null;
    const cleanups: (() => void)[] = [];

    if (!calm) {
      cleanups.push(
        createHeroMotion(stage, { pointer: !touch, scroll: config.scene.scrollMotion }, ({ x, y, scroll }) => {
          controller?.setPointer(x, y);
          controller?.setScroll(scroll);
        }),
      );
    }

    const start = async () => {
      const mount = mountRef.current;
      if (cancelled || !mount) return;
      const device = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
      const weak = (device.deviceMemory ?? 8) <= 2 || (device.hardwareConcurrency ?? 8) <= 2 || Boolean(device.connection?.saveData);
      if (weak || (small && config.mobileMode === "static")) return setState("still");

      // A fresh canvas per run: its WebGL context is released completely on cleanup.
      const canvas = document.createElement("canvas");
      canvas.className = "block h-full w-full";
      try {
        const { createSonicLoopScene } = await import("./sonic-loop");
        if (cancelled) return;
        mount.append(canvas);
        controller = createSonicLoopScene(
          canvas,
          {
            ...config.scene,
            scale: small ? config.mobileScale : config.scene.scale,
            quality: small || touch ? "low" : "high",
            still: calm || (small && !config.mobileMotion),
            modelUrl: (small && config.mobileModelUrl) || config.modelUrl,
          },
          () => setState("still"),
        );
      } catch {
        canvas.remove();
        if (!cancelled) setState("still");
        return;
      }

      let visible = true;
      const sync = () => controller?.setActive(visible && !document.hidden);
      const observer = new IntersectionObserver(([entry]) => {
        visible = entry.isIntersecting;
        sync();
      });
      observer.observe(stage);
      document.addEventListener("visibilitychange", sync);
      cleanups.push(() => {
        observer.disconnect();
        document.removeEventListener("visibilitychange", sync);
        canvas.remove();
      });
      setState("live");
    };

    // Text and buttons first; three.js is requested once the browser is idle.
    if (live3d) {
      if (typeof window.requestIdleCallback === "function") {
        const id = window.requestIdleCallback(() => void start(), { timeout: 900 });
        cleanups.push(() => window.cancelIdleCallback(id));
      } else {
        const id = window.setTimeout(() => void start(), 200);
        cleanups.push(() => window.clearTimeout(id));
      }
    }

    return () => {
      cancelled = true;
      cleanups.forEach((fn) => fn());
      controller?.dispose();
    };
  }, [live3d, reducedMotion, settings]);

  const poster = (
    <picture>
      <source media="(max-width: 767px)" srcSet={mobilePosterUrl} />
      <img src={posterUrl} alt="Sonic Loop، نشان سه‌بعدی SONIC" decoding="async" className="absolute inset-0 h-full w-full object-contain" />
    </picture>
  );

  return (
    <div ref={stageRef} data-sub={subEffects ? "on" : "off"} className="hero-stage relative mx-auto aspect-square w-full">
      {showLoop && (
        <>
          <div aria-hidden="true" className="hero-shadow absolute inset-x-[16%] bottom-[1%] h-[11%]" />
          {live3d && state !== "still" && (
            <div
              ref={mountRef}
              role="img"
              aria-label="Sonic Loop، نشان سه‌بعدی SONIC"
              className={cn("pointer-events-none absolute -inset-[8%] transition-opacity duration-1000", state === "live" ? "opacity-100" : "opacity-0")}
            />
          )}
          {showPoster && <div className="absolute -inset-[8%]">{poster}</div>}
          {live3d && <noscript>{poster}</noscript>}
        </>
      )}
      {children}
    </div>
  );
}
