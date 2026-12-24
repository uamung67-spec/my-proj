import { db } from "@/db";
import { auditLogs, revisions } from "@/db/schema";

type Actor = { name: string } | null;

export async function audit(actor: Actor, action: string, entity: string, entityId: string | number = "", summary = "", ip = "") {
  await db.insert(auditLogs).values({
    userName: actor?.name ?? "سیستم",
    action,
    entity,
    entityId: String(entityId),
    summary: summary.slice(0, 300),
    ip,
  });
}

export async function addRevision(
  actor: Actor,
  entity: string,
  entityKey: string | number,
  title: string,
  action: string,
  snapshot: Record<string, unknown>,
) {
  await db.insert(revisions).values({
    entity,
    entityKey: String(entityKey),
    title: title.slice(0, 200),
    action,
    snapshot: JSON.parse(JSON.stringify(snapshot)) as Record<string, unknown>,
    userName: actor?.name ?? "سیستم",
  });
}
