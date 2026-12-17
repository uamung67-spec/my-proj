import crypto from "node:crypto";
import { db } from "@/db";
import { nodes } from "@/db/schema";
import { eq } from "drizzle-orm";

export function newRawToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString("base64url");
}

export function hashToken(raw: string): string {
  return crypto.createHash("sha256").update(raw).digest("hex");
}

export function getAgentBearerToken(req: Request): string | null {
  const header = req.headers.get("authorization") || "";
  const match = /^Bearer\s+([A-Za-z0-9_-]{20,120})$/.exec(header.trim());
  return match ? match[1] : null;
}

export async function authenticateAgent(req: Request) {
  const raw = getAgentBearerToken(req);
  if (!raw) return null;
  const credentialHash = hashToken(raw);
  const [node] = await db.select({ id: nodes.id }).from(nodes)
    .where(eq(nodes.agentTokenHash, credentialHash)).limit(1);
  return node ? { id: node.id, credentialHash } : null;
}

export function validateRealityPublicKey(value: string): boolean {
  // xray x25519 public key: base64url-ish, 43-44 chars
  return /^[A-Za-z0-9_-]{40,48}$/.test(value);
}

export function validateShortIds(raw: string): string[] | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0 || parsed.length > 16) return null;
    const ids = parsed.filter(
      (v): v is string => typeof v === "string" && /^(?:[0-9a-fA-F]{2}){1,8}$/.test(v)
    );
    return ids.length === parsed.length ? ids : null;
  } catch {
    return null;
  }
}

export function validateInboundTag(tag: string): boolean {
  return /^[A-Za-z0-9._-]{1,64}$/.test(tag);
}

export function validateNodeHost(host: string): boolean {
  const h = host.trim();
  if (h.length < 3 || h.length > 253) return false;
  if (/^\d+\.\d+\.\d+\.\d+$/.test(h)) return true;
  return /^(?=.{1,253}$)([A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z]{2,63}$/.test(h);
}
