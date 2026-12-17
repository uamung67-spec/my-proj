import { NextResponse } from "next/server";
import { deleteSessionByCookie, SESSION_COOKIE_NAME } from "@/lib/auth";

export async function POST() {
  try {
    await deleteSessionByCookie();
    const res = NextResponse.json({ ok: true });
    res.cookies.delete(SESSION_COOKIE_NAME);
    return res;
  } catch (err) {
    console.error("Logout error:", err);
    return NextResponse.json({ ok: true });
  }
}
