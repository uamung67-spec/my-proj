import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { brandingSettings } from "@/db/schema";
import { eq } from "drizzle-orm";
import { getSession } from "@/lib/auth";
import { safeUrlSchema, hostnameSchema } from "@/lib/security";

const brandingUpdateSchema = z.object({
  brandName: z.string().trim().min(2).max(60),
  brandTagline: z.string().min(2).max(160),
  logoUrl: safeUrlSchema.optional().default(""),
  logoGlyph: z.string().max(40).optional().default("shield"),
  primaryColor: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  secondaryColor: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  accentColor: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  subDomain: hostnameSchema.refine((v) => v.length > 0, { message: "دامنه ساب الزامی است." }),
  subPageTitle: z.string().min(2).max(120),
  subWelcomeText: z.string().min(2).max(500),
  remarkPrefix: z.string().min(2).max(40),
  supportTelegram: z.string().max(80).optional().default(""),
});

export async function GET() {
  try {
    const [brand] = await db.select().from(brandingSettings).limit(1);
    return NextResponse.json({
      branding: brand ?? {
        id: 1,
        brandName: "هسته‌پنل",
        brandTagline: "مدیریت یکپارچه مولتی‌لوکیشن و اجاره زیرفروشنده",
        logoUrl: "",
        logoGlyph: "shield",
        primaryColor: "#6366F1",
        secondaryColor: "#06B6D4",
        accentColor: "#10B981",
        subDomain: "sub.hastepanel.example",
        subPageTitle: "پورتال اشتراک هوشمند هسته‌پنل",
        subWelcomeText: "لینک اشتراک اختصاصی شما آماده است.",
        remarkPrefix: "HastePanel",
        supportTelegram: "@HasteSupport",
      },
    });
  } catch (err) {
    console.error("GET /api/branding error:", err);
    return NextResponse.json({ error: "خطا در خواندن برند." }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "ابتدا وارد شوید." }, { status: 401 });
  }
  if (session.role !== "super_admin") {
    return NextResponse.json(
      { error: "فقط ادمین ارشد اجازه تغییر برند مرکزی را دارد." },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const parsed = brandingUpdateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "اطلاعات برند معتبر نیست.", details: parsed.error.issues },
        { status: 400 }
      );
    }

    const [existing] = await db.select().from(brandingSettings).limit(1);
    if (!existing) {
      const [inserted] = await db
        .insert(brandingSettings)
        .values({ ...parsed.data, updatedAt: new Date() })
        .returning();
      return NextResponse.json({ branding: inserted });
    }

    const [updated] = await db
      .update(brandingSettings)
      .set({ ...parsed.data, updatedAt: new Date() })
      .where(eq(brandingSettings.id, existing.id))
      .returning();

    return NextResponse.json({ branding: updated });
  } catch (err) {
    console.error("PATCH /api/branding error:", err);
    return NextResponse.json({ error: "خطا در ذخیره تنظیمات برند." }, { status: 500 });
  }
}
