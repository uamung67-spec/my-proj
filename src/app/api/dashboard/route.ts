import { NextResponse } from "next/server";
import { db } from "@/db";
import { panelComparisons, nodes, resellers, clientConfigs, notifications, securityChecklistItems, brandingSettings } from "@/db/schema";
import { asc, desc, eq } from "drizzle-orm";
import { getSession } from "@/lib/auth";
import { computeResellerBalances } from "@/lib/quota-engine";
import { isAgentReady } from "@/lib/node-readiness";
import { roundGb, daysUntil } from "@/lib/utils";

export async function GET() {
  try {
    const session = await getSession();
    const [brand] = await db.select().from(brandingSettings).limit(1);
    const panels = await db.select().from(panelComparisons).orderBy(asc(panelComparisons.id));
    const allNodes = await db.select().from(nodes).orderBy(asc(nodes.id));
    const checklist = await db.select().from(securityChecklistItems);
    const passedChecks = checklist.filter((c) => c.status === "passed").length;

    const allResellers = session ? await db.select().from(resellers).orderBy(asc(resellers.id)) : [];
    const allConfigs = session ? await db.select().from(clientConfigs).orderBy(desc(clientConfigs.createdAt)) : [];
    const scopedResellers = session?.role === "reseller"
      ? allResellers.filter((r) => r.id === session.resellerId)
      : allResellers;
    const scopedConfigs = session?.role === "reseller"
      ? allConfigs.filter((c) => c.resellerId === session.resellerId)
      : allConfigs;

    let totalQuotaGb = 0, totalReservedGb = 0, totalFinalizedUsedGb = 0, totalLockedGb = 0, totalAvailableGb = 0, expiredResellerCount = 0;
    const resellerBreakdown = scopedResellers.map((r) => {
      const bal = computeResellerBalances(r);
      totalQuotaGb += bal.totalQuotaGb;
      totalReservedGb += bal.reservedQuotaGb;
      totalFinalizedUsedGb += bal.usedTrafficGb;
      totalLockedGb += bal.lockedCreditGb;
      totalAvailableGb += bal.availableGb;
      if (bal.isExpired) expiredResellerCount += 1;
      const activeUsed = scopedConfigs.filter((c) => c.resellerId === r.id && c.status === "active").reduce((a, b) => a + b.usedGb, 0);
      return {
        id: r.id, name: r.name, tenantCode: r.tenantCode, effectiveStatus: bal.effectiveStatus,
        daysLeft: daysUntil(r.expiresAt), totalQuotaGb: bal.totalQuotaGb, availableGb: bal.availableGb,
        reservedQuotaGb: bal.reservedQuotaGb, usedTrafficGb: roundGb(bal.usedTrafficGb + activeUsed),
        lockedCreditGb: bal.lockedCreditGb, utilizationPercent: bal.utilizationPercent,
        activeConfigCount: scopedConfigs.filter((c) => c.resellerId === r.id && c.status === "active").length,
      };
    });

    const recentAlerts = !session ? [] : session.role === "reseller"
      ? session.resellerId ? await db.select().from(notifications).where(eq(notifications.resellerId, session.resellerId)).orderBy(desc(notifications.createdAt)).limit(6) : []
      : await db.select().from(notifications).orderBy(desc(notifications.createdAt)).limit(6);

    const publicNodes = allNodes.map((node) => ({
      id: node.id, name: node.name, code: node.code, flagEmoji: node.flagEmoji,
      protocol: node.protocol,
      status: isAgentReady(node) ? "online" : node.engineStatus === "degraded" ? "degraded" : "offline",
      latencyMs: isAgentReady(node) ? node.latencyMs : 0,
      cpuPercent: isAgentReady(node) ? node.cpuPercent : 0,
      ramPercent: isAgentReady(node) ? node.ramPercent : 0,
      activeUsers: isAgentReady(node) ? node.activeUsers : 0,
    }));

    return NextResponse.json({
      authenticated: Boolean(session), role: session?.role ?? null, branding: brand ?? null,
      selectedPanel: panels.find((p) => p.isSelected) ?? panels[0] ?? null,
      panels, nodes: publicNodes,
      securityScore: { passed: passedChecks, total: checklist.length, percent: checklist.length ? Math.round((passedChecks / checklist.length) * 100) : 0 },
      summary: {
        totalQuotaGb: roundGb(totalQuotaGb), totalReservedGb: roundGb(totalReservedGb),
        totalFinalizedUsedGb: roundGb(totalFinalizedUsedGb), totalLockedGb: roundGb(totalLockedGb),
        totalAvailableGb: roundGb(totalAvailableGb),
        activeResellers: scopedResellers.filter((r) => computeResellerBalances(r).effectiveStatus === "active").length,
        expiredResellers: expiredResellerCount, totalResellers: scopedResellers.length,
        onlineNodes: allNodes.filter((n) => isAgentReady(n)).length, totalNodes: allNodes.length,
        activeConfigs: scopedConfigs.filter((c) => c.status === "active").length,
        sampleSubToken: session ? scopedConfigs.find((c) => c.status === "active")?.subToken ?? "" : "",
      },
      resellerBreakdown, recentAlerts,
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("GET /api/dashboard error:", error);
    return NextResponse.json({ error: "خطا در دریافت اطلاعات داشبورد." }, { status: 500 });
  }
}
