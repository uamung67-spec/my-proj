import Link from "next/link";
import type { ReactNode } from "react";
import { Icon } from "@/components/Icon";
import type { ContactLink } from "@/lib/contact-links";

type NavLink = { label: string; href: string };

function Column({ title, links }: { title: string; links: NavLink[] }) {
  if (!links.length) return null;
  return (
    <div>
      <h2 className="mb-4 text-sm font-bold text-ink">{title}</h2>
      <ul className="space-y-2.5 text-sm text-muted">
        {links.map((l) => (
          <li key={l.href + l.label}>
            <Link href={l.href} className="transition-colors hover:text-secondary">
              {l.label}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function Footer({
  logo,
  text,
  copyright,
  pages,
  services,
  projects,
  contacts,
}: {
  logo: ReactNode;
  text: string;
  copyright: string;
  pages: NavLink[];
  services: NavLink[];
  projects: NavLink[];
  contacts: ContactLink[];
}) {
  const year = new Intl.DateTimeFormat("fa-IR", { year: "numeric", timeZone: "Asia/Tehran" }).format(new Date());
  return (
    <footer className="relative mt-24 overflow-hidden border-t border-ink/8">
      <div className="container-x grid gap-10 py-14 md:grid-cols-[1.4fr_repeat(3,1fr)]">
        <div>
          <Link href="/" aria-label="صفحه اصلی">{logo}</Link>
          <p className="mt-4 max-w-sm text-sm leading-7 text-muted">{text}</p>
          {contacts.length > 0 && (
            <ul className="mt-5 flex flex-wrap gap-2">
              {contacts.map((c) => (
                <li key={c.key}>
                  <a
                    href={c.href}
                    target={c.key === "email" ? undefined : "_blank"}
                    rel="noopener noreferrer"
                    className="chip hover:border-secondary/60 hover:text-secondary"
                  >
                    <Icon name={c.icon} size={15} />
                    <span dir="auto">{c.value}</span>
                  </a>
                </li>
              ))}
            </ul>
          )}
        </div>
        <Column title="صفحات" links={pages} />
        <Column title="خدمات" links={services} />
        <Column title="پروژه‌ها" links={projects} />
      </div>
      <div className="container-x flex flex-col items-center justify-between gap-3 border-t border-ink/8 py-6 text-xs text-muted sm:flex-row">
        <p>{copyright.replace("{year}", year)}</p>
        <div className="flex gap-5">
          <Link href="/privacy" className="hover:text-ink">حریم خصوصی</Link>
          <Link href="/terms" className="hover:text-ink">شرایط استفاده</Link>
        </div>
      </div>
      <p aria-hidden="true" dir="ltr" className="pointer-events-none select-none text-center text-[22vw] font-black leading-[0.75] tracking-[0.08em] text-ink/[0.025]">
        SONIC
      </p>
    </footer>
  );
}
