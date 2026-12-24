import { notFound } from "next/navigation";
import { ResourceList, type ListRow } from "@/components/admin/ResourceList";
import { requireAdmin } from "@/lib/auth/session";
import { isResourceKey, RESOURCES } from "@/lib/cms/resources";
import { listRows } from "@/lib/cms/store";
import { getMediaMap } from "@/lib/content";

type Props = { params: Promise<{ resource: string }> };

export async function generateMetadata({ params }: Props) {
  const { resource } = await params;
  return { title: isResourceKey(resource) ? RESOURCES[resource].label : "یافت نشد" };
}

export default async function ResourceListPage({ params }: Props) {
  const { resource } = await params;
  await requireAdmin();
  if (!isResourceKey(resource)) notFound();
  const def = RESOURCES[resource];
  const rows = await listRows(resource);
  const imageField = def.imageField;
  const media = await getMediaMap(imageField ? rows.map((r) => r[imageField] as number | null) : []);
  const tags: Record<string, string> = { header: "منوی بالا", footer: "فوتر", projects: "خودکار: پروژه‌ها", services: "خودکار: خدمات" };

  const list: ListRow[] = rows.map((r) => ({
    id: r.id,
    title: String(r[def.titleField] ?? "") || "—",
    subtitle: def.subtitleField ? String(r[def.subtitleField] ?? "") : "",
    status: def.workflow === "plain" ? null : String(r.status),
    hasDraft: Boolean(r.draft),
    featured: Boolean(r.featured),
    image: imageField && r[imageField] ? (media.get(r[imageField] as number)?.url ?? null) : null,
    tag: resource === "navigation" ? (tags[String(r.location)] ?? null) : resource === "statistics" ? (tags[String(r.source)] ?? (r.value ? null : "بدون مقدار")) : null,
    slug: typeof r.slug === "string" ? r.slug : null,
  }));

  return <ResourceList key={resource} def={def} rows={list} />;
}
