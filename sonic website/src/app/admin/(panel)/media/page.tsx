import { MediaLibrary } from "@/components/admin/MediaLibrary";
import { requireAdmin } from "@/lib/auth/session";

export const metadata = { title: "کتابخانه رسانه" };

export default async function MediaPage() {
  await requireAdmin();
  return <MediaLibrary />;
}
