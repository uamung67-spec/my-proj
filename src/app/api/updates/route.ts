import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import {
  updateRecords,
  roadmapItems,
  securitySettings,
} from "@/db/schema";
import { desc, asc, eq } from "drizzle-orm";
import { getSession } from "@/lib/auth";

const actionSchema = z.object({
  action: z.enum(["run_backup", "run_staging_test", "promote_production", "update_roadmap"]),
  roadmapId: z.number().int().positive().optional(),
  roadmapStatus: z.enum(["done", "in_progress", "todo"]).optional(),
  roadmapNotes: z.string().max(400).optional(),
  notes: z.string().max(300).optional(),
});

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "ابتدا وارد شوید." }, { status: 401 });
  if (session.role !== "super_admin") {
    return NextResponse.json({ error: "دسترسی غیرمجاز." }, { status: 403 });
  }
  try {
    const records = await db
      .select()
      .from(updateRecords)
      .orderBy(desc(updateRecords.createdAt));
    const roadmap = await db
      .select()
      .from(roadmapItems)
      .orderBy(asc(roadmapItems.stepNumber));
    const [sec] = await db
      .select({
        lastBackupAt: securitySettings.lastBackupAt,
        vpsSpecsCpu: securitySettings.vpsSpecsCpu,
        vpsSpecsRam: securitySettings.vpsSpecsRam,
        vpsLocation: securitySettings.vpsLocation,
        resellerBrandMode: securitySettings.resellerBrandMode,
      })
      .from(securitySettings)
      .limit(1);

    return NextResponse.json({
      records,
      roadmap,
      infra: sec ?? null,
    });
  } catch (err) {
    console.error("GET /api/updates error:", err);
    return NextResponse.json({ error: "خطای سرور." }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "ابتدا وارد شوید." }, { status: 401 });
  }
  if (session.role !== "super_admin") {
    return NextResponse.json(
      { error: "فقط ادمین ارشد اجازه اجرای عملیات آپدیت و بکاپ را دارد." },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const parsed = actionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "درخواست نامعتبر." }, { status: 400 });
    }

    const { action } = parsed.data;
    const now = new Date();
    const stamp = now.toISOString().slice(0, 10);

    if (action !== "update_roadmap") {
      return NextResponse.json(
        { error: "عملیات واقعی بکاپ و استقرار در مرحلهٔ ۷ فعال می‌شود. شبیه‌سازی حذف شد." },
        { status: 501 }
      );
    }
    if (!parsed.data.roadmapId) {
      return NextResponse.json({ error: "شناسه مرحله الزامی است." }, { status: 400 });
    }
    await db.update(roadmapItems).set({
      ...(parsed.data.roadmapStatus ? { status: parsed.data.roadmapStatus } : {}),
      ...(parsed.data.roadmapNotes !== undefined ? { notes: parsed.data.roadmapNotes } : {}),
    }).where(eq(roadmapItems.id, parsed.data.roadmapId));

    const records = await db
      .select()
      .from(updateRecords)
      .orderBy(desc(updateRecords.createdAt));
    const roadmap = await db
      .select()
      .from(roadmapItems)
      .orderBy(asc(roadmapItems.stepNumber));
    return NextResponse.json({ records, roadmap });
  } catch (err) {
    console.error("POST /api/updates error:", err);
    return NextResponse.json({ error: "خطا در اجرای عملیات." }, { status: 500 });
  }
}
