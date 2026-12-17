#!/usr/bin/env bash
# Sonic Panel — first-time VLESS/REALITY node installation on a FRESH Debian/Ubuntu VPS.
# Read docs/STAGE3A-VPS-RUNBOOK.md before running. Never run on an existing Xray node.
# Example (NO enrollment secret in shell history or process arguments):
#   sudo PANEL_URL=https://panel.example.org PUBLIC_HOST=de1.example.org \
#     SNI=www.microsoft.com PORT=443 INBOUND_TAG=vless-reality-in \
#     bash /root/sonic-kit/install-xray-node.sh
# At the prompt, paste the 24-hour, one-time token copied from the admin panel.
set -euo pipefail
umask 077

VERSION="v26.11.9"
PANEL_URL="${PANEL_URL:-}"
PUBLIC_HOST="${PUBLIC_HOST:-}"
SNI="${SNI:-www.microsoft.com}"
PORT="${PORT:-443}"
INBOUND_TAG="${INBOUND_TAG:-vless-reality-in}"
XRAY_API="127.0.0.1:10085"
SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)"
ARCHIVE=""
WORK=""
INSTALLED="false"
ENROLLED="false"

abort() { printf 'ERROR: %s\n' "$*" >&2; exit 1; }
cleanup() {
  local result="$?"
  if [[ -n "$WORK" ]]; then rm -rf -- "$WORK"; fi
  if [[ "$result" -ne 0 && "$INSTALLED" == "true" && "$ENROLLED" != "true" ]]; then
    systemctl disable --now xray.service >/dev/null 2>&1 || true
    printf 'Xray was stopped after failed setup. Resolve the error before enrolling; do not share an unverified link.\n' >&2
  fi
}
trap cleanup EXIT

[[ "$EUID" -eq 0 ]] || abort 'Run this script as root using sudo.'
[[ -d /run/systemd/system ]] || abort 'Systemd is required; use a fresh Ubuntu/Debian VPS, not a sandbox container.'
[[ -r /etc/os-release ]] || abort 'Cannot identify the OS.'
# shellcheck source=/dev/null
. /etc/os-release
case "${ID:-}" in ubuntu|debian) ;; *) abort 'Only Debian and Ubuntu are supported by this installer.' ;; esac
[[ "$PANEL_URL" =~ ^https://([A-Za-z0-9.-]+|\[[0-9a-fA-F:]+\])(:[0-9]{1,5})?$ ]] || abort 'PANEL_URL must be the production HTTPS origin with no path, query, userinfo, or trailing slash.'
[[ "$PUBLIC_HOST" =~ ^[a-zA-Z0-9.-]{4,253}$ ]] || abort 'PUBLIC_HOST must be a valid public hostname or IPv4 address.'
[[ "$SNI" =~ ^[a-zA-Z0-9.-]{4,253}$ ]] || abort 'SNI must be a hostname supported by the selected REALITY target.'
# 443 is the expected REALITY port; the xray unit grants only CAP_NET_BIND_SERVICE for ports < 1024.
[[ "$PORT" =~ ^[0-9]{2,5}$ ]] && ((PORT >= 80 && PORT <= 65535 && PORT != 10085 && PORT != 22)) || abort 'PORT must be 80–65535 (443 recommended) and must not be SSH/22 or the management port 10085.'
[[ "$INBOUND_TAG" =~ ^[A-Za-z0-9._-]{1,64}$ ]] || abort 'INBOUND_TAG contains unsupported characters.'
[[ -f "$SCRIPT_DIR/sonic-node-agent.sh" && -f "$SCRIPT_DIR/sonic-node-agent.service" ]] || abort 'Copy install-xray-node.sh, sonic-node-agent.sh, and sonic-node-agent.service into the same directory on this VPS.'
[[ "$(stat -c '%u' "$SCRIPT_DIR" "$SCRIPT_DIR/sonic-node-agent.sh" "$SCRIPT_DIR/sonic-node-agent.service" | sort -u)" == 0 ]] || abort 'The installation directory and agent files must be root-owned.'
[[ ! -e /usr/local/bin/xray && ! -e /usr/local/etc/xray/config.json && ! -e /etc/systemd/system/xray.service && ! -e /lib/systemd/system/xray.service ]] || abort 'Xray is already installed. Refusing to overwrite an existing service or client database.'

for tool in curl jq unzip sha256sum openssl ss flock; do
  if ! command -v "$tool" >/dev/null 2>&1; then
    apt-get update -qq
    DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends ca-certificates curl jq unzip openssl iproute2 util-linux
    break
  fi
done
for tool in curl jq unzip sha256sum openssl ss flock; do command -v "$tool" >/dev/null || abort "Missing tool: $tool"; done
if ss -ltn | awk '{print $4}' | grep -qE ":(${PORT}|10085)$"; then abort 'Xray listening port or loopback API port is already occupied.'; fi

case "$(uname -m)" in
  x86_64|amd64)
    ARCHIVE="Xray-linux-64.zip"
    CHECKSUM="b651f7e1d9966ee2c1b1ee1bf8b52c72771824d3065dce96bbc8bcc19ed95f82" ;;
  aarch64|arm64)
    ARCHIVE="Xray-linux-arm64-v8a.zip"
    CHECKSUM="64ed6858982a7f5eb85d88b811089063bd4f17561f4c8f44e0f1dc8e6f6430be" ;;
  *) abort 'Only x86_64 and arm64 are supported by this pinned installation bundle.' ;;
