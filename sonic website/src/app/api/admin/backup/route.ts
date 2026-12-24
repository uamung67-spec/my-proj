import { db } from "@/db";
import {
  contactSubmissions,
  documents,
  faqs,
  mediaAssets,
  navItems,
  posts,
  processSteps,
  projectCategories,
  projects,
  serviceCategories,
  services,
  statistics,
  teamMembers,
  testimonials,
} from "@/db/schema";
import { audit } from "@/lib/audit";
import { withAdmin } from "@/lib/http";
import { clientIp } from "@/lib/request";

/** JSON export of content and requests. Accounts, sessions and files are not included. */
export const GET = withAdmin(
  async (request, { admin }) => {
    const tables = {
      documents, projectCategories, projects, serviceCategories, services, testimonials, statistics,
      processSteps, faqs, posts, teamMembers, navItems, mediaAssets, contactSubmissions,
    };
    const data: Record<string, unknown> = { exportedAt: new Date().toISOString() };
    for (const [name, table] of Object.entries(tables)) data[name] = await db.select().from(table);
    await audit(admin, "دریافت نسخه پشتیبان", "سیستم", "", "", clientIp(request));
    return new Response(JSON.stringify(data, null, 2), {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="sonic-backup-${new Date().toISOString().slice(0, 10)}.json"`,
        "Cache-Control": "private, no-store",
      },
    });
  },
  { ownerOnly: true },
);
