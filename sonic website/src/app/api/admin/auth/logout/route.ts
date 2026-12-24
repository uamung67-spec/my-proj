import { destroySession } from "@/lib/auth/session";
import { fail, handleError } from "@/lib/http";
import { isSameOrigin } from "@/lib/request";

export async function POST(request: Request) {
  try {
    if (!isSameOrigin(request)) return fail("درخواست از مبدأ نامعتبر.", 403);
    await destroySession(request);
    return Response.json({ ok: true });
  } catch (error) {
    return handleError(error);
  }
}