esac
WORK="$(mktemp -d /tmp/sonic-node-install.XXXXXXXX)"
chmod 700 "$WORK"
printf '[1/7] Downloading pinned Xray %s, verifying SHA-256...\n' "$VERSION"
curl --fail --silent --show-error --location --max-redirs 3 --proto '=https' --proto-redir '=https' \
  --connect-timeout 10 --max-time 180 \
  --output "$WORK/$ARCHIVE" "https://github.com/XTLS/Xray-core/releases/download/$VERSION/$ARCHIVE"
printf '%s  %s\n' "$CHECKSUM" "$WORK/$ARCHIVE" | sha256sum --check --status || abort 'Xray release checksum mismatch; refusing installation.'
unzip -j -q "$WORK/$ARCHIVE" xray geoip.dat geosite.dat -d "$WORK/unpacked"
"$WORK/unpacked/xray" version | grep -F "Xray ${VERSION#v} " >/dev/null || abort 'Release version did not match pinned version.'

printf '[2/7] Preparing dedicated xray service user and protected config...\n'
if ! getent group xray >/dev/null; then groupadd --system xray; fi
if ! id xray >/dev/null 2>&1; then useradd --system --gid xray --no-create-home --shell /usr/sbin/nologin xray; fi
install -d -o root -g xray -m 0750 /usr/local/etc/xray
install -d -o root -g root -m 0755 /usr/local/share/xray
install -o root -g root -m 0755 "$WORK/unpacked/xray" /usr/local/bin/xray
install -o root -g root -m 0644 "$WORK/unpacked/geoip.dat" /usr/local/share/xray/geoip.dat
install -o root -g root -m 0644 "$WORK/unpacked/geosite.dat" /usr/local/share/xray/geosite.dat
/usr/local/bin/xray x25519 > "$WORK/keypair"
awk -F': ' '/^PrivateKey:/{print $2}' "$WORK/keypair" > "$WORK/private"
PUBLIC_KEY="$(awk -F': ' '/^Password \(PublicKey\):/{print $2}' "$WORK/keypair")"
[[ "$(tr -d '\r\n' < "$WORK/private" | wc -c)" -eq 43 && "$PUBLIC_KEY" =~ ^[A-Za-z0-9_-]{43}$ ]] || abort 'Cannot parse Xray x25519 PrivateKey / Password (PublicKey) output; installation stopped.'
SHORT_ID="$(openssl rand -hex 8)"
# A private key is passed as a 0700-file to jq, never as a process argument or external request.
jq -n --rawfile private "$WORK/private" --arg sni "$SNI" --arg tag "$INBOUND_TAG" --arg short "$SHORT_ID" --argjson port "$PORT" '{
  log: {loglevel: "warning"},
  inbounds: [
    { tag: $tag, listen: "0.0.0.0", port: $port, protocol: "vless",
      settings: {clients: [], decryption: "none"},
      streamSettings: {network: "tcp", security: "reality", realitySettings: {
        show: false, dest: ($sni + ":443"), serverNames: [$sni],
        privateKey: ($private | rtrimstr("\n")), shortIds: [$short]
      }},
      sniffing: {enabled: true, destOverride: ["http", "tls", "quic"], routeOnly: true}
    },
    {tag: "api", listen: "127.0.0.1", port: 10085, protocol: "dokodemo-door", settings: {address: "127.0.0.1"}}
  ],
  outbounds: [{tag: "direct", protocol: "freedom"}, {tag: "blocked", protocol: "blackhole"}],
  routing: {domainStrategy: "AsIs", rules: [
    {type: "field", inboundTag: ["api"], outboundTag: "api"},
    # Defense in depth: customers must never reach the node loopback API, LAN, or cloud metadata
    # (169.254.169.254) through the tunnel, independent of freedom built-in final rules.
    {type: "field", ip: ["geoip:private"], outboundTag: "blocked"},
    {type: "field", protocol: ["bittorrent"], outboundTag: "blocked"}
  ]},
  stats: {}, policy: {levels: {"0": {statsUserUplink: true, statsUserDownlink: true}},
    system: {statsInboundUplink: true, statsInboundDownlink: true}},
  api: {tag: "api", services: ["HandlerService", "StatsService"]}
}' > "$WORK/config.json"
install -o root -g xray -m 0640 "$WORK/config.json" /usr/local/etc/xray/config.json

