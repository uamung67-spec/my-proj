import crypto from "node:crypto";
import { and, asc, eq, ne } from "drizzle-orm";
import { db } from "@/db";
import {
  brandingSettings, clientConfigs, configNodeAssignments, configOperationRequests,
  nodes, notifications, quotaTransactions, resellers, users,
} from "@/db/schema";
import { buildConfigRemark, roundGb } from "@/lib/utils";
import { isManagedTransport, transportOptions } from "@/lib/node-readiness";

export type QuotaTx = Parameters<Parameters<typeof db.transaction>[0]>[0];
export type ConfigRecord = typeof clientConfigs.$inferSelect;
type ResellerRecord = typeof resellers.$inferSelect;
type Actor = {
  actorUserId: number;
  actorName: string;
  actorRole: "super_admin" | "reseller";
  actorResellerId: number | null;
};
type MutationAction = "create" | "terminate" | "expire_settle";

/** Reserved volume includes configs waiting for a confirmed node revocation. */
export function computeResellerBalances(r: {
  totalQuotaGb: number;
  reservedQuotaGb: number;
  usedTrafficGb: number;
  lockedCreditGb: number;
  unlimitedQuota?: boolean;
  expiresAt: Date | string;
  status: string;
}) {
  const isUnlimited = Boolean(r.unlimitedQuota);
  const total = isUnlimited ? 0 : roundGb(r.totalQuotaGb);
  const reserved = roundGb(r.reservedQuotaGb);
  const finalizedUsed = roundGb(r.usedTrafficGb);
  const locked = roundGb(r.lockedCreditGb);
  const available = isUnlimited ? 0 : roundGb(Math.max(0, total - reserved - finalizedUsed - locked));
  const isExpired = !isUnlimited && (r.status === "expired" || new Date(r.expiresAt).getTime() <= Date.now());
  const isSuspended = r.status === "suspended";
  return {
    isUnlimited,
    totalQuotaGb: total,
    reservedQuotaGb: reserved,
    usedTrafficGb: finalizedUsed,
    lockedCreditGb: locked,
    availableGb: available,
    isExpired,
    isSuspended,
    effectiveStatus: isSuspended ? "suspended" : isExpired ? "expired" : "active",
    utilizationPercent: total > 0 ? Math.min(100, Math.round(((reserved + finalizedUsed + locked) / total) * 100)) : 0,
  };
}

export class QuotaError extends Error {
  constructor(message: string, public status = 400, public code = "QUOTA_ERROR") {
    super(message);
  }
}

export function readRequestId(req: Request, bodyId?: unknown): string | undefined {
  const header = req.headers.get("Idempotency-Key");
  if (bodyId !== undefined && header !== null && bodyId !== header) {
    throw new QuotaError("شناسهٔ درخواست در سربرگ و بدنه باید یکسان باشد.", 400, "INVALID_REQUEST_ID");
  }
  const id = header ?? bodyId;
  if (id === undefined) return undefined; // compatibility for existing API clients
  if (typeof id !== "string" || !/^[A-Za-z0-9_-]{8,96}$/.test(id)) {
    throw new QuotaError("شناسهٔ درخواست معتبر نیست.", 400, "INVALID_REQUEST_ID");
  }
  return id;
}

function requestWhere(actorUserId: number, action: MutationAction, requestId: string) {
  return and(eq(configOperationRequests.actorUserId, actorUserId), eq(configOperationRequests.action, action), eq(configOperationRequests.requestId, requestId));
}

async function claimRequest(tx: QuotaTx, actor: Actor, action: MutationAction, requestId: string | undefined, payload: unknown[]) {
  if (!requestId) return null;
  const fingerprint = crypto.createHash("sha256").update(JSON.stringify(payload)).digest("hex");
  const [inserted] = await tx.insert(configOperationRequests)
    .values({ actorUserId: actor.actorUserId, action, requestId, fingerprint })
    .onConflictDoNothing({ target: [configOperationRequests.actorUserId, configOperationRequests.action, configOperationRequests.requestId] })
    .returning({ id: configOperationRequests.id });
  if (inserted) return null;
  const [previous] = await tx.select().from(configOperationRequests).where(requestWhere(actor.actorUserId, action, requestId));
  if (!previous || previous.fingerprint !== fingerprint) {
    throw new QuotaError("این شناسه قبلاً برای درخواست دیگری استفاده شده است.", 409, "IDEMPOTENCY_CONFLICT");
  }
  if (!previous.configId) throw new QuotaError("کانفیگ این درخواست دیگر در دسترس نیست.", 410, "REQUEST_RESULT_GONE");
  return previous.configId;
}

