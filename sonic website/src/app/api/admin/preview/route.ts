import { cookies } from "next/headers";
import { cookieOptions, getCurrentAdmin, PREVIEW_COOKIE } from "@/lib/auth/session";
import { fail } from "@/lib/http";

/** Toggles preview mode (drafts visible to the signed-in admin) and redirects to a site path. */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const requested = params.get("path") ?? "/";
  const path = /^\/(?![/\\])[^\s]*$/.test(requested) ? requested : "/";
  const jar = await cookies();
  if (params.get("exit")) {
    jar.set(PREVIEW_COOKIE, "", cookieOptions(request, 0));
  } else {
    if (!(await getCurrentAdmin())) return fail("ابتدا وارد پنل شوید.", 401);
    jar.set(PREVIEW_COOKIE, "1", cookieOptions(request, 3600));
  }
  let location = "/";
  try {
    location = encodeURI(decodeURI(path));
  } catch {
    // Malformed percent-encoding: fall back to the home page.
  }
  return new Response(null, { status: 303, headers: { Location: location } });
}
