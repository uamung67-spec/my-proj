export type HeroMotionState = { x: number; y: number; scroll: number };

/**
 * Smooth pointer + scroll state for the hero. Writes --hx / --hy / --hs on the element (used by CSS parallax
 * on the stage and the product panels) and reports the eased values to the 3D scene.
 * Pointer input is only attached on fine-pointer (mouse) devices; touch devices never receive parallax.
 */
export function createHeroMotion(
  el: HTMLElement,
  options: { pointer: boolean; scroll: boolean },
  onUpdate: (state: HeroMotionState) => void,
) {
  const target = { x: 0, y: 0, scroll: 0 };
  const current = { x: 0, y: 0, scroll: 0 };
  let raf = 0;

  const frame = () => {
    raf = 0;
    current.x += (target.x - current.x) * 0.07;
    current.y += (target.y - current.y) * 0.07;
    current.scroll += (target.scroll - current.scroll) * 0.12;
    el.style.setProperty("--hx", current.x.toFixed(4));
    el.style.setProperty("--hy", current.y.toFixed(4));
    el.style.setProperty("--hs", current.scroll.toFixed(4));
    onUpdate({ ...current });
    const remaining = Math.abs(target.x - current.x) + Math.abs(target.y - current.y) + Math.abs(target.scroll - current.scroll);
    if (remaining > 0.0005) raf = requestAnimationFrame(frame);
  };

  const kick = () => {
    if (!raf) raf = requestAnimationFrame(frame);
  };

  const onPointer = (event: PointerEvent) => {
    if (event.pointerType !== "mouse") return;
    target.x = Math.max(-1, Math.min(1, (event.clientX / window.innerWidth) * 2 - 1));
    target.y = Math.max(-1, Math.min(1, (event.clientY / window.innerHeight) * 2 - 1));
    kick();
  };

  const onScroll = () => {
    target.scroll = Math.min(1, Math.max(0, window.scrollY / Math.max(1, window.innerHeight)));
    kick();
  };

  if (options.pointer) window.addEventListener("pointermove", onPointer, { passive: true });
  if (options.scroll) {
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
  }

  return () => {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    window.removeEventListener("pointermove", onPointer);
    window.removeEventListener("scroll", onScroll);
  };
}
