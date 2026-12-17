import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";

export async function GET() {
  const session = await getSession({ allowPasswordChange: true });
  return NextResponse.json({ user: session }, { headers: { "Cache-Control": "no-store" } });
}
