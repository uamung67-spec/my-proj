import { NextResponse } from "next/server";
import { db } from "@/db";
import { securitySettings } from "@/db/schema";
import { telegramHref } from "@/lib/security";

export async function GET() {
  try {
    const [settings] = await db.select({ adminTelegramId: securitySettings.adminTelegramId, adminTelegramUsername: securitySettings.adminTelegramUsername }).from(securitySettings).limit(1);
    const value = settings?.adminTelegramId || settings?.adminTelegramUsername || "";
    return NextResponse.json({ configured: Boolean(value), value, href: telegramHref(value) }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ configured: false, value: "", href: null });
  }
}
