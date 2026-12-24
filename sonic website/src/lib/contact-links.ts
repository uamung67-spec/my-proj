import type { ContactData } from "./cms/documents";
import { mailtoHref, telegramHref } from "./utils";

export type ContactLink = { key: string; label: string; value: string; href: string; icon: string };

/** Only enabled, non-empty channels are ever shown. */
export function contactLinks(contact: ContactData): ContactLink[] {
  const links: ContactLink[] = [];
  const telegram = telegramHref(contact.telegramUsername, contact.telegramUrl);
  if (contact.telegramEnabled && telegram) {
    const handle = contact.telegramUsername.replace(/^@/, "");
    links.push({ key: "telegram", label: "تلگرام", value: handle ? `@${handle}` : "پیام در تلگرام", href: telegram, icon: "telegram" });
  }
  if (contact.emailEnabled && contact.email) {
    links.push({ key: "email", label: "ایمیل", value: contact.email, href: mailtoHref(contact.email, contact.mailSubject), icon: "mail" });
  }
  if (contact.instagramEnabled && contact.instagramUrl) {
    links.push({ key: "instagram", label: "اینستاگرام", value: "Instagram", href: contact.instagramUrl, icon: "instagram" });
  }
  if (contact.githubEnabled && contact.githubUrl) {
    links.push({ key: "github", label: "گیت‌هاب", value: "GitHub", href: contact.githubUrl, icon: "github" });
  }
  contact.socials
    .filter((s) => s.enabled && s.url)
    .forEach((s, i) => links.push({ key: `social-${i}`, label: s.label, value: s.label, href: s.url, icon: "link" }));
  return links;
}
