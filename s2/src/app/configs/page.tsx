"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { Check, Clock3, Copy, ExternalLink, Lock, Plus, QrCode, RefreshCw, Scissors, Server, X } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useBrand } from "@/components/BrandContext";
import { ConfigLifecycleBadge, type LifecycleConfig } from "@/components/ConfigLifecycleBadge";
import { QrCodeSvg } from "@/components/QrCodeSvg";
import { submitCloseConfig } from "@/lib/config-ui";
import { transportOptions } from "@/lib/node-readiness";
import { buildConfigRemark, formatFaDate, formatGbRaw, formatToman } from "@/lib/utils";

interface ConfigRow extends LifecycleConfig {
  id: number; resellerName: string; ownerIsDirect: boolean; clientName: string; remark: string;
  subToken: string; protocol: string; nodeName: string; nodeFlag: string;
  allocatedGb: number; usedGb: number; refundedGb: number; refundLocked: boolean; priceToman: number;
}
interface NodeOption { id: number; name: string; code: string; flagEmoji: string; transportMode: string; agentReady: boolean }
interface Owner { id: number; name: string; availableGb: number; effectiveStatus: string; isAdminOwned: boolean; isUnlimited: boolean; customRemarkPrefix?: string }
const initialForm = { ownerId: 0, allLocations: true, nodeId: 0, clientName: "", remark: "", protocol: "VLESS", allocatedGb: 50, durationDays: 30, priceToman: 180000 };
const field = "mt-1.5 block w-full rounded-xl border border-slate-700 bg-slate-950/75 px-3 py-2.5 text-sm text-white outline-none focus:border-cyan-400 focus-visible:ring-2 focus-visible:ring-cyan-500/35";
const smallButton = "inline-flex min-h-8 items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition disabled:cursor-not-allowed disabled:opacity-45";