printf '[3/7] Testing config with the real restricted service user...\n'
runuser -u xray -- env XRAY_LOCATION_ASSET=/usr/local/share/xray \
  /usr/local/bin/xray run -test -config /usr/local/etc/xray/config.json >/dev/null || abort 'Xray config cannot be loaded as the xray service user.'
cat > /etc/systemd/system/xray.service <<'UNIT'
[Unit]
Description=Sonic Xray-core node
After=network-online.target
Wants=network-online.target
[Service]
Type=simple
User=xray
Group=xray
ExecStart=/usr/local/bin/xray run -config /usr/local/etc/xray/config.json
Environment=XRAY_LOCATION_ASSET=/usr/local/share/xray
Restart=on-failure
RestartSec=3
LimitNOFILE=1048576
NoNewPrivileges=true
AmbientCapabilities=CAP_NET_BIND_SERVICE
CapabilityBoundingSet=CAP_NET_BIND_SERVICE
PrivateTmp=true
ProtectHome=true
ProtectSystem=strict
ProtectKernelTunables=true
ProtectControlGroups=true
[Install]
WantedBy=multi-user.target
UNIT
chmod 644 /etc/systemd/system/xray.service
INSTALLED="true"
systemctl daemon-reload
systemctl enable --now xray.service >/dev/null
for i in $(seq 1 25); do
  if systemctl is-active --quiet xray.service && /usr/local/bin/xray api statsquery --server="$XRAY_API" -pattern sonic-probe >/dev/null 2>&1; then break; fi
  sleep 0.3
done
systemctl is-active --quiet xray.service || abort 'Xray did not start; see journalctl -u xray.service.'
/usr/local/bin/xray api statsquery --server="$XRAY_API" -pattern sonic-probe >/dev/null || abort 'Local Xray API is unavailable.'
/usr/local/bin/xray api inbounduser --server="$XRAY_API" "-tag=$INBOUND_TAG" >/dev/null || abort 'The configured VLESS inbound cannot be queried.'
ss -ltn | awk '{print $4}' | grep -qE '^127\.0\.0\.1:10085$' || abort 'Xray API is not listening on 127.0.0.1:10085.'
if ss -ltn | awk '{print $4}' | grep -qE '^(0\.0\.0\.0|\[::\]|\*):10085$'; then abort 'Xray API was exposed publicly!'; fi

