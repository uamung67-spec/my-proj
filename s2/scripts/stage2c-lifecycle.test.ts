import "dotenv/config";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { and, eq, inArray, isNotNull } from "drizzle-orm";
import { db, pool } from "../src/db";
import { clientConfigs, configNodeAssignments, configOperationRequests, nodes, quotaTransactions, resellers, securityAuditEvents, users } from "../src/db/schema";
import { hashPassword } from "../src/lib/auth";

const origin = "http://127.0.0.1:3000";
const epoch = randomBytes(16).toString("hex");
const suffix = randomBytes(6).toString("hex");
const oneGb = 1024 ** 3;
let checks = 0;

interface Jar { cookie?: string }
type Options = { method?: string; jar?: Jar; bearer?: string; payload?: unknown; key?: string; epochOverride?: string };
type Report = { applied: number; finalized: number };
type Command = { configId: number; commandId: string; email: string; uuid: string };
type Feed = Array<{ remarks: string }>;
type Result = { config: { id: number; resellerId: number; subToken: string; engineProvisionStatus: string; irrevocable?: boolean }; refundedGb: number; pending: boolean; replayed: boolean; locked: boolean };

async function request<T = Record<string, unknown>>(path: string, options: Options = {}) {
  const { method = "GET", jar, bearer, payload, key, epochOverride = epoch } = options;
  const headers = new Headers();
  if (jar?.cookie) headers.set("Cookie", jar.cookie);
  if (key) headers.set("Idempotency-Key", key);
  if (payload !== undefined) headers.set("Content-Type", "application/json");
  if (bearer) {
    headers.set("Authorization", `Bearer ${bearer}`);
    headers.set("X-Sonic-Agent-Protocol", "2");
    headers.set("X-Sonic-Core-Epoch", epochOverride);
  }
  const response = await fetch(`${origin}${path}`, {
    method, headers, body: payload === undefined ? undefined : JSON.stringify(payload), redirect: "error", signal: AbortSignal.timeout(15000),
  });
  const raw = await response.text();
  let data: unknown;
  try { data = JSON.parse(raw); } catch { data = null; }
  const setCookie = response.headers.get("set-cookie");
  if (jar && setCookie) jar.cookie = setCookie.split(";")[0];
  return { status: response.status, data: data as T, headers: response.headers, raw };
}

function check(label: string, condition: unknown) {
  assert.ok(condition, label);
  checks++;
  console.log(`PASS ${String(checks).padStart(2, "0")} ${label}`);
}