async function completeRequest(tx: QuotaTx, actor: Actor, action: MutationAction, requestId: string | undefined, configId: number) {
  if (requestId) await tx.update(configOperationRequests).set({ configId }).where(requestWhere(actor.actorUserId, action, requestId));
}

function assertConfigOwner(actor: Actor, config: ConfigRecord) {
  if (actor.actorRole === "reseller" && actor.actorResellerId !== config.resellerId) {
    throw new QuotaError("شما به این کانفیگ دسترسی ندارید.", 403, "FORBIDDEN");
  }
}

async function ensureDirectTenant(tx: QuotaTx, actorUserId: number): Promise<number> {
  const [admin] = await tx.select({ email: users.email }).from(users)
    .where(and(eq(users.id, actorUserId), eq(users.role, "super_admin"), eq(users.isActive, true)));
  if (!admin) throw new QuotaError("مالک ادمین معتبر نیست.", 403, "FORBIDDEN");
  await tx.insert(resellers).values({
    userId: actorUserId, tenantCode: `TEN-SONIC-DIRECT-${actorUserId}`, name: "Sonic Direct",
    email: admin.email, isAdminOwned: true, unlimitedQuota: true, totalQuotaGb: 0,
    expiresAt: new Date("2999-12-31T00:00:00.000Z"),
  }).onConflictDoNothing({ target: resellers.userId });
  const [owner] = await tx.select({ id: resellers.id, isAdminOwned: resellers.isAdminOwned })
    .from(resellers).where(eq(resellers.userId, actorUserId));
  if (!owner?.isAdminOwned) throw new QuotaError("مالک مستقیم به‌درستی پیکربندی نشده است.", 409, "DIRECT_OWNER_UNAVAILABLE");
  return owner.id;
}

