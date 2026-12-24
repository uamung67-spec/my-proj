import type { Metadata } from "next";
import Link from "next/link";
import { Icon } from "@/components/Icon";
import { PageHero } from "@/components/site/PageHero";
import { Reveal } from "@/components/site/Reveal";
import { getServices } from "@/lib/content";
import { buildMetadata } from "@/lib/seo";
import { faDigits } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  return buildMetadata({ path: "/services", page: "services", title: "خدمات", description: "ربات تلگرام، وب‌سایت، Telegram Mini App، اتوماسیون و ابزارهای اختصاصی." });
}

export default async function ServicesPage() {
  const services = await getServices();
  return (
    <>
      <PageHero eyebrow="خدمات" title="آنچه برای شما می‌سازیم" description="هر خدمت، متناسب با هدف و نیاز واقعی پروژه طراحی و اجرا می‌شود." />
      <div className="container-x space-y-5 pb-10">
        {services.map((s, i) => (
          <Reveal key={s.id}>
            <Link href={`/services/${s.slug}`} className="card spotlight group grid gap-6 p-7 md:grid-cols-[auto_1fr_auto] md:items-center">
              <div className="flex items-center gap-4">
                <span className="text-sm font-black text-muted">{faDigits(String(i + 1).padStart(2, "0"))}</span>
                <span className="grid size-16 place-items-center rounded-2xl border border-primary/30 bg-gradient-to-br from-primary/25 to-secondary/10 text-secondary">
                  <Icon name={s.icon} size={30} />
                </span>
              </div>
              <div>
                {s.category && <p className="text-xs text-secondary">{s.category}</p>}
                <h2 className="mt-1 text-2xl font-black">{s.title}</h2>
                <p className="mt-2 text-sm leading-7 text-muted">{s.summary}</p>
              </div>
              <span className="btn btn-ghost btn-sm justify-self-start">
                جزئیات
                <Icon name="arrow" size={16} className="transition-transform group-hover:-translate-x-1" />
              </span>
            </Link>
          </Reveal>
        ))}
        {!services.length && <p className="card p-10 text-center text-muted">خدمتی منتشر نشده است.</p>}
      </div>
    </>
  );
}
