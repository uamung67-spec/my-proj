import { notFound } from "next/navigation";
import { ResourceEditor } from "@/components/admin/ResourceEditor";
import { requireAdmin } from "@/lib/auth/session";
import { isResourceKey, RESOURCES } from "@/lib/cms/resources";
import { getRow, relationOptions } from "@/lib/cms/store";

type Props = { params: Promise<{ resource: string; id: string }> };

export async function generateMetadata({ params }: Props) {
  const { resource, id } = await params;
  if (!isResourceKey(resource)) return { title: "یافت نشد" };
  return { title: `${id === "new" ? "افزودن" : "ویرایش"} ${RESOURCES[resource].singular}` };
}

export default async function ResourceEditPage({ params }: Props) {
  const { resource, id } = await params;
  await requireAdmin();
  if (!isResourceKey(resource)) notFound();
  const def = RESOURCES[resource];
  const item = id === "new" ? null : await getRow(resource, Number(id) || 0);
  if (id !== "new" && !item) notFound();
  const relations = await relationOptions(def.fields);
  return <ResourceEditor key={`${resource}-${id}`} def={def} item={item} relations={relations} />;
}
