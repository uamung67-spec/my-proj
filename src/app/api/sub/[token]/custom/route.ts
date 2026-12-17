import { NextResponse } from "next/server";
import { rateLimit } from "@/lib/security";
import { buildRotatingCustomFeed, formatSubscriptionUserInfo, hashSubscriptionToken, SubscriptionFeedError } from "@/lib/subscription-feed";

export async function GET(
  _req: Request,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params;
  if (!token || token.length < 10 || token.length > 64) {
    return NextResponse.json({ error: "توکن اشتراک نامعتبر است." }, { status: 404 });
  }
  const limit = rateLimit(`sub-custom:${hashSubscriptionToken(token)}`, 60, 60_000);
  if (!limit.allowed) {
    return NextResponse.json({ error: "درخواست‌های Update بیش از حد مجاز است." }, { status: 429, headers: { "Retry-After": String(limit.retryAfterSeconds), "Cache-Control": "no-store" } });
  }
  try {
    const feed = await buildRotatingCustomFeed(token);
    const profileTitle = Buffer.from(feed.brand.name, "utf8").toString("base64");
    return new NextResponse(feed.body, {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "private, no-store, max-age=0",
        "Pragma": "no-cache",
        "Vary": "User-Agent",
        "Referrer-Policy": "no-referrer",
        "Profile-Title": `base64:${profileTitle}`,
        "Subscription-Userinfo": formatSubscriptionUserInfo({ usedGb: feed.config.usedGb, allocatedGb: feed.config.allocatedGb, expiresAt: feed.config.expiresAt }),
        "X-Sonic-Profile-Count": String(feed.profileCount),
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    if (error instanceof SubscriptionFeedError) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.status, headers: { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
    }
    console.error("Custom subscription generation failed");
    return NextResponse.json({ error: "ساخت Custom JSON اشتراک ناموفق بود." }, { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}