export async function createClientConfigTransactional(params: Actor & {
  requestId?: string;
  resellerId?: number;
  nodeId: number | null;
  allLocations: boolean;
  clientName: string;
  customRemark: string;
  protocol: string;
  allocatedGb: number;
  durationDays: number;
  priceToman: number;
}) {
  const alloc = roundGb(params.allocatedGb);
  const name = params.clientName.trim();
  const customRemark = params.customRemark.trim();
  const protocol = transportOptions.find((p) => p.value === params.protocol);
  if (!protocol) throw new QuotaError("این پروتکل هنوز پشتیبانی نمی‌شود.", 400, "UNSUPPORTED_PROTOCOL");
  if (alloc <= 0) throw new QuotaError("حجم کانفیگ باید بزرگ‌تر از صفر باشد.", 400, "INVALID_QUOTA");
  if (!params.allLocations && !params.nodeId) throw new QuotaError("برای کانفیگ تک‌لوکیشنی، انتخاب نود الزامی است.", 400, "NODE_REQUIRED");
  const targetId = params.actorRole === "reseller" ? params.actorResellerId : params.resellerId ?? null;
  if (params.actorRole === "reseller" && !targetId) throw new QuotaError("حساب فروشنده یافت نشد.", 403, "FORBIDDEN");
  if (params.actorRole === "reseller" && params.resellerId !== undefined && params.resellerId !== targetId) {
    throw new QuotaError("تنها می‌توانید برای حساب خود کانفیگ بسازید.", 403, "FORBIDDEN");
  }

  return db.transaction(async (tx) => {
    const previousId = await claimRequest(tx, params, "create", params.requestId, [
      targetId, params.allLocations ? null : params.nodeId, params.allLocations, name, customRemark,
      protocol.value, alloc, params.durationDays, params.priceToman,
    ]);
    if (previousId) {
      const [config] = await tx.select().from(clientConfigs).where(eq(clientConfigs.id, previousId));
      if (!config) throw new QuotaError("نتیجهٔ درخواست دیگر موجود نیست.", 410, "REQUEST_RESULT_GONE");
      assertConfigOwner(params, config);
      const [owner] = await tx.select().from(resellers).where(eq(resellers.id, config.resellerId));
      return { config, balances: computeResellerBalances(owner), replayed: true };
    }
    const resellerId = targetId ?? await ensureDirectTenant(tx, params.actorUserId);
    const [reseller] = await tx.select().from(resellers).where(eq(resellers.id, resellerId)).for("update");
    if (!reseller) throw new QuotaError("مالک کانفیگ یافت نشد.", 404, "NOT_FOUND");
    if (reseller.isAdminOwned && (params.actorRole !== "super_admin" || reseller.userId !== params.actorUserId)) {
      throw new QuotaError("به حساب فروش مستقیم این ادمین دسترسی ندارید.", 403, "FORBIDDEN");
    }
    const bal = computeResellerBalances(reseller);
    if (bal.isSuspended) throw new QuotaError("حساب فروشنده تعلیق شده و ساخت کانفیگ مجاز نیست.", 403, "RESELLER_SUSPENDED");
    if (bal.isExpired) throw new QuotaError("مهلت حساب فروشنده تمام شده است. کانفیگ‌های قبلی بدون تغییر باقی می‌مانند.", 403, "RESELLER_EXPIRED");
    if (!bal.isUnlimited && alloc > bal.availableGb) {
      throw new QuotaError(`موجودی قابل رزرو ${bal.availableGb} GB است. کانفیگ‌های قبلی بدون تغییر باقی می‌مانند.`, 400, "INSUFFICIENT_QUOTA");
    }

    const locations = await tx.select({ id: nodes.id, code: nodes.code, mode: nodes.transportMode }).from(nodes)
      .where(params.allLocations ? undefined : eq(nodes.id, params.nodeId!)).orderBy(asc(nodes.id)).for("key share");
    if (!params.allLocations && !locations.length) throw new QuotaError("نود انتخاب‌شده وجود ندارد.", 404, "NODE_NOT_FOUND");
    const targets = locations.filter((n) => isManagedTransport(n.mode) && (protocol.mode === null || n.mode === protocol.mode));
    if (!targets.length) throw new QuotaError("نود سازگار با پروتکل انتخاب‌شده وجود ندارد. حجمی رزرو نشد.", 409, "NO_COMPATIBLE_NODE");
    const [brand] = await tx.select({ prefix: brandingSettings.remarkPrefix }).from(brandingSettings).limit(1);
    const remark = buildConfigRemark(reseller.customRemarkPrefix?.trim() || brand?.prefix || "Sonic", params.allLocations ? "ALL-LOC" : targets[0].code, customRemark || name);
    const startsAt = new Date();
    const uuid = crypto.randomUUID();
    const xrayEmail = `sonic-${crypto.randomUUID()}@client`; // Stats label is not the login credential.
    const [config] = await tx.insert(clientConfigs).values({
      resellerId, nodeId: params.allLocations ? null : targets[0].id, allLocations: params.allLocations,
      clientName: name, remark, customRemark, uuid, subToken: crypto.randomBytes(24).toString("base64url"),
      protocol: protocol.value, transportPreference: protocol.mode, managedLifecycle: true,
      allocatedGb: alloc, priceToman: params.priceToman, durationDays: params.durationDays,
      startsAt, expiresAt: new Date(startsAt.getTime() + params.durationDays * 86_400_000), xrayEmail,
    }).returning();
    await tx.insert(configNodeAssignments).values(targets.map((node) => ({
      configId: config.id, nodeId: node.id, xrayEmail, mayBeInstalled: false,
    })));
    const [updatedOwner] = await tx.update(resellers)
      .set({ reservedQuotaGb: roundGb(reseller.reservedQuotaGb + alloc), updatedAt: startsAt })
      .where(eq(resellers.id, resellerId)).returning();
    const balances = computeResellerBalances(updatedOwner);
    await tx.insert(quotaTransactions).values({
      resellerId, configId: config.id, type: "config_reserve", amountGb: -alloc,
      balanceAfterAvailableGb: balances.availableGb, lockedAfterGb: balances.lockedCreditGb,
      description: `رزرو ${alloc} GB برای کانفیگ «${remark}»`, actorName: params.actorName,
    });
    if (!balances.isUnlimited && balances.utilizationPercent >= reseller.warningThresholdPercent) {
      const exhausted = balances.availableGb <= 0;
      await tx.insert(notifications).values({
        resellerId, targetRole: "all", severity: exhausted ? "critical" : "warning",
        title: exhausted ? "اتمام موجودی فروشنده" : "نزدیک‌شدن به سقف سهمیه",
        message: `موجودی قابل رزرو ${balances.availableGb} GB است. کانفیگ‌های فعال بدون تغییر باقی می‌مانند.`,
      });
    }
    await completeRequest(tx, params, "create", params.requestId, config.id);
    return { config, balances, replayed: false };
  });
}