export default function ConfigsPage() {
  const { user, brand } = useBrand();
  const [rows, setRows] = useState<ConfigRow[]>([]);
  const [nodes, setNodes] = useState<NodeOption[]>([]);
  const [owners, setOwners] = useState<Owner[]>([]);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [qr, setQr] = useState<ConfigRow | null>(null);
  const [form, setForm] = useState(initialForm);
  const [busy, setBusy] = useState(false);
  const [closingId, setClosingId] = useState<number | null>(null);
  const [confirmClose, setConfirmClose] = useState<ConfigRow | null>(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [formError, setFormError] = useState("");
  const [copied, setCopied] = useState(0);
  const createRequest = useRef<{ payload: string; id: string } | null>(null);
  const closeKeys = useRef(new Map<string, string>());
  const submitLock = useRef(false);
  const closeLock = useRef(false);

  const load = useCallback(async (signal?: AbortSignal, background = false) => {
    const options = { cache: "no-store" as const, signal };
    try {
      const [configs, nodesResponse, resellersResponse] = await Promise.all([fetch("/api/configs", options), fetch("/api/nodes", options), fetch("/api/resellers", options)]);
      if (signal?.aborted) return;
      if (configs.status === 401) {
        setAuthError(true); setRows([]); setNodes([]); setOwners([]);
        return;
      }
      if (!configs.ok || !nodesResponse.ok || !resellersResponse.ok) throw new Error("داده‌های کانفیگ و سهمیه دریافت نشد.");
      const [c, n, r] = await Promise.all([configs.json(), nodesResponse.json(), resellersResponse.json()]);
      if (signal?.aborted) return;
      setRows(c.configs ?? []); setNodes(n.nodes ?? []); setOwners(r.resellers ?? []);
      setAuthError(false);
    } catch (err) {
      if (!signal?.aborted && !background) setError(err instanceof Error ? err.message : "ارتباط با پنل برقرار نشد.");
    } finally { if (!signal?.aborted) setLoading(false); }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    const timer = window.setInterval(() => { if (!document.hidden) void load(controller.signal, true); }, 30_000);
    return () => { controller.abort(); window.clearInterval(timer); };
  }, [load, user?.userId]);

  const admin = user?.role === "super_admin";
  const direct = owners.find((o) => o.id === user?.resellerId && o.isAdminOwned);
  const owner = admin ? (form.ownerId ? owners.find((o) => o.id === form.ownerId) : direct) : owners.find((o) => o.id === user?.resellerId);
  const mode = transportOptions.find((p) => p.value === form.protocol)?.mode;
  const compatible = nodes.filter((n) => (n.transportMode === "reality" || n.transportMode === "xhttp_tls") && (!mode || n.transportMode === mode));
  const pickedNode = compatible.find((n) => n.id === form.nodeId);
  const targetNodes = form.allLocations ? compatible : pickedNode ? [pickedNode] : [];
  const isDirect = Boolean(admin && !form.ownerId);
  const allocated = Math.round(form.allocatedGb * 100) / 100;
  const insufficient = Boolean(owner && !owner.isUnlimited && allocated > owner.availableGb);
  const ownerBlocked = Boolean(owner && owner.effectiveStatus !== "active");
  const preview = buildConfigRemark(owner?.customRemarkPrefix || brand.remarkPrefix, form.allLocations ? "ALL-LOC" : pickedNode?.code || "NODE", form.remark.trim() || form.clientName.trim() || "مشتری");
  const readyRows = rows.filter((r) => r.status === "active" && r.locations.some((l) => l.ready) && new Date(r.expiresAt).getTime() > Date.now()).length;
  const awaiting = rows.filter((r) => r.status === "revoking" || (r.status === "active" && !r.locations.some((l) => l.ready))).length;

  const openCreate = () => {
    setFormError("");
    if (!form.clientName) {
      const target = Number(new URLSearchParams(window.location.search).get("reseller"));
      setForm({ ...initialForm, ownerId: admin && owners.some((o) => o.id === target && !o.isAdminOwned) ? target : 0 });
    }
    setCreateOpen(true);
  };

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    if (submitLock.current || insufficient || ownerBlocked || !targetNodes.length) return;
    submitLock.current = true; setBusy(true); setFormError(""); setNotice("");
    try {
      const payload = JSON.stringify({
        ...(admin && form.ownerId > 0 ? { resellerId: form.ownerId } : {}), nodeId: form.allLocations ? null : form.nodeId, allLocations: form.allLocations,
        clientName: form.clientName.trim(), remark: form.remark.trim(), protocol: form.protocol,
        allocatedGb: allocated, durationDays: form.durationDays, priceToman: form.priceToman,
      });
      if (createRequest.current?.payload !== payload) createRequest.current = { payload, id: crypto.randomUUID() };
      const response = await fetch("/api/configs", { method: "POST", headers: { "Content-Type": "application/json", "Idempotency-Key": createRequest.current.id }, body: payload });
      const result = await response.json();
      if (!response.ok) { setFormError(result.error || "ثبت کانفیگ ممکن نشد."); return; }
      setNotice(result.replayed ? "درخواست قبلاً ثبت شده است؛ کانفیگ یا رزرو تکراری ایجاد نشد." : `«${result.config.remark}» ثبت شد. ${formatGbRaw(result.config.allocatedGb)} رزرو شد؛ لینک اتصال پس از تأیید نود آماده می‌شود.`);
      createRequest.current = null;
      setCreateOpen(false); setForm(initialForm); void load();
    } catch {
      setFormError("پاسخ سرور دریافت نشد. همین فرم را دوباره بفرستید تا رزرو تکرار نشود.");
    } finally { submitLock.current = false; setBusy(false); }
  }

  async function closeConfig(row: ConfigRow, action: "terminate" | "settle") {
    if (closeLock.current) return;
    closeLock.current = true; setClosingId(row.id); setError(""); setNotice(""); setConfirmClose(null);
    try { setNotice(await submitCloseConfig(row.id, action, closeKeys.current)); await load(); }
    catch (err) { setError(err instanceof Error ? err.message : "ثبت درخواست ممکن نشد."); }
    finally { closeLock.current = false; setClosingId(null); }
  }

  const copy = async (row: ConfigRow) => {
    try { await navigator.clipboard.writeText(`${window.location.origin}/sub/${row.subToken}`); setCopied(row.id); window.setTimeout(() => setCopied(0), 1800); }
    catch { setError("کپی خودکار ممکن نبود؛ صفحهٔ اشتراک را باز کنید و آدرس را کپی کنید."); }
  };

  return (
    <AppShell title="کانفیگ‌ها و اشتراک‌ها" subtitle="ساخت، پیگیری فعال‌سازی روی نود و قطع قابل‌ردیابی در یک صفحه" actions={!authError && user && (
      <button type="button" onClick={openCreate} disabled={loading} className="brand-gradient inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold text-white shadow-lg disabled:opacity-50"><Plus className="h-4 w-4" />کانفیگ جدید</button>
    )}>
      <div className="space-y-5">
        {notice && <div role="status" className="rounded-2xl border border-cyan-400/25 bg-cyan-400/10 px-4 py-3 text-xs leading-6 text-cyan-100">{notice}</div>}
        {error && <div role="alert" className="rounded-2xl border border-rose-400/30 bg-rose-400/10 px-4 py-3 text-xs leading-6 text-rose-200">{error}</div>}
        {authError ? (
          <div className="glass-panel rounded-2xl p-10 text-center"><Lock className="mx-auto h-8 w-8 text-amber-300" /><p className="mb-5 mt-3 text-sm text-slate-300">برای مدیریت کانفیگ‌ها وارد شوید.</p><Link href="/login" className="brand-gradient rounded-xl px-4 py-2 text-xs font-bold text-white">ورود به پنل</Link></div>
        ) : loading ? <div className="h-64 animate-pulse rounded-2xl bg-slate-900" aria-label="در حال بارگذاری" /> : (
          <>
            <div className="grid gap-3 sm:grid-cols-3">
              {[{ label: "کل کانفیگ‌ها", value: rows.length }, { label: "فعال روی نود تأییدشده", value: readyRows }, { label: "در انتظار فعال‌سازی یا قطع", value: awaiting }].map((box) => (
                <div key={box.label} className="glass-panel rounded-2xl px-5 py-4"><p className="text-xs text-slate-400">{box.label}</p><p className="mt-2 text-2xl font-extrabold text-white">{box.value.toLocaleString("fa-IR")}</p></div>
              ))}
            </div>
            <section className="glass-panel overflow-hidden rounded-2xl">
              <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4"><h2 className="text-sm font-bold text-white">فهرست اشتراک‌ها</h2><button type="button" onClick={() => void load()} className={`${smallButton} border-slate-700 bg-slate-900 text-slate-200 hover:border-cyan-400/50`}><RefreshCw className="h-3.5 w-3.5" /> تازه‌سازی</button></div>
              {rows.length === 0 ? <p className="px-5 py-9 text-center text-sm text-slate-400">هنوز کانفیگی ثبت نشده است.</p> : (
                <div className="overflow-x-auto"><table className="w-full min-w-[760px] text-right text-xs">
                  <thead className="bg-slate-950/70 text-slate-400"><tr>{["کانفیگ و مالک", "لوکیشن و پروتکل", "مصرف و مبلغ", "وضعیت هسته", "عملیات"].map((t) => <th key={t} scope="col" className="px-4 py-3 font-medium">{t}</th>)}</tr></thead>
                  <tbody className="divide-y divide-slate-800/75">{rows.map((row) => {
                    const expired = new Date(row.expiresAt).getTime() <= Date.now();
                    return <tr key={row.id} className="align-top hover:bg-slate-800/25">
                      <td className="px-4 py-4"><div className="max-w-64 break-words font-bold text-white">{row.remark}</div><div className="mt-1 text-[11px] text-slate-400">{row.ownerIsDirect ? "فروش مستقیم" : row.resellerName} · {row.clientName}</div></td>
                      <td className="px-4 py-4"><div className="text-slate-200">{row.nodeFlag} {row.nodeName}</div><bdi className="mt-1 block text-[11px] text-cyan-300">{row.protocol}</bdi><div className="mt-1 text-[10px] text-slate-400">تا {formatFaDate(row.expiresAt)}</div></td>
                      <td className="px-4 py-4"><p className="whitespace-nowrap text-slate-200">{formatGbRaw(row.usedGb)} از {formatGbRaw(row.allocatedGb)}</p><p className="mt-1 text-[11px] text-slate-400">{formatToman(row.priceToman)}</p>{row.refundedGb > 0 && <p className="mt-1 text-[10px] text-amber-200">{row.refundLocked ? "برگشتی قفل‌شده" : "برگشتی"}: {formatGbRaw(row.refundedGb)}</p>}</td>
                      <td className="px-4 py-4"><ConfigLifecycleBadge config={row} /></td>
                      <td className="px-4 py-4"><div className="flex flex-wrap gap-1.5">
                        {row.status === "active" && !expired && <>
                          <button type="button" onClick={() => void copy(row)} className={`${smallButton} border-slate-700 bg-slate-800 text-slate-200`} title="کپی لینک پیگیری اشتراک">{copied === row.id ? <Check className="h-3.5 w-3.5 text-emerald-300" /> : <Copy className="h-3.5 w-3.5" />} ساب</button>
                          <button type="button" onClick={() => setQr(row)} className={`${smallButton} border-slate-700 bg-slate-800 text-slate-200`} aria-label="نمایش QR اشتراک"><QrCode className="h-3.5 w-3.5" /></button>
                          <Link href={`/sub/${row.subToken}`} target="_blank" rel="noreferrer" className={`${smallButton} border-cyan-500/25 bg-cyan-500/10 text-cyan-200`} aria-label="مشاهدهٔ صفحهٔ اشتراک"><ExternalLink className="h-3.5 w-3.5" /></Link>
                          <button type="button" disabled={closingId !== null} onClick={() => setConfirmClose(row)} className={`${smallButton} border-rose-500/35 bg-rose-500/10 text-rose-200`}><Scissors className="h-3.5 w-3.5" /> قطع</button>
                        </>}
                        {row.status === "active" && expired && <button type="button" disabled={closingId !== null} onClick={() => void closeConfig(row, "settle")} className={`${smallButton} border-amber-500/35 bg-amber-500/10 text-amber-200`}><Clock3 className="h-3.5 w-3.5" /> تسویهٔ انقضا</button>}
                        {row.status === "revoking" && <span className="text-[11px] text-slate-400">ساب بسته است</span>}
                      </div></td>
                    </tr>;
                  })}</tbody>
                </table></div>
              )}
            </section>
          </>
        )}
      </div>

      {createOpen && <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-black/75 p-3 backdrop-blur-sm sm:p-6">
        <form role="dialog" aria-modal="true" aria-labelledby="create-config-title" onSubmit={handleCreate} className="my-auto w-full max-w-2xl space-y-4 rounded-2xl border border-slate-700 bg-[#0f172a] px-5 py-5 shadow-2xl sm:px-7">
          <div className="flex items-start justify-between gap-3"><div><h2 id="create-config-title" className="text-base font-bold text-white">ساخت کانفیگ جدید</h2><p className="mt-1 text-xs leading-6 text-slate-400">حجم هنگام ثبت رزرو می‌شود؛ فعال‌شدن پس از تأیید نود انجام می‌گیرد.</p></div><button type="button" disabled={busy} onClick={() => setCreateOpen(false)} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white" aria-label="بستن"><X className="h-5 w-5" /></button></div>
          {formError && <div role="alert" className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-xs leading-6 text-rose-200">{formError}</div>}
          <fieldset disabled={busy} className="space-y-4">
            {admin && <label className="block text-xs font-semibold text-slate-300">مالک کانفیگ<select className={field} value={form.ownerId} onChange={(e) => setForm((f) => ({ ...f, ownerId: Number(e.target.value) }))}>
              <option value={0}>Sonic Direct — فروش مستقیم ادمین</option>
              {owners.filter((r) => !r.isAdminOwned).map((r) => <option key={r.id} value={r.id} disabled={r.effectiveStatus !== "active"}>{r.name} — {r.effectiveStatus === "active" ? formatGbRaw(r.availableGb) : "ساخت جدید مسدود"}</option>)}
            </select></label>}
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-xs text-slate-300">نام مشتری<input required minLength={2} maxLength={80} className={field} value={form.clientName} onChange={(e) => setForm((f) => ({ ...f, clientName: e.target.value }))} placeholder="مثلاً علی محمدی" /></label>
              <label className="text-xs text-slate-300">نام نمایشی (اختیاری)<input maxLength={64} className={field} value={form.remark} onChange={(e) => setForm((f) => ({ ...f, remark: e.target.value }))} placeholder="پیش‌فرض: نام مشتری" /></label>
              <label className="text-xs text-slate-300">پروتکل<select className={field} value={form.protocol} onChange={(e) => setForm((f) => ({ ...f, protocol: e.target.value, nodeId: 0 }))}>{transportOptions.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}</select></label>
              <div className="rounded-xl border border-slate-800 bg-slate-900/75 px-3 py-2"><label className="flex cursor-pointer items-center gap-2 text-xs text-white"><input type="checkbox" checked={form.allLocations} className="accent-cyan-500" onChange={(e) => setForm((f) => ({ ...f, allLocations: e.target.checked }))} />همهٔ لوکیشن‌های سازگار</label>
                {form.allLocations ? <p className="mt-1.5 text-[11px] text-slate-400">{compatible.length.toLocaleString("fa-IR")} نود سازگار</p> : <select required aria-label="انتخاب نود" value={form.nodeId || ""} className={field} onChange={(e) => setForm((f) => ({ ...f, nodeId: Number(e.target.value) }))}><option value="">لوکیشن را انتخاب کنید</option>{compatible.map((n) => <option key={n.id} value={n.id}>{n.flagEmoji} {n.name} · {n.agentReady ? "متصل" : "در انتظار Agent"}</option>)}</select>}
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <label className="text-xs text-slate-300">حجم (GB)<input required type="number" min={1} max={10000} step="0.01" dir="ltr" className={field} value={form.allocatedGb || ""} onChange={(e) => setForm((f) => ({ ...f, allocatedGb: Number(e.target.value) }))} /></label>
              <label className="text-xs text-slate-300">مدت (روز)<input required type="number" min={1} max={365} dir="ltr" className={field} value={form.durationDays || ""} onChange={(e) => setForm((f) => ({ ...f, durationDays: Number(e.target.value) }))} /></label>
              <label className="text-xs text-slate-300">قیمت (تومان)<input required type="number" min={0} max={50000000} dir="ltr" className={field} value={form.priceToman} onChange={(e) => setForm((f) => ({ ...f, priceToman: Number(e.target.value) }))} /></label>
            </div>
            <div className="space-y-1 rounded-xl border border-cyan-500/20 bg-cyan-500/5 p-3 text-[11px] leading-6 text-slate-300">
              <div className="flex items-center gap-2 font-bold text-cyan-200"><Server className="h-4 w-4" />پیش‌نمایش رزرو</div>
              <p>{isDirect || owner?.isUnlimited ? "فروش مستقیم محدودیت سهمیهٔ اجاره ندارد. سقف حجم همین کانفیگ جداگانه ثبت می‌شود." : owner ? `موجودی اکنون: ${formatGbRaw(owner.availableGb)} · پس از رزرو: ${formatGbRaw(Math.max(0, owner.availableGb - allocated))}` : "اطلاعات حساب فروشنده در دسترس نیست."}</p>
              <p className="max-w-full break-words"><bdi>{preview}</bdi></p>
              {targetNodes.length > 0 && targetNodes.some((n) => !n.agentReady) && <p className="text-amber-200">نود متصل‌نشده پس از برقراری ارتباط، تنظیمات را دریافت می‌کند.</p>}
              {(!targetNodes.length || insufficient || ownerBlocked) && <p className="text-rose-200">{insufficient ? "موجودی برای این حجم کافی نیست." : ownerBlocked ? "این حساب مجاز به ساخت نیست." : "حداقل یک لوکیشن سازگار انتخاب کنید."}</p>}
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setCreateOpen(false)} className="rounded-xl border border-slate-700 px-4 py-2 text-xs text-slate-300">بستن</button>
              <button type="submit" disabled={busy || !targetNodes.length || insufficient || ownerBlocked || (!admin && !owner)} className="brand-gradient rounded-xl px-5 py-2.5 text-xs font-bold text-white disabled:opacity-45">{busy ? "در حال ثبت…" : "ثبت و رزرو حجم"}</button>
            </div>
          </fieldset>
        </form>
      </div>}

      {confirmClose && <div className="fixed inset-0 z-50 grid place-items-center bg-black/75 p-4 backdrop-blur-sm">
        <div role="alertdialog" aria-modal="true" aria-labelledby="confirm-cut-title" className="w-full max-w-md space-y-4 rounded-2xl border border-slate-700 bg-[#0f172a] p-5">
          <h2 id="confirm-cut-title" className="text-base font-bold text-white">قطع دائمی «{confirmClose.remark}»؟</h2>
          <p className="text-xs leading-6 text-slate-300">لینک ساب فوراً بسته می‌شود. اگر کاربر به نود تحویل داده شده باشد، حجم فقط پس از تأیید حذف از همهٔ نودها برمی‌گردد.</p>
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setConfirmClose(null)} className="rounded-xl border border-slate-700 px-4 py-2 text-xs text-white">انصراف</button><button type="button" onClick={() => void closeConfig(confirmClose, "terminate")} className="rounded-xl border border-rose-400/35 bg-rose-500/20 px-4 py-2 text-xs font-bold text-rose-100">ثبت قطع</button></div>
        </div>
      </div>}
      {qr && <div className="fixed inset-0 z-50 grid place-items-center bg-black/75 p-4 backdrop-blur-sm"><div role="dialog" aria-modal="true" aria-label="QR اشتراک" className="w-full max-w-sm space-y-4 rounded-2xl border border-slate-700 bg-[#0f172a] p-5 text-center"><h2 className="text-sm font-bold text-white">{qr.remark}</h2><div className="flex justify-center"><QrCodeSvg value={`${window.location.origin}/sub/${qr.subToken}`} size={190} /></div><button type="button" onClick={() => setQr(null)} className="rounded-xl border border-slate-700 px-4 py-2 text-xs text-white">بستن</button></div></div>}
    </AppShell>
  );
}
