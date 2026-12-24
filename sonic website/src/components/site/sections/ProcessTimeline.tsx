"use client";

import { useEffect, useRef } from "react";
import { faDigits } from "@/lib/utils";

type Step = { id: number; number: string; title: string; description: string };

/** Vertical timeline; GSAP ScrollTrigger draws the energy line as the visitor scrolls. */
export function ProcessTimeline({ steps }: { steps: Step[] }) {
  const ref = useRef<HTMLOListElement>(null);
  const lineRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const root = ref.current;
    if (!root || root.closest('[data-motion="reduced"]') || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let cancelled = false;
    let context: { revert: () => void } | undefined;
    void (async () => {
      const [{ gsap }, { ScrollTrigger }] = await Promise.all([import("gsap"), import("gsap/ScrollTrigger")]);
      if (cancelled) return;
      gsap.registerPlugin(ScrollTrigger);
      context = gsap.context(() => {
        gsap.fromTo(
          lineRef.current,
          { scaleY: 0 },
          { scaleY: 1, ease: "none", scrollTrigger: { trigger: root, start: "top 75%", end: "bottom 60%", scrub: 0.4 } },
        );
        gsap.utils.toArray<HTMLElement>("[data-step]").forEach((el) => {
          // Vertical only: a horizontal offset overflows leftwards in RTL and widens the mobile viewport.
          gsap.from(el, { y: 36, opacity: 0, duration: 0.7, ease: "power3.out", scrollTrigger: { trigger: el, start: "top 88%" } });
        });
      }, root);
    })();
    return () => {
      cancelled = true;
      context?.revert();
    };
  }, [steps.length]);

  return (
    <ol ref={ref} className="relative space-y-5">
      <span aria-hidden="true" className="absolute bottom-6 start-[27px] top-6 w-px bg-ink/10" />
      <span ref={lineRef} aria-hidden="true" className="absolute bottom-6 start-[26px] top-6 w-[3px] origin-top rounded-full bg-gradient-to-b from-primary via-secondary to-accent" />
      {steps.map((step, i) => (
        <li key={step.id} data-step className="relative flex gap-5">
          <span className="relative z-10 grid size-14 shrink-0 place-items-center rounded-2xl border border-ink/15 bg-bg text-lg font-black">
            <span className="text-gradient">{faDigits(step.number || String(i + 1).padStart(2, "0"))}</span>
          </span>
          <div className="card spotlight flex-1 p-6">
            <h3 className="text-xl font-extrabold">{step.title}</h3>
            <p className="mt-2 text-sm leading-7 text-muted">{step.description}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}
