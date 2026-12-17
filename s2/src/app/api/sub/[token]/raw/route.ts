import { NextResponse } from "next/server";
import { rateLimit } from "@/lib/security";
import { buildRotatingCustomFeed, formatSubscriptionUserInfo, hashSubscriptionToken, SubscriptionFeedError } from "@/lib/subscription-feed";

export async function GET(
  _req: Request,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params;
  if (!token || token.length < 10 || token.length > 64) return new NextResponse("", { status: 404 });
  const limit = rateLimit(`sub-raw:${hashSubscriptionToken(token)}`, 60, 60_000);
  if (!limit.allowed) return new NextResponse("Rate limited", { status: 429, headers: { "Retry-After": String(limit.retryAfterSeconds), "Cache-Control": "no-store" } });
  try {
    const feed = await buildRotatingCustomFeed(token);
    const content = Buffer.from(feed.links.map((link) => link.uri).join("\n"), "utf8").toString("base64");
    const profileTitle = Buffer.from(feed.brand.name, "utf8").toString("base64");
    return new NextResponse(content, {
      status: 200,
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "private, no-store, max-age=0",
        "Pragma": "no-cache",
        "Vary": "User-Agent",
        "Referrer-Policy": "no-referrer",
        "Subscription-Userinfo": formatSubscriptionUserInfo({ usedGb: feed.config.usedGb, allocatedGb: feed.config.allocatedGb, expiresAt: feed.config.expiresAt }),
        "Profile-Title": `base64:${profileTitle}`,
        "Profile-Update-Interval": "12",
      },
    });
  } catch (error) {
    if (error instanceof SubscriptionFeedError) return new NextResponse(error.message, { status: error.status, headers: { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
    console.error("Raw subscription generation failed");
    return new NextResponse("", { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}
