import { asc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { configNodeAssignments, nodes } from "@/db/schema";
import { isAgentReady } from "@/lib/node-readiness";

export async function loadConfigLocations(configIds: number[]) {
  const result = new Map<number, Array<{ name: string; code: string; ready: boolean; status: string; error: string; retryAt: Date | null }>>();
  if (!configIds.length) return result;
  const rows = await db.select({
    id: configNodeAssignments.configId, status: configNodeAssignments.provisionStatus,
    error: configNodeAssignments.lastError, retryAt: configNodeAssignments.nextAttemptAt,
    verified: configNodeAssignments.verifiedEpoch,
    name: nodes.name, code: nodes.code, engineStatus: nodes.engineStatus, nodeStatus: nodes.status,
    agentCoreEpoch: nodes.agentCoreEpoch, agentLastSeenAt: nodes.agentLastSeenAt,
  }).from(configNodeAssignments).innerJoin(nodes, eq(nodes.id, configNodeAssignments.nodeId))
    .where(inArray(configNodeAssignments.configId, configIds)).orderBy(asc(nodes.code));
  for (const row of rows) {
    const list = result.get(row.id) ?? [];
    list.push({
      name: row.name, code: row.code, status: row.status, error: row.error, retryAt: row.retryAt,
      ready: row.status === "provisioned" && row.verified === row.agentCoreEpoch && isAgentReady({ ...row, status: row.nodeStatus }),
    });
    result.set(row.id, list);
  }
  return result;
}
