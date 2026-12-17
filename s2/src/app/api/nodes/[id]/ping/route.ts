import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { mutationGuard } from "@/lib/security";

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = mutationGuard(req);
  if (guard) return guard;
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "ابتدا وارد شوید." }, { status: 401 });
  if (session.role !== "super_admin") return NextResponse.json({ error: "فقط ادمین ارشد مجاز به بررسی نود است." }, { status: 403 });
  await context.params;
  return NextResponse.json(
    { error: "تست واقعی نود پس از اتصال Agent در مرحلهٔ ۴ فعال می‌شود؛ داده‌های تصادفی حذف شدند." },
    { status: 501 }
  );
}
