import { isIP } from "node:net";

export type XrayTransportMode = "reality" | "xhttp_tls";

export interface XrayCustomProfileInput {
  name: string;
  address: string;
  port: number;
  uuid: string;
  sni: string;
  transportMode: XrayTransportMode;
  realityPublicKey?: string;
  realityShortId?: string;
  realityFingerprint?: string;
  xhttpPath?: string;
}

export interface XrayCustomProfile {
  remarks: string;
  log: { loglevel: "warning" };
  dns: {
    servers: string[];
    queryStrategy: "UseIP";
    disableFallback: true;
    disableFallbackIfMatch: true;
    tag: "dns-inbound";
  };
  inbounds: Array<Record<string, unknown>>;
  outbounds: Array<Record<string, unknown>>;
  routing: { domainStrategy: "AsIs"; rules: Array<Record<string, unknown>> };
  stats: Record<string, never>;
  policy: Record<string, unknown>;
}

function validAddress(value: string): boolean {
  if (!value || value.length > 253 || /[\s/@?#]/.test(value)) return false;
  if (isIP(value)) return true;
  return /^(?=.{1,253}$)([A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z]{2,63}$/.test(value);
}

function validSni(value: string): boolean {
  return validAddress(value);
}

export function buildXrayCustomProfile(input: XrayCustomProfileInput): XrayCustomProfile {
  if (!validAddress(input.address)) throw new Error("INVALID_XRAY_ADDRESS");
  if (!validSni(input.sni)) throw new Error("INVALID_XRAY_SNI");
  if (!Number.isInteger(input.port) || input.port < 1 || input.port > 65535) throw new Error("INVALID_XRAY_PORT");
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.uuid)) throw new Error("INVALID_XRAY_UUID");

  const streamSettings: Record<string, unknown> = {
    network: input.transportMode === "reality" ? "tcp" : "xhttp",
    security: input.transportMode === "reality" ? "reality" : "tls",
  };

  if (input.transportMode === "reality") {
    if (!input.realityPublicKey || !/^[A-Za-z0-9_-]{20,100}$/.test(input.realityPublicKey)) throw new Error("INVALID_REALITY_PUBLIC_KEY");
    if (!input.realityShortId || !/^(?:[0-9a-fA-F]{2}){0,8}$/.test(input.realityShortId)) throw new Error("INVALID_REALITY_SHORT_ID");
    streamSettings.realitySettings = {
      serverName: input.sni,
      fingerprint: input.realityFingerprint || "chrome",
      password: input.realityPublicKey,
      shortId: input.realityShortId,
      spiderX: "/",
    };
  } else {
    streamSettings.tlsSettings = {
      serverName: input.sni,
      fingerprint: input.realityFingerprint || "chrome",
      alpn: ["h2", "http/1.1"],
      allowInsecure: false,
    };
    streamSettings.xhttpSettings = {
      host: input.sni,
      path: input.xhttpPath || "/",
      mode: "packet-up",
    };
  }

  return {
    remarks: input.name.slice(0, 96),
    log: { loglevel: "warning" },
    dns: {
      servers: ["https://1.1.1.1/dns-query", "https://9.9.9.9/dns-query"],
      queryStrategy: "UseIP",
      disableFallback: true,
      disableFallbackIfMatch: true,
      tag: "dns-inbound",
    },
    inbounds: [
      {
        tag: "socks-in",
        listen: "127.0.0.1",
        port: 10808,
        protocol: "socks",
        settings: { auth: "noauth", udp: true, ip: "127.0.0.1" },
        sniffing: { enabled: true, destOverride: ["http", "tls", "quic"], routeOnly: true },
      },
      {
        tag: "http-in",
        listen: "127.0.0.1",
        port: 10809,
        protocol: "http",
        settings: { auth: "noauth", allowTransparent: false },
        sniffing: { enabled: true, destOverride: ["http", "tls"], routeOnly: true },
      },
    ],
    outbounds: [
      {
        tag: "sonic-proxy",
        protocol: "vless",
        settings: {
          address: input.address,
          port: input.port,
          id: input.uuid,
          encryption: "none",
          ...(input.transportMode === "reality" ? { flow: "xtls-rprx-vision" } : {}),
        },
        streamSettings,
        mux: { enabled: false },
      },
      { tag: "sonic-direct", protocol: "freedom", settings: {} },
      { tag: "sonic-block", protocol: "blackhole", settings: { response: { type: "http" } } },
    ],
    routing: {
      domainStrategy: "AsIs",
      rules: [
        { type: "field", inboundTag: ["dns-inbound"], outboundTag: "sonic-proxy" },
        { type: "field", ip: ["geoip:private"], outboundTag: "sonic-direct" },
        { type: "field", protocol: ["bittorrent"], outboundTag: "sonic-block" },
        { type: "field", inboundTag: ["socks-in", "http-in"], outboundTag: "sonic-proxy" },
      ],
    },
    stats: {},
    policy: {
      levels: { "0": { statsUserUplink: true, statsUserDownlink: true } },
      system: { statsInboundUplink: true, statsInboundDownlink: true },
    },
  };
}

export function buildCustomSubscriptionDocument(profiles: XrayCustomProfile[]): string {
  if (profiles.length === 0) throw new Error("NO_PROVISIONED_PROFILES");
  if (profiles.length > 64) throw new Error("TOO_MANY_PROFILES");
  return JSON.stringify(profiles);
}
