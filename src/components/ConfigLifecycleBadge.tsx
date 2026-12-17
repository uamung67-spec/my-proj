import { AlertCircle, CheckCircle2, Clock3, CloudOff, RotateCw, Scissors } from "lucide-react";
import { formatFaDateTime } from "@/lib/utils";

export interface ConfigLocation {
  name: string;
  code: string;
  ready: boolean;
  status: string;
  error: string;
  retryAt: string | null;
}

export interface LifecycleConfig {
  status: string;
  engineProvisionStatus: string;
  expiresAt: string;
  locations: ConfigLocation[];
}

export function ConfigLifecycleBadge({ config }: { config: LifecycleConfig }) {
  const expired = new Date(config.expiresAt).getTime() <= Date.now();
  const ready = config.locations.filter((loc) => loc.ready).length;
  const errors = config.locations.filter((loc) => loc.error);
  const pendingRemove = config.locations.filter((loc) => loc.status !== "removed").length;
  let appearance = "border-amber-400/30 bg-amber-400/10 text-amber-200";
  let title = "در انتظار هسته";
  let note = "حجم رزرو شده است؛ کاربر هنوز روی نود تأیید نشده.";
  let Icon = Clock3;

  if (config.status === "revoking") {
    title = "در انتظار همگام‌سازی قطع";
    note = `ساب بسته است؛ برگشت حجم پس از تأیید ${pendingRemove.toLocaleString("fa-IR")} نود باقی‌مانده انجام می‌شود.`;
    Icon = RotateCw;
  } else if (config.status === "terminated" || config.status === "expired_settled") {
    title = config.status === "terminated" ? "قطع و تسویه شد" : "پایان مهلت · تسویه شد";
    note = "";
    Icon = Scissors;
    appearance = "border-slate-600 bg-slate-800 text-slate-300";
  } else if (expired) {
    title = "منقضی · آمادهٔ تسویه";
    note = "مهلت اشتراک تمام شده است.";
  } else if (ready) {
    title = "فعال";
    note = `${ready.toLocaleString("fa-IR")} از ${config.locations.length.toLocaleString("fa-IR")} نود تأییدشده`;
    Icon = CheckCircle2;
    appearance = "border-emerald-400/30 bg-emerald-400/10 text-emerald-300";
  } else if (errors.length || config.engineProvisionStatus === "failed") {
    title = "خطا در فعال‌سازی";
    note = "حجم رزرو مانده؛ تلاش مجدد در صف است.";
    Icon = AlertCircle;
    appearance = "border-rose-400/30 bg-rose-400/10 text-rose-200";
  } else if (config.engineProvisionStatus === "provisioned") {
    title = "وضعیت نود نامعلوم";
    note = "منتظر گزارش معتبر نود هستیم.";
    Icon = CloudOff;
    appearance = "border-slate-600 bg-slate-800 text-slate-300";
  }

  return (
    <div className="space-y-1.5">
      <span className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] font-bold ${appearance}`}>
        <Icon className="h-3.5 w-3.5" aria-hidden="true" />{title}
      </span>
      {note && <p className="max-w-60 text-[10px] leading-5 text-slate-400">{note}</p>}
      {errors.length > 0 && (config.status === "active" || config.status === "revoking") && (
        <details className="max-w-64 text-[10px] leading-5 text-rose-200">
          <summary className="cursor-pointer underline decoration-rose-300/35">جزئیات خطای {errors.length.toLocaleString("fa-IR")} نود</summary>
          <ul className="mt-1 space-y-1">
            {errors.map((loc) => <li key={loc.code}><bdi>{loc.code}</bdi>: {loc.error}{loc.retryAt && <span className="block text-slate-400">نوبت مجدد: {formatFaDateTime(loc.retryAt)}</span>}</li>)}
          </ul>
        </details>
      )}
    </div>
  );
}
