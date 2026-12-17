import { NextResponse } from "next/server";
import { buildRotatingCustomFeed, SubscriptionFeedError } from "@/lib/subscription-feed";

export async function GET(
  _req: Request,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params;
  try {
    const feed = await buildRotatingCustomFeed(token);
    return NextResponse.json({
      config: feed.config,
      brand: feed.brand,
      links: feed.links,
      customJsonUrl: `/api/sub/${encodeURIComponent(token)}/custom`,
      rawSubscriptionUrl: `/api/sub/${encodeURIComponent(token)}/raw`,
      profileCount: feed.profileCount,
      addressRotation: true,
    }, { headers: { "Cache-Control": "private, no-store, max-age=0", "Referrer-Policy": "no-referrer" } });
  } catch (error) {
    if (error instanceof SubscriptionFeedError) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.status, headers: { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
    }
    console.error("Subscription page data generation failed");
    return NextResponse.json({ error: "خطای سرور." }, { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}
