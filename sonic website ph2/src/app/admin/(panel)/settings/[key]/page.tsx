import { notFound } from "next/navigation";
import { DocumentEditor } from "@/components/admin/DocumentEditor";
import { requireAdmin } from "@/lib/auth/session";
import { DOCUMENTS, isDocumentKey } from "@/lib/cms/documents";
import { readDocument, relationOptions } from "@/lib/cms/store";

type Props = { params: Promise<{ key: string }> };

export async function generateMetadata({ params }: Props) {
  const { key } = await params;
  return { title: isDocumentKey(key) ? DOCUMENTS[key].label : "یافت نشد" };
}

export default async function SettingsPage({ params }: Props) {
  const { key } = await params;
  await requireAdmin();
  if (!isDocumentKey(key)) notFound();
  const { label, description, previewPath, fields } = DOCUMENTS[key];
  const [state, relations] = await Promise.all([readDocument(key), relationOptions(fields)]);
  return <DocumentEditor key={key} def={{ key, label, description, previewPath, fields }} initial={state} relations={relations} />;
}