async function main() {
  assert.equal(process.env.SONIC_LOCAL_TEST, "1", "Opt in only on a disposable local preview: SONIC_LOCAL_TEST=1");
  assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(new URL(process.env.DATABASE_URL!).hostname), "DB must be local");
  assert.equal((await request("/api/health")).status, 200, "Local preview is required");
  assert.equal((await db.select({ id: nodes.id }).from(nodes).where(isNotNull(nodes.agentTokenHash)).limit(1)).length, 0, "Do not run simulated Agent tests alongside already enrolled nodes");

  const fixtureUsers: number[] = [];
  const fixtureNodes: number[] = [];
  const makeUser = async (label: string, role: string) => {
    const username = `stage2c-${label}-${suffix}`;
    const password = `S2-${randomBytes(18).toString("base64url")}`;
    const [user] = await db.insert(users).values({ username, email: `${username}@test.invalid`, displayName: username, role, passwordHash: hashPassword(password) }).returning({ id: users.id });
    fixtureUsers.push(user.id);
    const jar: Jar = {};
    return { ...user, username, password, jar };
  };
  const login = (account: Awaited<ReturnType<typeof makeUser>>, password = account.password, jar = account.jar) => request<{ mustChangePassword?: boolean }>("/api/auth/login", { method: "POST", jar, payload: { identifier: account.username, password } });

  try {
    const admin = await makeUser("owner", "super_admin");
    const reseller = await makeUser("seller", "reseller");
    const other = await makeUser("other", "reseller");
    const [tenant, otherTenant] = await db.insert(resellers).values([reseller, other].map((u) => ({
      userId: u.id, name: u.username, tenantCode: u.username, email: `${u.username}@test.invalid`,
      totalQuotaGb: 25, expiresAt: new Date(Date.now() + 45 * 86_400_000),
    }))).returning({ id: resellers.id });
    check("login with isolated fixtures", (await login(admin)).status === 200 && (await login(reseller)).status === 200 && (await login(other)).status === 200);

    const makeNode = async (letter: string) => {
      const nodeFields = { name: `Test node ${letter}`, code: `C${letter}-${suffix}`, country: "Test", countryCode: "TS", host: `node-${letter.toLowerCase()}.example.test`, port: 443, protocol: "VLESS XHTTP TLS", sni: "lab.example.test", transportMode: "xhttp_tls", xhttpPath: "/lab", xrayInboundTag: "lab-test" };
      const created = await request<{ node: { id: number; engineStatus: string; status: string } }>("/api/nodes", { method: "POST", jar: admin.jar, payload: nodeFields });
      check(`node ${letter} starts offline with no Agent credential leak`, created.status === 201 && created.data.node.status === "offline" && !("agentTokenHash" in created.data.node));
      const id = created.data.node.id;
      fixtureNodes.push(id);
      const enrollment = await request<{ enrollToken: string }>(`/api/nodes/${id}/enroll`, { method: "POST", jar: admin.jar });
      check(`node ${letter} receives admin-only enrollment token`, enrollment.status === 200 && Boolean(enrollment.data.enrollToken));
      const payload = { enrollToken: enrollment.data.enrollToken, xrayVersion: "isolated API fixture", inboundTag: nodeFields.xrayInboundTag,
        transportMode: nodeFields.transportMode, xhttpPath: nodeFields.xhttpPath, host: nodeFields.host, sni: nodeFields.sni, port: nodeFields.port };
      const enrolled = await request<{ agentToken: string }>("/api/nodes/agent/enroll", { method: "POST", payload });
      check(`node ${letter} enrollment works once`, enrolled.status === 200 && (await request("/api/nodes/agent/enroll", { method: "POST", payload })).status === 400);
      return { id, token: enrolled.data.agentToken };
    };
    const node = await makeNode("A");
    const backup = await makeNode("B");
    const actor = (jar: Jar, payload: object, key = randomUUID()) => request<Result>("/api/configs", { method: "POST", jar, key, payload });
    const heartbeat = (token: string, running = true) => request("/api/nodes/agent/heartbeat", { method: "POST", bearer: token, payload: { xrayVersion: "isolated API fixture", xrayRunning: running, cpuPercent: 1, ramPercent: 2, ...(running ? { coreEpoch: epoch } : {}) } });
    const poll = (token: string) => request<{ add: Command[]; remove: Command[] }>("/api/nodes/agent/pending", { method: "POST", bearer: token });
    const report = (token: string, payload: object) => request<Report>("/api/nodes/agent/report", { method: "POST", bearer: token, payload: { coreEpoch: epoch, ...payload } });
    const cut = (id: number, key = randomUUID(), jar = reseller.jar) => request<Result>(`/api/configs/${id}/terminate`, { method: "POST", key, jar });
    const feed = (token: string, kind = "/custom") => request<Feed>(`/api/sub/${token}${kind}`);
    const shape = { nodeId: node.id, allLocations: false, protocol: "VLESS XHTTP TLS", clientName: "مشتری نمونه", remark: "برچسب ویژه", allocatedGb: 5, durationDays: 30, priceToman: 44000 };
    const stats = async (configId: number) => (await db.select().from(clientConfigs).where(eq(clientConfigs.id, configId)))[0];
    const work = async (configId: number, nodeId = node.id) => (await db.select().from(configNodeAssignments).where(and(eq(configNodeAssignments.configId, configId), eq(configNodeAssignments.nodeId, nodeId))))[0];
    const balance = async () => (await db.select().from(resellers).where(eq(resellers.id, tenant.id)))[0];
    const dueNow = async (configId: number, nodeId = node.id) => db.update(configNodeAssignments).set({ nextAttemptAt: new Date(0) }).where(and(eq(configNodeAssignments.configId, configId), eq(configNodeAssignments.nodeId, nodeId)));
    const removalAck = (command: Command, downloaded = 0) => ({ configId: command.configId, commandId: command.commandId, uplinkBytes: 0, downlinkBytes: downloaded });

    check("no commands before a healthy heartbeat", (await poll(node.token)).status === 409);
    check("both Agents send scoped healthy heartbeats", (await heartbeat(node.token)).status === 200 && (await heartbeat(backup.token)).status === 200);
    const key = randomUUID();
    const concurrent = await Promise.all([actor(admin.jar, shape, key), actor(admin.jar, shape, key), actor(admin.jar, shape, key)]);
    check("simultaneous retries create one Sonic Direct config", concurrent.map((r) => r.status).sort().join() === "200,200,201" && new Set(concurrent.map((r) => r.data.config.id)).size === 1);
    const directConfig = concurrent[0].data.config;
    const [direct] = await db.select().from(resellers).where(eq(resellers.userId, admin.id));
    check("administrator default has its own unlimited owner", direct.id === directConfig.resellerId && direct.isAdminOwned && direct.unlimitedQuota);
    const directLedger = await db.select().from(quotaTransactions).where(eq(quotaTransactions.configId, directConfig.id));
    check("repeated creation writes one reservation and one node task", directLedger.length === 1 && directLedger[0].type === "config_reserve" && (await work(directConfig.id)).provisionStatus === "pending" && direct.reservedQuotaGb === 5);
    check("same create request key cannot change its payload", (await actor(admin.jar, { ...shape, allocatedGb: 6 }, key)).status === 409);
    const unusedCut = await cut(directConfig.id, undefined, admin.jar);
    assert.equal(unusedCut.status, 200, "cut of a never-leased config returns 200");
    check("cancelling never-delivered work immediately refunds", unusedCut.data.refundedGb === 5 && (await work(directConfig.id)).provisionStatus === "removed");
    check("seller cannot create for another account", (await actor(reseller.jar, { ...shape, resellerId: otherTenant.id })).status === 403);
    check("incompatible protocol cannot reserve quota", (await actor(reseller.jar, { ...shape, protocol: "VLESS Reality" })).status === 409 && (await balance()).reservedQuotaGb === 0);

    const created = await actor(admin.jar, { ...shape, resellerId: tenant.id });
    check("admin can explicitly create for a reseller", created.status === 201 && created.data.config.resellerId === tenant.id);
    const cfg = created.data.config;
    const id = cfg.id;
    check("quota is held while waiting for first delivery", (await feed(cfg.subToken)).status === 503 && (await balance()).reservedQuotaGb === 5);
    check("foreign seller cannot cut this configuration", (await cut(id, undefined, other.jar)).status === 403);
    check("not-yet-expired subscription cannot be settled early", (await request(`/api/configs/${id}/settle`, { method: "POST", jar: reseller.jar })).status === 409);
    check("panel users cannot simulate traffic", (await request(`/api/configs/${id}`, { method: "PATCH", jar: reseller.jar, payload: { addUsedGb: 15 } })).status === 400);
    const first = (await poll(node.token)).data.add.find((a) => a.configId === id)!;
    check("first poll records a durable add lease", Boolean(first?.commandId) && (await work(id)).mayBeInstalled && (await poll(node.token)).data.add.every((a) => a.configId !== id));
    check("Agent cannot acknowledge another node's operation", (await report(backup.token, { added: [first] })).data.applied === 0);
    check("failed add is visible and quota is not refunded", (await report(node.token, { failedAdd: [{ configId: id, commandId: first.commandId, reason: "CORE_REJECTED" }] })).data.applied === 1 && (await work(id)).lastError.length > 0 && (await balance()).reservedQuotaGb === 5);
    check("failed delivery waits for its retry time", (await poll(node.token)).data.add.every((a) => a.configId !== id));
    await dueNow(id);
    const retry = (await poll(node.token)).data.add.find((a) => a.configId === id)!;
    check("retry issues a new command version and ignores stale acknowledgement", retry.commandId !== first.commandId && (await report(node.token, { added: [first] })).data.applied === 0 && (await feed(cfg.subToken)).status === 503);
    check("only confirmed add enables feed with customer remark", (await report(node.token, { added: [retry] })).data.applied === 1 && (await feed(cfg.subToken)).data[0]?.remarks.includes("برچسب-ویژه") && (await feed(cfg.subToken, "/raw")).status === 200);

    const sample = { email: retry.email, uplinkBytes: 0, downlinkBytes: oneGb };
    await report(backup.token, { traffic: [sample] });
    check("traffic cannot change a different node's config", (await stats(id)).usedGb === 0);
    await report(node.token, { traffic: [sample] });
    await report(node.token, { traffic: [sample] });
    await report(node.token, { traffic: [{ ...sample, downlinkBytes: oneGb / 2 }] });
    check("duplicate and delayed counter reports are not charged twice", (await stats(id)).usedGb === 1);

    await heartbeat(node.token, false);
    check("a lost Agent cannot advertise fresh connection profiles", (await feed(cfg.subToken)).status === 503);
    const cutKey = randomUUID();
    const cuts = await Promise.all([cut(id, cutKey), cut(id, cutKey), cut(id, cutKey)]);
    check("offline cut is accepted once but still pending", cuts.every((r) => r.status === 202 && r.data.pending) && (await stats(id)).status === "revoking");
    check("custom and raw feeds stop immediately while reserved volume stays held", (await feed(cfg.subToken)).status === 404 && (await feed(cfg.subToken, "/raw")).status === 404 && (await balance()).reservedQuotaGb === 5);
    check("same cut key cannot point to a second config", (await cut(directConfig.id, cutKey)).status === 409);
    await heartbeat(node.token);
    const deletion = (await poll(node.token)).data.remove.find((r) => r.configId === id)!;
    check("reconnected node receives queued removal", Boolean(deletion?.commandId));
    await report(node.token, { failedRemove: [{ configId: id, commandId: deletion.commandId, reason: "STATS_UNAVAILABLE" }] });
    check("failed removal still holds reservation", (await work(id)).provisionStatus === "removal_pending" && (await balance()).reservedQuotaGb === 5);
    await dueNow(id);
    const final = (await poll(node.token)).data.remove.find((r) => r.configId === id)!;
    check("outdated removal receipt does not release traffic", (await report(node.token, { removed: [removalAck(deletion, oneGb)] })).data.finalized === 0);
    check("current receipt settles correctly after final counter snapshot", (await report(node.token, { removed: [removalAck(final, oneGb * 2)] })).data.finalized === 1 && (await stats(id)).refundedGb === 3 && (await balance()).usedTrafficGb === 2);
    await report(node.token, { removed: [removalAck(final, oneGb * 2)] });
    const ledger = await db.select().from(quotaTransactions).where(eq(quotaTransactions.configId, id));
    check("replayed cut reflects finalized result without another ledger entry", (await cut(id, cutKey)).status === 200 && ledger.filter((row) => row.type === "config_terminate_refund").length === 1 && (await balance()).reservedQuotaGb === 0);

    const inFlight = (await actor(reseller.jar, shape)).data.config;
    const issued = (await poll(node.token)).data.add.find((r) => r.configId === inFlight.id)!;
    check("cut races safely with an issued but unacknowledged add", (await cut(inFlight.id)).status === 202 && Boolean(issued) && (await report(node.token, { added: [issued] })).data.applied === 0);
    const inFlightRemove = (await poll(node.token)).data.remove.find((r) => r.configId === inFlight.id)!;
    await report(node.token, { removed: [removalAck(inFlightRemove)] });
    check("unacknowledged add is not orphaned", (await stats(inFlight.id)).status === "terminated");

    const multi = await actor(reseller.jar, { ...shape, allLocations: true, nodeId: null });
    const multiId = multi.data.config.id;
    const aa = (await poll(node.token)).data.add.find((r) => r.configId === multiId)!;
    const bb = (await poll(backup.token)).data.add.find((r) => r.configId === multiId)!;
    check("all locations includes both matching nodes", Boolean(aa) && Boolean(bb));
    await report(node.token, { added: [aa] }); await report(backup.token, { added: [bb] });
    await report(node.token, { traffic: [{ email: aa.email, uplinkBytes: 0, downlinkBytes: oneGb }] });
    await report(backup.token, { traffic: [{ email: bb.email, uplinkBytes: 0, downlinkBytes: oneGb }] });
    check("each node contributes its own counters", (await stats(multiId)).usedGb === 2);
    await db.update(resellers).set({ expiresAt: new Date(Date.now() - 86400000) }).where(eq(resellers.id, tenant.id));
    check("reseller expiry does not cut an established config", (await feed(multi.data.config.subToken)).status === 200);
    await cut(multiId);
    const ra = (await poll(node.token)).data.remove.find((r) => r.configId === multiId)!;
    const rb = (await poll(backup.token)).data.remove.find((r) => r.configId === multiId)!;
    check("partial multi-node removal does not release quota", (await report(node.token, { removed: [removalAck(ra, oneGb)] })).data.finalized === 0 && (await stats(multiId)).status === "revoking");
    await report(backup.token, { removed: [removalAck(rb, oneGb)] });
    check("expired reseller locks refund only after last node confirms", (await stats(multiId)).refundLocked && (await balance()).lockedCreditGb === 3);

    const resetPath = `/api/resellers/${tenant.id}/reset-password`;
    check("reset is admin-only and requires re-authentication", (await request(resetPath, { method: "POST", jar: other.jar, payload: { currentPassword: other.password } })).status === 403 && (await request(resetPath, { method: "POST", jar: admin.jar, payload: { currentPassword: "not-the-admin-password" } })).status === 401);
    check("Sonic Direct is not eligible for reseller password reset", (await request(`/api/resellers/${direct.id}/reset-password`, { method: "POST", jar: admin.jar, payload: { currentPassword: admin.password } })).status === 404);
    const reset = await request<{ temporaryPassword: string }>(resetPath, { method: "POST", jar: admin.jar, payload: { currentPassword: admin.password } });
    check("reset response displays a strong temporary password without caching", reset.status === 200 && reset.data.temporaryPassword.length >= 20 && reset.headers.get("cache-control")?.includes("no-store"));
    check("old sessions and old password are revoked", (await request("/api/configs", { jar: reseller.jar })).status === 401 && (await login(reseller, reseller.password, {})).status === 401);
    const loginWithTemp = await login(reseller, reset.data.temporaryPassword);
    check("temporary password forces a change before accessing the panel", loginWithTemp.status === 200 && loginWithTemp.data.mustChangePassword && (await request("/api/configs", { jar: reseller.jar })).status === 401);
    const changed = await request("/api/auth/change-password", { method: "POST", jar: reseller.jar, payload: { currentPassword: reset.data.temporaryPassword, newPassword: `S3-${randomBytes(20).toString("base64url")}` } });
    check("changing the temporary password unlocks the restricted session", changed.status === 200 && (await request("/api/configs", { jar: reseller.jar })).status === 200);
    const [audit] = await db.select().from(securityAuditEvents).where(and(eq(securityAuditEvents.actorUserId, admin.id), eq(securityAuditEvents.affectedUserId, reseller.id)));
    check("reset audit records actor and target but no secret", audit?.action === "reseller_password_reset" && !JSON.stringify(audit).includes(reset.data.temporaryPassword));
    console.log(`\n${checks} local Stage 2-C checks passed (simulated Agent, no live Xray traffic).`);
  } finally {
    if (fixtureUsers.length) await db.transaction(async (tx) => {
      await tx.delete(securityAuditEvents).where(inArray(securityAuditEvents.actorUserId, fixtureUsers));
      await tx.delete(configOperationRequests).where(inArray(configOperationRequests.actorUserId, fixtureUsers));
      await tx.delete(users).where(inArray(users.id, fixtureUsers));
    });
    if (fixtureNodes.length) await db.delete(nodes).where(inArray(nodes.id, fixtureNodes));
  }
}

main().catch((error) => { console.error(error instanceof Error ? error.message : "Stage 2-C checks failed"); process.exitCode = 1; })
  .finally(() => pool.end());
