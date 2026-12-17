import { randomUUID } from "node:crypto";
import { z } from "zod";
import { and, asc, eq, gt, ilike, inArray, isNull, lte, ne, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { clientConfigs, configNodeAssignments, nodes, notifications } from "@/db/schema";
import { isAgentReady, isManagedTransport } from "@/lib/node-readiness";
import { finishRevocation, type ConfigRecord, type QuotaTx } from "@/lib/quota-engine";
import { roundGb } from "@/lib/utils";

const LEASE_MS = 90_000;
const BATCH_SIZE = 48;
const GB = 1024 ** 3;
const MAX_COUNTER = Math.floor(Number.MAX_SAFE_INTEGER / 4);
const assignment = configNodeAssignments;
const config = clientConfigs;

export const coreEpochSchema = z.string().regex(/^[a-f0-9]{32}$/).refine((v) => /[1-9a-f]/.test(v));
const command = z.object({ configId: z.number().int().positive().max(2147483647), commandId: z.string().uuid() });
const emailPattern = /^sonic-[0-9a-f-]{36}@client$/;
const counts = { uplinkBytes: z.number().int().min(0).max(MAX_COUNTER), downlinkBytes: z.number().int().min(0).max(MAX_COUNTER) };
const failureCode = z.enum(["CORE_REJECTED", "CORE_UNAVAILABLE", "IDENTITY_MISMATCH", "STATS_UNAVAILABLE"]);
export const nodeReportSchema = z.object({
  coreEpoch: coreEpochSchema,
  added: z.array(command.extend({ email: z.string().regex(emailPattern) })).max(BATCH_SIZE).default([]),
  failedAdd: z.array(command.extend({ reason: failureCode })).max(BATCH_SIZE).default([]),
  removed: z.array(command.extend(counts)).max(BATCH_SIZE).default([]),
  failedRemove: z.array(command.extend({ reason: failureCode })).max(BATCH_SIZE).default([]),
  traffic: z.array(z.object({ email: z.string().regex(emailPattern), ...counts })).max(200).default([]),
}).strict();

type NodeReport = z.infer<typeof nodeReportSchema>;
type Assignment = typeof assignment.$inferSelect;
type NodeRow = typeof nodes.$inferSelect;
type Identity = { id: number; credentialHash: string };

function matchesLocation(row: ConfigRecord, node: NodeRow, now: Date) {
  return row.status === "active" && row.expiresAt > now && /^VLESS(?:\s|$)/i.test(row.protocol)
    && (row.allLocations || row.nodeId === node.id)
    && isManagedTransport(node.transportMode)
    && (!row.transportPreference || row.transportPreference === node.transportMode);
}

function mustRemove(row: ConfigRecord, work?: Assignment) {
  return Boolean(work?.mayBeInstalled && work.provisionStatus !== "removed")
    && ["revoking", "terminated", "expired_settled"].includes(row.status);
}

async function lockAgentNode(tx: QuotaTx, identity: Identity, coreEpoch: string) {
  // Keep this epoch/credential stable until the commands in this transaction are recorded.
  const [node] = await tx.select().from(nodes).where(and(eq(nodes.id, identity.id), eq(nodes.agentTokenHash, identity.credentialHash))).for("share");
  if (!node || node.agentCoreEpoch !== coreEpoch || !isAgentReady(node)) return null;
  return node;
}

export async function leaseNodeCommands(identity: Identity, coreEpoch: string) {
  return db.transaction(async (tx) => {
    const node = await lockAgentNode(tx, identity, coreEpoch);
    if (!node) return null;
    const now = new Date();
    const due = or(isNull(assignment.nextAttemptAt), lte(assignment.nextAttemptAt, now));
    const addable = and(
      eq(config.status, "active"), gt(config.expiresAt, now), ilike(config.protocol, "vless%"),
      or(eq(config.allLocations, true), eq(config.nodeId, node.id)),
      or(isNull(config.transportPreference), eq(config.transportPreference, node.transportMode)),
      or(
        and(isNull(assignment.id), eq(config.managedLifecycle, true)),
        and(inArray(assignment.provisionStatus, ["pending", "provisioning", "failed"]), due),
        and(eq(assignment.provisionStatus, "provisioned"), sql`${assignment.verifiedEpoch} is distinct from ${coreEpoch}`),
      ),
    );
    const removable = and(
      inArray(config.status, ["revoking", "terminated", "expired_settled"]),
      ne(assignment.provisionStatus, "removed"), eq(assignment.mayBeInstalled, true), due,
    );
    const candidates = await tx.select({ id: config.id }).from(config)
      .leftJoin(assignment, and(eq(assignment.configId, config.id), eq(assignment.nodeId, node.id)))
      .where(or(addable, removable))
      .orderBy(sql`case when ${config.status} = 'active' then 1 else 0 end`, asc(config.id)).limit(BATCH_SIZE);
    const add: Array<{ configId: number; commandId: string; uuid: string; email: string; flow: string }> = [];
    const remove: Array<{ configId: number; commandId: string; email: string }> = [];
    if (candidates.length) {
      const locked = await tx.select().from(config).where(inArray(config.id, candidates.map((c) => c.id)))
        .orderBy(asc(config.id)).for("update", { skipLocked: true });
      for (const row of locked) {
        const [work] = await tx.select().from(assignment).where(and(eq(assignment.configId, row.id), eq(assignment.nodeId, node.id)));
        const newEpoch = work?.provisionStatus === "provisioned" && work.verifiedEpoch !== coreEpoch;
        if (work?.nextAttemptAt && work.nextAttemptAt > now && !newEpoch) continue;
        const commandId = randomUUID();
        const nextAttemptAt = new Date(now.getTime() + LEASE_MS);
        if (work && mustRemove(row, work)) {
          await tx.update(assignment).set({ provisionStatus: "removal_pending", commandId, nextAttemptAt, attempts: work.attempts + 1 })
            .where(eq(assignment.id, work.id));
          remove.push({ configId: row.id, commandId, email: work.xrayEmail });
        } else if (matchesLocation(row, node, now) && (!work ? row.managedLifecycle : newEpoch || ["pending", "provisioning", "failed"].includes(work.provisionStatus))) {
          const email = work?.xrayEmail || row.xrayEmail || `sonic-${row.uuid}@client`;
          const fields = { provisionStatus: "provisioning", commandId, nextAttemptAt, mayBeInstalled: true, attempts: (work?.attempts ?? 0) + 1 };
          if (work) await tx.update(assignment).set(fields).where(eq(assignment.id, work.id));
          else await tx.insert(assignment).values({ configId: row.id, nodeId: node.id, xrayEmail: email, ...fields });
          add.push({ configId: row.id, commandId, uuid: row.uuid, email, flow: node.transportMode === "reality" ? "xtls-rprx-vision" : "" });
        }
      }
    }
    return { nodeId: node.id, inboundTag: node.xrayInboundTag, inboundPort: node.port, coreEpoch, add, remove };
  });
}

function reasonLabel(reason: z.infer<typeof failureCode>): string {
  switch (reason) {
    case "IDENTITY_MISMATCH": return "شناسهٔ کاربر روی نود با تنظیمات پنل هم‌خوان نیست.";
    case "STATS_UNAVAILABLE": return "آخرین آمار مصرف هنوز از هسته دریافت نشده است.";
    case "CORE_UNAVAILABLE": return "پاسخ قابل تأیید از هسته دریافت نشد.";
    default: return "هسته اعمال تغییر را تأیید نکرد؛ تلاش مجدد در صف است.";
  }
}

function counterDelta(work: Assignment, coreEpoch: string, counters: { uplinkBytes: number; downlinkBytes: number }) {
  const previousUp = work.counterEpoch === coreEpoch ? work.lastUplinkBytes : 0;
  const previousDown = work.counterEpoch === coreEpoch ? work.lastDownlinkBytes : 0;
  const lastUplinkBytes = Math.max(previousUp, counters.uplinkBytes);
  const lastDownlinkBytes = Math.max(previousDown, counters.downlinkBytes);
  return { lastUplinkBytes, lastDownlinkBytes, counterEpoch: coreEpoch, delta: (lastUplinkBytes - previousUp) + (lastDownlinkBytes - previousDown) };
}

export async function acceptNodeReport(identity: Identity, report: NodeReport) {
  return db.transaction(async (tx) => {
    const node = await lockAgentNode(tx, identity, report.coreEpoch);
    if (!node) return null;
    const now = new Date();
    const ids = [...report.added, ...report.failedAdd, ...report.removed, ...report.failedRemove].map((c) => c.configId);
    if (report.traffic.length) {
      const owned = await tx.select({ id: assignment.configId }).from(assignment).where(and(
        eq(assignment.nodeId, node.id), inArray(assignment.xrayEmail, report.traffic.map((t) => t.email)),
      ));
      ids.push(...owned.map((r) => r.id));
    }
    if (!ids.length) return { applied: 0, finalized: 0 };
    const workScope = and(eq(assignment.nodeId, node.id), inArray(assignment.configId, [...new Set(ids)]));
    // Only a row already assigned to this Agent can receive reports. Lock configs before assignments.
    const allowed = await tx.select({ id: assignment.configId }).from(assignment).where(workScope);
    if (!allowed.length) return { applied: 0, finalized: 0 };
    const locked = await tx.select().from(config).where(inArray(config.id, allowed.map((a) => a.id))).orderBy(asc(config.id)).for("update");
    const assignments = new Map((await tx.select().from(assignment).where(workScope)).map((a) => [a.configId, a]));
    const added = new Map(report.added.map((r) => [r.configId, r]));
    const failedAdd = new Map(report.failedAdd.map((r) => [r.configId, r]));
    const removed = new Map(report.removed.map((r) => [r.configId, r]));
    const failedRemove = new Map(report.failedRemove.map((r) => [r.configId, r]));
    const samples = new Map(report.traffic.map((r) => [r.email, r]));
    const possibleFinalizations: ConfigRecord[] = [];
    let applied = 0;
    let acceptedTrafficBytes = 0;
    for (let cfg of locked) {
      const work = assignments.get(cfg.id);
      if (!work) continue;
      let patch: Partial<typeof assignment.$inferInsert> = {};
      const provision = added.get(cfg.id);
      const removal = removed.get(cfg.id);
      const desireAdd = work.provisionStatus === "provisioning" && matchesLocation(cfg, node, now);
      const desireRemove = work.provisionStatus === "removal_pending" && mustRemove(cfg, work);
      const addedNow = Boolean(desireAdd && provision?.commandId === work.commandId && provision.email === work.xrayEmail);
      const removedNow = Boolean(desireRemove && removal?.commandId === work.commandId);
      const failure = desireRemove ? failedRemove.get(cfg.id) : desireAdd ? failedAdd.get(cfg.id) : undefined;
      const failedNow = !addedNow && !removedNow && failure?.commandId === work.commandId && Boolean(failure);
      if (addedNow) {
        patch = { provisionStatus: "provisioned", verifiedEpoch: report.coreEpoch, provisionedAt: now, commandId: null, nextAttemptAt: null, attempts: 0, lastError: "" };
      } else if (removedNow) {
        patch = { provisionStatus: "removed", mayBeInstalled: false, commandId: null, nextAttemptAt: null, attempts: 0, lastError: "" };
      } else if (failedNow && failure) {
        patch = {
          provisionStatus: desireRemove ? "removal_pending" : "failed", commandId: null,
          lastError: reasonLabel(failure.reason), nextAttemptAt: new Date(now.getTime() + 1000 * Math.min(300, 15 * 2 ** Math.min(work.attempts, 5))),
        };
        if (!work.lastError) await tx.insert(notifications).values({
          resellerId: cfg.resellerId, targetRole: "all", severity: "warning",
          title: desireRemove ? "قطع کانفیگ در انتظار همگام‌سازی" : "خطا در فعال‌سازی کانفیگ",
          message: `«${cfg.remark}» · نود ${node.code}: ${patch.lastError} حجم فعلاً رزرو است.`,
        });
      }
      const canMeasure = (cfg.status === "active" || cfg.status === "revoking") && work.mayBeInstalled
        && (addedNow || removedNow || (work.provisionStatus === "provisioned" && work.verifiedEpoch === report.coreEpoch) || (desireRemove && work.verifiedEpoch === report.coreEpoch));
      const counters = removedNow ? removal : samples.get(work.xrayEmail);
      if (canMeasure && counters) {
        const { delta, ...countersPatch } = counterDelta(work, report.coreEpoch, counters);
        patch = { ...patch, ...countersPatch };
        // Older rows have aggregate counters, without a per-node baseline. Keep that total and establish a new baseline.
        const credit = !cfg.managedLifecycle && !work.counterEpoch && cfg.xrayAccumulatedBytes > 0 && !removedNow ? 0 : delta;
        if (credit > 0) {
          acceptedTrafficBytes += credit;
          const bytes = Math.min(Number.MAX_SAFE_INTEGER, Math.max(0, cfg.xrayAccumulatedBytes) + credit);
          [cfg] = await tx.update(config).set({
            xrayAccumulatedBytes: bytes, usedGb: Math.min(cfg.allocatedGb, Math.max(cfg.usedGb, roundGb(bytes / GB))),
            firstConnectedAt: cfg.firstConnectedAt ?? now,
          }).where(eq(config.id, cfg.id)).returning();
        }
      }
      if (!Object.keys(patch).length) continue;
      await tx.update(assignment).set(patch).where(eq(assignment.id, work.id));
      if (addedNow || failedNow || removedNow) applied++;
      if (addedNow) {
        await tx.update(config).set({ engineProvisionStatus: "provisioned", engineProvisionedAt: cfg.engineProvisionedAt ?? now, engineProvisionError: "" }).where(eq(config.id, cfg.id));
      } else if (failedNow && desireAdd && cfg.engineProvisionStatus !== "provisioned") {
        await tx.update(config).set({ engineProvisionStatus: "failed", engineProvisionError: patch.lastError ?? "" }).where(eq(config.id, cfg.id));
      }
      if (removedNow && cfg.status === "revoking") possibleFinalizations.push(cfg);
    }
    // All config locks are already held. Order account locks consistently across node batches.
    let finalized = 0;
    for (const cfg of possibleFinalizations.sort((a, b) => a.resellerId - b.resellerId || a.id - b.id)) {
      const result = await finishRevocation(tx, cfg);
      if (result.status !== "revoking") finalized++;
    }
    const [userCount] = await tx.select({ value: sql<number>`count(*)::int` })
      .from(assignment).where(and(
        eq(assignment.nodeId, node.id),
        eq(assignment.provisionStatus, "provisioned"),
        eq(assignment.verifiedEpoch, report.coreEpoch),
      ));
    await tx.update(nodes).set({
      activeUsers: userCount?.value ?? 0,
      ...(acceptedTrafficBytes > 0 ? {
        bandwidthUsedGb: sql`${nodes.bandwidthUsedGb} + ${acceptedTrafficBytes / GB}`,
      } : {}),
    }).where(eq(nodes.id, node.id));
    return { applied, finalized };
  });
}
