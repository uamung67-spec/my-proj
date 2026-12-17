import { formatGbRaw } from "@/lib/utils";

export const REVOCATION_NOTICE = "لینک ساب بسته شد. برگشت حجم پس از تأیید حذف کاربر از همهٔ نودهای مربوط ثبت می‌شود.";

export async function submitCloseConfig(configId: number, action: "terminate" | "settle", keys: Map<string, string>) {
  const intent = `${configId}:${action}`;
  const requestId = keys.get(intent) ?? crypto.randomUUID();
  keys.set(intent, requestId);
  const response = await fetch(`/api/configs/${configId}/${action}`, {
    method: "POST", headers: { "Idempotency-Key": requestId }, cache: "no-store",
  });
  const result = await response.json() as { pending?: boolean; refundedGb?: number; locked?: boolean; error?: string };
  if (!response.ok) throw new Error(result.error || "عملیات ثبت نشد. دوباره تلاش کنید.");
  if (result.pending) return REVOCATION_NOTICE;
  return result.locked
    ? `تسویه شد؛ ${formatGbRaw(result.refundedGb ?? 0)} تا تمدید حساب قفل است.`
    : `تسویه شد؛ ${formatGbRaw(result.refundedGb ?? 0)} به موجودی بازگشت.`;
}
