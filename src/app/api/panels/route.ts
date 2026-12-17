import { NextResponse } from "next/server";
import { db } from "@/db";
import { panelComparisons } from "@/db/schema";
import { asc } from "drizzle-orm";

export async function GET() {
  try {
    const rows = await db
      .select()
      .from(panelComparisons)
      .orderBy(asc(panelComparisons.id));
    return NextResponse.json({ panels: rows });
  } catch (err) {
    console.error("GET /api/panels error:", err);
    return NextResponse.json(
      { error: "خطا در دریافت لیست مقایسه پنل‌ها." },
      { status: 500 }
    );
  }
}
