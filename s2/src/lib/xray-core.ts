import { execFile as execFileCallback } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { isIP } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";

const execFile = promisify(execFileCallback);

export class XrayCoreError extends Error {
  status: number;
  code: string;
  constructor(message: string, code = "XRAY_CORE_ERROR", status = 503) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

function xrayBinary(): string {
  const bin = process.env.XRAY_BIN?.trim();
  if (!bin) throw new XrayCoreError("XRAY_BIN تنظیم نشده؛ هستهٔ Xray هنوز به Sonic وصل نیست.", "XRAY_NOT_CONFIGURED");
  if (!bin.startsWith("/")) throw new XrayCoreError("XRAY_BIN باید مسیر مطلق باینری Xray باشد.", "XRAY_INVALID_BINARY", 500);
  return bin;
}

function assertLoopbackApi(address: string): string {
  const match = /^(\[[0-9a-fA-F:]+\]|[^:]+):(\d{1,5})$/.exec(address.trim());
  if (!match) throw new XrayCoreError("آدرس API هسته باید host:port معتبر باشد.", "XRAY_API_INVALID_ADDRESS", 400);
  const host = match[1].replace(/^\[|\]$/g, "");
  const ipVersion = isIP(host);
  const loopback = host === "localhost" || host === "::1" || (ipVersion === 4 && host.startsWith("127."));
  if (!loopback) throw new XrayCoreError("آدرس API هسته فقط باید loopback باشد (127.0.0.0/8 یا ::1). هرگز Xray API را روی اینترنت باز نکنید.", "XRAY_API_NOT_LOOPBACK", 400);
  const port = Number(match[2]);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new XrayCoreError("پورت Xray API نامعتبر است.", "XRAY_API_INVALID_PORT", 400);
  return address.trim();
}

async function run(command: string, args: string[], apiAddress: string, timeoutMs = 6000) {
  const bin = xrayBinary();
  const api = assertLoopbackApi(apiAddress);
  try {
    return await execFile(bin, ["api", command, `--server=${api}`, ...args], {
      timeout: timeoutMs,
      maxBuffer: 1024 * 1024,
      windowsHide: true,
      shell: false,
      env: {
        PATH: "/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin",
        LANG: "C",
        LC_ALL: "C",
        NODE_ENV: process.env.NODE_ENV ?? "production",
      },
    });
  } catch (error) {
    const e = error as { code?: string; killed?: boolean; stderr?: string; message?: string };
    throw new XrayCoreError(
      e.killed ? "مهلت پاسخ Xray API تمام شد." : (e.stderr || e.message || "Xray API در دسترس نیست.").slice(0, 300),
      e.killed ? "XRAY_API_TIMEOUT" : "XRAY_API_UNAVAILABLE",
      503
    );
  }
}

export interface XrayInboundUser {
  uuid: string;
  email: string;
  flow: "xtls-rprx-vision" | "";
}

export async function probeXrayApi(apiAddress: string, inboundTag?: string): Promise<{ ok: true; version: string; inboundTag?: string }> {
  const api = assertLoopbackApi(apiAddress);
  const v = await execFile(xrayBinary(), ["version"], { timeout: 5000, maxBuffer: 256 * 1024, windowsHide: true, shell: false, env: { PATH: "/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin", LANG: "C", LC_ALL: "C", NODE_ENV: process.env.NODE_ENV ?? "production" } });
  const version = v.stdout.trim().split(/\r?\n/)[0] || "Xray";
  await run("statsquery", ["-pattern", "sonic-healthcheck-never-match"], api);
  if (inboundTag) {
    if (!/^[A-Za-z0-9._-]{1,64}$/.test(inboundTag)) throw new XrayCoreError("Inbound tag نامعتبر است.", "XRAY_INVALID_INBOUND_TAG", 400);
    const res = await run("inbounduser", [`--tag=${inboundTag}`], api);
    if (res.stdout.toLowerCase().includes("failed to get inbound user")) throw new XrayCoreError("Inbound tag در Xray پیدا نشد.", "XRAY_INBOUND_NOT_FOUND", 400);
  }
  return { ok: true, version, ...(inboundTag ? { inboundTag } : {}) };
}

export async function addXrayVlessUser(params: {
  apiAddress: string;
  inboundTag: string;
  inboundPort: number;
  user: XrayInboundUser;
}): Promise<void> {
  if (!/^[A-Za-z0-9._-]{1,64}$/.test(params.inboundTag)) throw new XrayCoreError("Inbound tag نامعتبر است.", "XRAY_INVALID_INBOUND_TAG", 400);
  if (!Number.isInteger(params.inboundPort) || params.inboundPort < 1 || params.inboundPort > 65535) throw new XrayCoreError("پورت inbound نامعتبر است.", "XRAY_INVALID_INBOUND_PORT", 400);
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(params.user.uuid)) throw new XrayCoreError("UUID نامعتبر است.", "XRAY_INVALID_UUID", 400);
  if (!/^sonic-[0-9a-f-]{12,64}@client$/.test(params.user.email)) throw new XrayCoreError("شناسهٔ آمار کاربر نامعتبر است.", "XRAY_INVALID_EMAIL", 400);
  if (params.user.flow && params.user.flow !== "xtls-rprx-vision") throw new XrayCoreError("Flow پشتیبانی نمی‌شود.", "XRAY_INVALID_FLOW", 400);