printf '[4/7] Verifying server traffic port and existing firewall rules...\n'
if command -v ufw >/dev/null && ufw status 2>/dev/null | grep -q '^Status: active'; then
  ufw allow "$PORT/tcp" >/dev/null
  printf 'UFW rule for TCP/%s added. SSH rules were not modified.\n' "$PORT"
else
  printf 'UFW is not active. Ensure TCP/%s is allowed in the VPS provider firewall; API/10085 stays loopback only.\n' "$PORT"
fi

printf '[5/7] Enrolling with your HTTPS Sonic Panel (only public key + shortId leave the VPS)...\n'
[[ -r /dev/tty ]] || abort 'An interactive terminal is required for the one-time enrollment token.'
printf 'Paste one-time enrollment token (input hidden): ' > /dev/tty
IFS= read -r -s ENROLL_TOKEN < /dev/tty || abort 'Enrollment token was not entered.'
printf '\n' > /dev/tty
[[ "$ENROLL_TOKEN" =~ ^[A-Za-z0-9_-]{30,120}$ ]] || abort 'Invalid enrollment token format.'
printf '%s' "$ENROLL_TOKEN" > "$WORK/enroll-token"
unset ENROLL_TOKEN
VERSION_TEXT="$(/usr/local/bin/xray version | sed -n '1p')"
jq -n --rawfile token "$WORK/enroll-token" --arg version "$VERSION_TEXT" --arg tag "$INBOUND_TAG" \
  --arg public "$PUBLIC_KEY" --arg sid "$SHORT_ID" --arg host "$PUBLIC_HOST" \
  --arg sni "$SNI" --argjson port "$PORT" '{
    enrollToken: $token, xrayVersion: $version, inboundTag: $tag, transportMode: "reality",
    realityPublicKey: $public, realityShortIds: [$sid], host: $host, port: $port, sni: $sni
  }' > "$WORK/enroll.json"
status="$(curl --silent --show-error --proto '=https' --connect-timeout 8 --max-time 25 \
  --header 'Content-Type: application/json' --data-binary @"$WORK/enroll.json" \
  --output "$WORK/enroll-response.json" --write-out '%{http_code}' "$PANEL_URL/api/nodes/agent/enroll")" || abort 'Cannot reach the panel using trusted HTTPS.'
[[ "$status" == 200 ]] || abort "Panel enrollment rejected (HTTP $status); this script never prints enrollment secrets."
AGENT_TOKEN="$(jq -er '.agentToken | select(type == "string" and test("^[A-Za-z0-9_-]{30,120}$"))' "$WORK/enroll-response.json")" || abort 'Panel enrollment response did not contain a valid Agent credential.'
install -d -o root -g root -m 0700 /etc/sonic-agent
printf '%s\n' "$AGENT_TOKEN" > /etc/sonic-agent/agent.token
chmod 600 /etc/sonic-agent/agent.token
unset AGENT_TOKEN
printf 'PANEL_URL=%s\nXRAY_BIN=/usr/local/bin/xray\nXRAY_API=%s\nXRAY_INBOUND_TAG=%s\n' "$PANEL_URL" "$XRAY_API" "$INBOUND_TAG" > /etc/sonic-agent/node.env
chmod 600 /etc/sonic-agent/node.env
ENROLLED="true"

printf '[6/7] Installing the local Agent protocol 2 service...\n'
install -o root -g root -m 0700 "$SCRIPT_DIR/sonic-node-agent.sh" /usr/local/bin/sonic-node-agent.sh
install -o root -g root -m 0644 "$SCRIPT_DIR/sonic-node-agent.service" /etc/systemd/system/sonic-node-agent.service
systemctl daemon-reload
systemctl enable --now sonic-node-agent.service >/dev/null
systemctl is-active --quiet sonic-node-agent.service || abort 'Agent did not start; see journalctl -u sonic-node-agent.service.'

printf '[7/7] Installation complete. Secrets were not printed.\n'
printf 'Xray: %s | node host: %s:%s | local API: %s\n' "$VERSION_TEXT" "$PUBLIC_HOST" "$PORT" "$XRAY_API"
printf 'Next: observe heartbeat in Sonic Panel; do NOT sell subscriptions before a real client test.\n'
