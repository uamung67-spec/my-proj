import type { Metadata } from "next";
import { Icon } from "@/components/Icon";
import { ContactForm } from "@/components/site/ContactForm";
import { PageHero } from "@/components/site/PageHero";
import { CoreFallback } from "@/components/site/visuals";
import { contactLinks } from "@/lib/contact-links";
import { getDoc } from "@/lib/content";
import { buildMetadata } from "@/lib/seo";

export async function generateMetadata(): Promise<Metadata> {
  const contact = await getDoc("contact");
  return buildMetadata({ path: "/contact", page: "contact", title: "تماس با ما", description: contact.intro });
}

export default async function ContactPage() {
  const contact = await getDoc("contact");
  const links = contactLinks(contact);
  return (
    <>
      <PageHero eyebrow="تماس" title="پروژه بعدی را شروع کنیم" description={contact.intro} />
      <div className="container-x grid gap-8 pb-10 lg:grid-cols-[0.8fr_1.2fr]">
        <aside className="space-y-4">
          {links.map((l) => (
            <a
              key={l.key}
              href={l.href}
              target={l.key === "email" ? undefined : "_blank"}
              rel="noopener noreferrer"
              className="card spotlight group flex items-center gap-4 p-5"
            >
              <span className="grid size-12 place-items-center rounded-2xl bg-primary/15 text-secondary">
                <Icon name={l.icon} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-xs text-muted">{l.label}</span>
                <span className="block truncate font-bold" dir="auto">{l.value}</span>
              </span>
              <Icon name="external" size={16} className="text-muted transition-colors group-hover:text-secondary" />
            </a>
          ))}
          <div className="card hidden p-6 lg:block">
            <CoreFallback className="mx-auto max-w-[240px]" />
            <p className="text-center text-sm leading-7 text-muted">{contact.formIntro}</p>
          </div>
        </aside>
        {contact.formEnabled ? (
          <ContactForm projectTypes={contact.projectTypes} allowAttachment={contact.allowAttachment} />
        ) : (
          <div className="card grid place-items-center p-12 text-center text-muted">
            فرم تماس موقتاً غیرفعال است. از راه‌های ارتباطی دیگر با ما در تماس باشید.
          </div>
        )}
      </div>
    </>
  );
}