/** Caller holds the config row lock. No external I/O takes place in this transaction. */
export async function finishRevocation(tx: QuotaTx, cfg: ConfigRecord) {
  if (cfg.status !== "revoking") return cfg;
  const [outstanding] = await tx.select({ id: configNodeAssignments.id }).from(configNodeAssignments)
    .where(and(eq(configNodeAssignments.configId, cfg.id), ne(configNodeAssignments.provisionStatus, "removed"))).limit(1);
  if (outstanding) return cfg;
  const [owner] = await tx.select().from(resellers).where(eq(resellers.id, cfg.resellerId)).for("update");
  if (!owner) throw new QuotaError("مالک کانفیگ یافت نشد.", 404, "NOT_FOUND");
  const locked = computeResellerBalances(owner).isExpired;
  const consumed = roundGb(Math.min(cfg.allocatedGb, Math.max(0, cfg.usedGb)));
  const refund = roundGb(Math.max(0, cfg.allocatedGb - consumed));
  const now = new Date();
  const expired = cfg.revocationMode === "expire_settle";
  const [updatedOwner] = await tx.update(resellers).set({
    reservedQuotaGb: roundGb(Math.max(0, owner.reservedQuotaGb - cfg.allocatedGb)),
    usedTrafficGb: roundGb(owner.usedTrafficGb + consumed),
    lockedCreditGb: roundGb(owner.lockedCreditGb + (locked ? refund : 0)),
    updatedAt: now,
  }).where(eq(resellers.id, owner.id)).returning();
  const [updated] = await tx.update(clientConfigs).set({
    status: expired ? "expired_settled" : "terminated", engineProvisionStatus: "revoked",
    engineProvisionError: "", refundedGb: refund, refundLocked: locked,
    terminatedAt: expired ? null : now, settledAt: now,
  }).where(eq(clientConfigs.id, cfg.id)).returning();
  const balance = computeResellerBalances(updatedOwner);
  await tx.insert(quotaTransactions).values({
    resellerId: owner.id, configId: cfg.id,
    type: locked ? "locked_refund" : expired ? "config_expiry_refund" : "config_terminate_refund",
    amountGb: refund, isLocked: locked, balanceAfterAvailableGb: balance.availableGb,
    lockedAfterGb: balance.lockedCreditGb, actorName: cfg.revocationActorName || "سامانه",
    description: `تسویهٔ «${cfg.remark}» پس از تأیید حذف از نودها: ${consumed} GB مصرف، ${refund} GB برگشتی${locked ? " (قفل‌شده)" : ""}.`,
  });
  await tx.insert(notifications).values({
    resellerId: owner.id, targetRole: "all", severity: locked ? "warning" : "success",
    title: locked ? "تسویه شد؛ حجم برگشتی قفل شد" : "تسویهٔ کانفیگ انجام شد",
    message: `«${cfg.remark}» تسویه شد. ${refund} GB ${locked ? "تا تمدید قفل شد." : "به موجودی برگشت."}`,
  });
  return updated;
}

