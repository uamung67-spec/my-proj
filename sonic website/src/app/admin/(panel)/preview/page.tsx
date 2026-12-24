import { isNotNull, ne } from "drizzle-orm";
import { PreviewPanel } from "@/components/admin/PreviewPanel";
import { db } from "@/db";
import { documents, posts, projects, services } from "@/db/schema";
import { requireAdmin } from "@/lib/auth/session";
import { DOCUMENTS, isDocumentKey } from "@/lib/cms/documents";

export const metadata = { title: "پیش‌نمایش و انتشار" };

export default async function PreviewPage() {
  await requireAdmin();
  const [projectRows, serviceRows, docDrafts, itemDrafts] = await Promise.all([
    db.select({ slug: projects.slug, title: projects.title }).from(projects).where(ne(projects.status, "archived")),
    db.select({ slug: services.slug, title: services.title }).from(services).where(ne(services.status, "archived")),
    db.select({ key: documents.key }).from(documents).where(isNotNull(documents.draft)),
    Promise.all(
      ([["projects", projects], ["services", services], ["posts", posts]] as const).map(async ([key, table]) =>
        (await db.select({ id: table.id, title: table.title }).from(table).where(isNotNull(table.draft))).map((r) => ({ ...r, key })),
      ),
    ),
  ]);
  const pages = [
    { label: "صفحه اصلی", path: "/" },
    { label: "پروژه‌ها", path: "/projects" },
    { label: "خدمات", path: "/services" },
    { label: "درباره ما", path: "/about" },
    { label: "تماس", path: "/contact" },
    ...projectRows.map((p) => ({ label: `پروژه: ${p.title}`, path: `/projects/${p.slug}` })),
    ...serviceRows.map((s) => ({ label: `خدمت: ${s.title}`, path: `/services/${s.slug}` })),
  ];
  const drafts = [
    ...docDrafts.flatMap((d) =>
      isDocumentKey(d.key)
        ? [{ label: DOCUMENTS[d.key].label, editHref: `/admin/settings/${d.key}`, publishUrl: `/api/admin/documents/${d.key}`, method: "POST" as const }]
        : [],
    ),
    ...itemDrafts.flat().map((r) => ({ label: r.title, editHref: `/admin/${r.key}/${r.id}`, publishUrl: `/api/admin/resources/${r.key}/${r.id}`, method: "PUT" as const })),
  ];
  return <PreviewPanel pages={pages} drafts={drafts} />;
}
