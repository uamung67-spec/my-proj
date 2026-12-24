import { and, eq, gt, lt, sql } from "drizzle-orm";
import { db } from "@/db";
import { rateEvents } from "@/db/schema";
import { getCurrentAdmin, type Admin } from "@/lib/auth/session";
import { isSameOrigin } from "@/lib/request";

export class HttpError extends Error {
  status: number;
  fields?: Record<string, string>;
  constructor(status: number, message: string, fields?: Record<string, string>) {
    super(message);
    this.status = status;
    this.fields = fields;
  }
}

export function fail(message: string, status = 400, fields?: Record<string, string>) {
  return Response.json({ error: message, fields }, { status });
}

export function handleError(error: unknown) {
  if (error instanceof HttpError) return fail(error.message, error.status, error.fields);
  console.error(error);
  return fail("خطای غیرمنتظره‌ای رخ داد.", 500);
}

export async function readJson(request: Request): Promise<Record<string, unknown>> {
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new HttpError(400, "بدنه درخواست معتبر نیست.");
  return body as Record<string, unknown>;
}

export function parseId(value: string) {
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) throw new HttpError(404, "یافت نشد.");
  return id;
}

type Context<P> = { params: Promise<P> };

/** Guards an admin API route: same-origin for mutations, valid session, optional owner role. */
export function withAdmin<P = Record<string, string>>(
  handler: (request: Request, ctx: { admin: Admin; params: P }) => Promise<Response>,
  options: { ownerOnly?: boolean } = {},
) {
  return async (request: Request, context: Context<P>) => {
    try {
      if (request.method !== "GET" && !isSameOrigin(request)) return fail("درخواست از مبدأ نامعتبر.", 403);
      const admin = await getCurrentAdmin();
      if (!admin) return fail("نشست شما منقضی شده است. دوباره وارد شوید.", 401);
      if (options.ownerOnly && admin.role !== "owner") return fail("این عملیات فقط برای مالک مجاز است.", 403);
      return await handler(request, { admin, params: await context.params });
    } catch (error) {
      return handleError(error);
    }
  };
}

/* ───────────── Sliding-window rate limiting (stored in PostgreSQL) ───────────── */

export async function countEvents(bucket: string, windowSeconds: number) {
  const since = new Date(Date.now() - windowSeconds * 1000);
  const [{ count }] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(rateEvents)
    .where(and(eq(rateEvents.bucket, bucket), gt(rateEvents.createdAt, since)));
  return count;
}

export async function recordEvent(bucket: string) {
  await db.insert(rateEvents).values({ bucket });
  if (Math.random() < 0.02) {
    await db.delete(rateEvents).where(lt(rateEvents.createdAt, new Date(Date.now() - 86_400_000)));
  }
}
