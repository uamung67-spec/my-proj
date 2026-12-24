"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { Icon } from "@/components/Icon";
import { cn } from "@/lib/utils";

type NavLink = { label: string; href: string };

export function Header({ logo, nav, cta }: { logo: ReactNode; nav: NavLink[]; cta: NavLink | null }) {
  const [scrolled, setScrolled] = useState(false);
  const [openPath, setOpenPath] = useState<string | null>(null);
  const pathname = usePathname();
  const open = openPath === pathname;

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : "";
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpenPath(null);
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const active = (href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));

  return (
    <header className={cn("fixed inset-x-0 top-0 z-50 transition-[padding] duration-300", scrolled ? "py-2" : "py-3 sm:py-5")}>
      <div
        className={cn(
          "container-x flex items-center justify-between gap-4 rounded-full border px-3 py-2 transition-all duration-300 sm:px-4",
          scrolled || open ? "border-ink/10 bg-bg/75 shadow-[0_18px_50px_-20px_rgb(0_0_0/0.8)] backdrop-blur-xl" : "border-transparent",
        )}
      >
        <Link href="/" aria-label="صفحه اصلی SONIC" className="relative z-10 shrink-0 ps-1" onClick={() => setOpenPath(null)}>
          {logo}
        </Link>
        <nav aria-label="منوی اصلی" className="hidden items-center gap-1 lg:flex">
          {nav.map((item) => (
            <Link
              key={item.href + item.label}
              href={item.href}
              aria-current={active(item.href) ? "page" : undefined}
              className={cn(
                "rounded-full px-4 py-2 text-sm font-medium transition-colors",
                active(item.href) ? "bg-ink/8 text-ink" : "text-muted hover:text-ink",
              )}
            >
              {item.label}
            </Link>
          ))}
        </nav>
        <div className="flex items-center gap-2">
          {cta && (
            <Link href={cta.href} className="btn btn-primary btn-sm hidden sm:inline-flex">
              {cta.label}
              <Icon name="arrow" size={16} />
            </Link>
          )}
          <button
            type="button"
            className="grid size-11 place-items-center rounded-full border border-ink/12 bg-ink/5 lg:hidden"
            aria-expanded={open}
            aria-controls="mobile-menu"
            aria-label={open ? "بستن منو" : "باز کردن منو"}
            onClick={() => setOpenPath(open ? null : pathname)}
          >
            <Icon name={open ? "close" : "menu"} />
          </button>
        </div>
      </div>

      {open && (
        <div id="mobile-menu" className="container-x mt-2 lg:hidden" data-entrance="rise">
          <div aria-hidden="true" className="fixed inset-0 -z-10 h-[100dvh] bg-bg/80 backdrop-blur-md" onClick={() => setOpenPath(null)} />
          <nav aria-label="منوی موبایل" className="enter rounded-[28px] border border-ink/10 bg-bg/95 p-3 shadow-2xl backdrop-blur-xl">
            {[{ label: "صفحه اصلی", href: "/" }, ...nav].map((item, i) => (
              <Link
                key={item.href + item.label}
                href={item.href}
                onClick={() => setOpenPath(null)}
                className={cn("enter flex items-center justify-between rounded-2xl px-4 py-3.5 text-lg font-bold", active(item.href) && "bg-ink/6 text-secondary")}
                style={{ "--i": i + 1 } as React.CSSProperties}
              >
                {item.label}
                <Icon name="arrow" size={18} className="text-muted" />
              </Link>
            ))}
            {cta && (
              <Link href={cta.href} onClick={() => setOpenPath(null)} className="btn btn-primary mt-2 w-full">
                {cta.label}
              </Link>
            )}
          </nav>
        </div>
      )}
    </header>
  );
}