  const dir = await mkdtemp(join(tmpdir(), "sonic-xray-"));
  const file = join(dir, "add-user.json");
  const payload = {
    inbounds: [{
      tag: params.inboundTag,
      port: params.inboundPort,
      protocol: "vless",
      settings: {
        clients: [{ id: params.user.uuid, email: params.user.email, level: 0, ...(params.user.flow ? { flow: params.user.flow } : {}) }],
        decryption: "none",
      },
    }],
  };
  try {
    await writeFile(file, JSON.stringify(payload), { mode: 0o600, flag: "wx" });
    const result = await run("adu", [file], params.apiAddress);
    const count = /Added\s+(\d+)\s+user\(s\)\s+in total/i.exec(result.stdout);
    if (!count || Number(count[1]) !== 1 || /unsupported inbound type|failed to/i.test(result.stdout)) {
      throw new XrayCoreError("Xray API کاربر را اضافه نکرد؛ inbound باید VLESS باشد و API پاسخ Added 1 user بدهد.", "XRAY_ADD_USER_FAILED", 502);
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

export async function removeXrayUser(params: { apiAddress: string; inboundTag: string; email: string }): Promise<void> {
  if (!/^[A-Za-z0-9._-]{1,64}$/.test(params.inboundTag)) throw new XrayCoreError("Inbound tag نامعتبر است.", "XRAY_INVALID_INBOUND_TAG", 400);
  if (!/^sonic-[0-9a-f-]{12,64}@client$/.test(params.email)) throw new XrayCoreError("شناسهٔ آمار کاربر نامعتبر است.", "XRAY_INVALID_EMAIL", 400);
  await run("rmu", [`--tag=${params.inboundTag}`, params.email], params.apiAddress);
}

export async function queryXrayUserTraffic(params: { apiAddress: string; email: string }): Promise<{ uplinkBytes: bigint; downlinkBytes: bigint }> {
  if (!/^sonic-[0-9a-f-]{12,64}@client$/.test(params.email)) throw new XrayCoreError("شناسهٔ آمار کاربر نامعتبر است.", "XRAY_INVALID_EMAIL", 400);
  const result = await run("statsquery", ["-pattern", `user>>>${params.email}>>>traffic>>>`], params.apiAddress);
  try {
    const parsed = JSON.parse(result.stdout) as { stat?: Array<{ name: string; value?: string | number }> };
    let uplinkBytes = BigInt(0);
    let downlinkBytes = BigInt(0);
    for (const stat of parsed.stat ?? []) {
      if (!stat.name.startsWith(`user>>>${params.email}>>>traffic>>>`)) continue;
      const value = BigInt(String(stat.value ?? "0"));
      if (stat.name.endsWith(">>>uplink")) uplinkBytes = value;
      if (stat.name.endsWith(">>>downlink")) downlinkBytes = value;
    }
    return { uplinkBytes, downlinkBytes };
  } catch {
    throw new XrayCoreError("پاسخ StatsService قابل‌خواندن نیست.", "XRAY_STATS_PARSE_ERROR", 502);
  }
}