export async function settleClientConfigTransactional(params: Actor & {
  configId: number;
  requestId?: string;
  mode: "terminate" | "expire_settle";
}) {
  return db.transaction(async (tx) => {
    const previousId = await claimRequest(tx, params, params.mode, params.requestId, [params.configId]);
    const [config] = await tx.select().from(clientConfigs).where(eq(clientConfigs.id, params.configId)).for("update");
    if (!config) throw new QuotaError("کانفیگ یافت نشد.", 404, "NOT_FOUND");
    assertConfigOwner(params, config);
    let cfg = config;
    if (cfg.status === "active") {
      if (params.mode === "expire_settle" && cfg.expiresAt.getTime() > Date.now()) {
        throw new QuotaError("تسویهٔ انقضا پیش از پایان مهلت مجاز نیست.", 409, "CONFIG_NOT_EXPIRED");
      }
      [cfg] = await tx.update(clientConfigs).set({
        status: "revoking", engineProvisionStatus: "revoke_pending", engineProvisionError: "",
        revocationMode: params.mode, revocationRequestedAt: new Date(), revocationActorName: params.actorName,
      }).where(eq(clientConfigs.id, cfg.id)).returning();
      const outstanding = and(eq(configNodeAssignments.configId, cfg.id), ne(configNodeAssignments.provisionStatus, "removed"));
      await tx.update(configNodeAssignments).set({ provisionStatus: "removed", commandId: null, nextAttemptAt: null, lastError: "" })
        .where(and(outstanding, eq(configNodeAssignments.mayBeInstalled, false)));
      await tx.update(configNodeAssignments).set({ provisionStatus: "removal_pending", commandId: null, nextAttemptAt: null, attempts: 0, lastError: "" })
        .where(and(outstanding, eq(configNodeAssignments.mayBeInstalled, true)));
    }
    cfg = await finishRevocation(tx, cfg);
    if (!previousId) await completeRequest(tx, params, params.mode, params.requestId, cfg.id);
    const [owner] = await tx.select().from(resellers).where(eq(resellers.id, cfg.resellerId));
    return {
      config: cfg, pending: cfg.status === "revoking", replayed: previousId !== null || config.status !== "active",
      refundedGb: cfg.refundedGb, locked: cfg.refundLocked,
      consumedGb: roundGb(Math.min(cfg.allocatedGb, Math.max(0, cfg.usedGb))),
      balances: computeResellerBalances(owner),
    };
  });
}

export async function renewResellerTransactional(params: {
  resellerId: number;
  addDays: number;
  addQuotaGb: number;
  actorName: string;
}) {
  return db.transaction(async (tx) => {
    const [reseller] = await tx.select().from(resellers).where(eq(resellers.id, params.resellerId)).for("update");
    if (!reseller) throw new QuotaError("فروشنده یافت نشد.", 404, "NOT_FOUND");
    if (reseller.isAdminOwned) throw new QuotaError("Sonic Direct حساب اجاره‌ای نیست.", 409, "DIRECT_OWNER_NOT_RENTED");
    const now = new Date();
    const newExpiresAt = new Date(Math.max(reseller.expiresAt.getTime(), now.getTime()) + Math.max(1, params.addDays) * 86_400_000);
    const addedGb = roundGb(Math.max(0, params.addQuotaGb));
    const unlockedGb = roundGb(reseller.lockedCreditGb);
    const [updated] = await tx.update(resellers).set({
      totalQuotaGb: roundGb(reseller.totalQuotaGb + addedGb), lockedCreditGb: 0,
      expiresAt: newExpiresAt, status: "active", updatedAt: now,
    }).where(eq(resellers.id, reseller.id)).returning();
    const availableGb = computeResellerBalances(updated).availableGb;
    await tx.insert(quotaTransactions).values({
      resellerId: reseller.id, type: "rental_renewal", amountGb: addedGb,
      balanceAfterAvailableGb: roundGb(Math.max(0, availableGb - unlockedGb)), lockedAfterGb: unlockedGb,
      description: `تمدید ${params.addDays} روز${addedGb > 0 ? ` و افزودن ${addedGb} GB` : ""}`,
      actorName: params.actorName,
    });
    if (unlockedGb > 0) await tx.insert(quotaTransactions).values({
      resellerId: reseller.id, type: "unlock_on_renewal", amountGb: unlockedGb,
      balanceAfterAvailableGb: availableGb, lockedAfterGb: 0,
      description: `آزادسازی ${unlockedGb} GB پس از تمدید حساب`, actorName: params.actorName,
    });
    await tx.insert(notifications).values({
      resellerId: reseller.id, targetRole: "all", severity: "success", title: "حساب فروشنده تمدید شد",
      message: `حساب به مدت ${params.addDays} روز تمدید شد.${unlockedGb ? ` ${unlockedGb} GB آزاد شد.` : ""}`,
    });
    return { reseller: updated, unlockedGb, addedGb, availableGb };
  });
}
