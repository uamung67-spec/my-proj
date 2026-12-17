export const AGENT_FRESHNESS_MS = 180_000;
export const AGENT_PROTOCOL = "2";

export const transportOptions = [
  { value: "VLESS", label: "VLESS — انتخاب بر اساس نود", mode: null },
  { value: "VLESS Reality", label: "VLESS Reality", mode: "reality" },
  { value: "VLESS XHTTP TLS", label: "VLESS XHTTP + TLS", mode: "xhttp_tls" },
] as const;

export function isManagedTransport(mode: string): boolean {
  return mode === "reality" || mode === "xhttp_tls";
}

export function isAgentReady(node: {
  engineStatus: string;
  status: string;
  agentCoreEpoch: string | null;
  agentLastSeenAt: Date | null;
}, now = Date.now()): boolean {
  const seen = node.agentLastSeenAt?.getTime();
  return node.engineStatus === "ready" && node.status === "online" && Boolean(node.agentCoreEpoch)
    && seen !== undefined && seen >= now - AGENT_FRESHNESS_MS;
}
