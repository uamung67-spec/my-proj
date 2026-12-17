#!/usr/bin/env bash
# Sonic Agent protocol 2. Only the configured local Xray instance can be changed.
set -euo pipefail
umask 077

STATE="${STATE_DIRECTORY:-/var/lib/sonic-agent}"
TOKEN_FILE="${TOKEN_FILE:-/etc/sonic-agent/agent.token}"
PANEL_URL="${PANEL_URL:-$(sed -n 's/^PANEL_URL=//p' /etc/sonic-agent/node.env 2>/dev/null || true)}"
PANEL_URL="${PANEL_URL%/}"
BIN="${XRAY_BIN:-/usr/local/bin/xray}"
API="${XRAY_API:-127.0.0.1:10085}"
LOCAL_TAG="${XRAY_INBOUND_TAG:-vless-reality-in}"
INTERVAL="${INTERVAL:-45}"
log() { printf '%s %s\n' "$(date -u +%FT%TZ)" "$*" >&2; }
fail() { log "$*"; exit 1; }
[[ "$PANEL_URL" =~ ^https://([A-Za-z0-9.-]+|\[[0-9a-fA-F:]+\])(:[0-9]{1,5})?$ ]] || fail 'PANEL_URL must be a plain HTTPS origin.'
[[ "$API" =~ ^(127\.[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}|\[::1\]):[0-9]{1,5}$ ]] || fail 'XRAY_API must listen on loopback.'
[[ "$LOCAL_TAG" =~ ^[A-Za-z0-9._-]{1,64}$ && "$INTERVAL" =~ ^[1-9][0-9]?$ && "$BIN" == /* && -x "$BIN" ]] || fail 'Invalid local Agent settings.'
for command in curl jq flock mktemp systemctl timeout; do command -v "$command" >/dev/null || fail "Missing dependency: $command"; done
mkdir -p "$STATE"
exec 9>"$STATE/agent.lock"
flock -n 9 || fail 'A local Agent is already running.'
work="$(mktemp -d "${RUNTIME_DIRECTORY:-/tmp}/sonic-agent.XXXXXX")"
trap 'rm -rf -- "$work"' EXIT
trap 'exit 0' TERM INT
read -r token < "$TOKEN_FILE" || [[ -n "${token:-}" ]] || fail 'Missing Agent credential.'
[[ "$token" =~ ^[A-Za-z0-9_-]{20,120}$ ]] || fail 'Invalid Agent credential.'
printf 'Authorization: Bearer %s\nContent-Type: application/json\nX-Sonic-Agent-Protocol: 2\n' "$token" > "$work/headers"
unset token

request() {
  local path="$1" data="$2" epoch="${3:-}" status
  status="$(curl --silent --show-error --proto '=https' --connect-timeout 6 --max-time 16 --max-filesize 2097152 \
    --header "@$work/headers" --header "X-Sonic-Core-Epoch: $epoch" \
    --data-binary @- --output "$work/response" --write-out '%{http_code}' "$PANEL_URL$path" <<< "$data")" || return 1
  [[ "$status" == 200 ]]
}
xray_api() {
  local operation="$1"; shift
  timeout 8 "$BIN" api "$operation" "--server=$API" -t 3 "$@" 2>/dev/null
}
core_epoch() {
  systemctl is-active --quiet xray && systemctl show xray --property=InvocationID --value
}
inbound_users() {
  xray_api inbounduser "-tag=$LOCAL_TAG" | jq -c -e 'if (type == "object") and ((.users // []) | type == "array") then (.users // []) else error("invalid response") end'
}
find_user() {
  inbound_users | jq -c --arg email "$1" 'map(select(.email == $email))'
}
match_user() {
  jq -e --arg uuid "$2" --arg flow "$3" 'length == 1 and .[0].account.id == $uuid and (.[0].account.flow // "") == $flow' <<< "$1" >/dev/null
}

apply_add() {
  local uuid="$1" email="$2" flow="$3" port="$4" before payload after
  before="$(find_user "$email")" || { printf 'CORE_UNAVAILABLE'; return; }
  if [[ "$before" != '[]' ]]; then
    if match_user "$before" "$uuid" "$flow"; then printf 'OK'; else printf 'IDENTITY_MISMATCH'; fi
    return
  fi
  payload="$(jq -cn --arg tag "$LOCAL_TAG" --argjson port "$port" --arg id "$uuid" --arg email "$email" --arg flow "$flow" \
    '{inbounds:[{tag:$tag,port:$port,protocol:"vless",settings:{decryption:"none",clients:[({id:$id,email:$email,level:0}+ (if $flow=="" then {} else {flow:$flow} end))]}}]}')" || { printf 'CORE_REJECTED'; return; }
  xray_api adu stdin: <<< "$payload" >/dev/null || true
  after="$(find_user "$email")" || { printf 'CORE_UNAVAILABLE'; return; }
  if match_user "$after" "$uuid" "$flow"; then printf 'OK'; else printf 'CORE_REJECTED'; fi
}

read_stats() {
  xray_api statsquery -pattern "$1" | jq -c -e '
    if (type != "object") or ((.stat // []) | type != "array") then error("invalid response") else
    [.stat[]? | select(.name | type == "string")
      | (.name | capture("^user>>>(?<email>sonic-[0-9a-f-]{36}@client)>>>traffic>>>(?<dir>uplink|downlink)$")) as $name
      | $name + {value: ((.value // 0) | tonumber)}]
      | group_by(.email) | map({email: .[0].email,
          uplinkBytes: (map(select(.dir == "uplink") | .value) | max // 0),
          downlinkBytes: (map(select(.dir == "downlink") | .value) | max // 0)})
    end'
}
sample_user() {
  read_stats "user>>>$1>>>traffic>>>" | jq -c -e --arg email "$1" 'map(select(.email == $email)) | .[0] // {uplinkBytes:0,downlinkBytes:0} | del(.email)'
}

apply_remove() {
  local email="$1" before before_stats after after_stats
  before="$(find_user "$email")" || { printf '{"reason":"CORE_UNAVAILABLE"}'; return; }
  before_stats="$(sample_user "$email")" || { printf '{"reason":"STATS_UNAVAILABLE"}'; return; }
  if [[ "$before" != '[]' ]]; then xray_api rmu "-tag=$LOCAL_TAG" "$email" >/dev/null || true; fi
  after="$(find_user "$email")" || { printf '{"reason":"CORE_UNAVAILABLE"}'; return; }
  if [[ "$after" != '[]' ]]; then printf '{"reason":"CORE_REJECTED"}'; return; fi
  # Some releases preserve counters after removal, others may omit the entry.
  after_stats="$(sample_user "$email")" || after_stats="$before_stats"
  jq -cn --argjson a "$before_stats" --argjson b "$after_stats" \
    '{uplinkBytes: ([$a.uplinkBytes,$b.uplinkBytes]|max), downlinkBytes: ([$a.downlinkBytes,$b.downlinkBytes]|max)}'
}

valid_queue() {
  jq -e --arg tag "$LOCAL_TAG" --arg epoch "$1" '
    def config_id: type=="number" and .>=1 and .<=2147483647 and floor==.;
    def guid: type=="string" and test("^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$");
    def email: type=="string" and test("^sonic-[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}@client$");
    .inboundTag==$tag and .coreEpoch==$epoch and (.inboundPort| config_id and .<=65535) and
    (.add|type=="array" and length<=48 and all(.[]; (.configId|config_id) and (.commandId|guid) and (.uuid|guid) and (.email|email) and (.flow=="" or .flow=="xtls-rprx-vision"))) and
    (.remove|type=="array" and length<=48 and all(.[]; (.configId|config_id) and (.commandId|guid) and (.email|email)))
  ' "$work/response" >/dev/null
}

flush_report() {
  [[ -f "$STATE/report.json" ]] || return 0
  local previous
  previous="$(jq -er '.coreEpoch' "$STATE/report.json")" || return 1
  if [[ "$previous" != "$1" ]]; then
    # Do not acknowledge operations performed against a process that no longer exists.
    log 'Xray restarted; outdated acknowledgements discarded. The panel will reissue unconfirmed work.'
    rm -f -- "$STATE/report.json"
    return 0
  fi
  request /api/nodes/agent/report "$(cat "$STATE/report.json")" "$1" || return 1
  rm -f -- "$STATE/report.json"
}

cycle() {
  local epoch running version cpu ram hb tag port entry cid cmd uuid email flow outcome
  epoch="$(core_epoch 2>/dev/null || true)"
  running=false
  if [[ "$epoch" =~ ^[a-f0-9]{32}$ && "$epoch" =~ [1-9a-f] ]] && inbound_users >/dev/null && read_stats 'sonic-healthcheck-never-match' >/dev/null; then running=true; fi
  version="$("$BIN" version 2>/dev/null | sed -n '1p')"
  version="${version:-Xray}"
  cpu="$(awk '/^cpu / {total=$2+$3+$4+$5+$6+$7+$8+$9; if(total>0) printf "%d", 100*(total-$5-$6)/total; else print 0; exit}' /proc/stat)"
  ram="$(awk '/MemTotal:/{t=$2} /MemAvailable:/{a=$2} END{if(t && a>0) printf "%d",(t-a)*100/t; else print 0}' /proc/meminfo)"
  hb="$(jq -cn --arg epoch "$epoch" --arg v "${version:0:80}" --argjson r "$running" --argjson c "${cpu:-0}" --argjson m "${ram:-0}" \
    '{xrayVersion:$v,xrayRunning:$r,cpuPercent:$c,ramPercent:$m} + (if $r then {coreEpoch:$epoch} else {} end)')"
  request /api/nodes/agent/heartbeat "$hb" || return 1
  [[ "$running" == true ]] || return 0
  flush_report "$epoch" || return 1
  request /api/nodes/agent/pending '{}' "$epoch" || return 1
  valid_queue "$epoch" || { log 'Refused mismatched or invalid commands.'; return 1; }
  cp "$work/response" "$work/commands"
  port="$(jq -r '.inboundPort' "$work/commands")"
  tag="$LOCAL_TAG"
  : > "$work/removed"; : > "$work/failedRemove"; : > "$work/added"; : > "$work/failedAdd"
  while IFS= read -r entry; do
    cid="$(jq -r '.configId' <<< "$entry")"; cmd="$(jq -r '.commandId' <<< "$entry")"; email="$(jq -r '.email' <<< "$entry")"
    outcome="$(apply_remove "$email")"
    if jq -e 'has("reason")' <<< "$outcome" >/dev/null; then
      jq -cn --argjson id "$cid" --arg c "$cmd" --argjson info "$outcome" '{configId:$id,commandId:$c}+$info' >> "$work/failedRemove"
    else
      jq -cn --argjson id "$cid" --arg c "$cmd" --argjson info "$outcome" '{configId:$id,commandId:$c}+$info' >> "$work/removed"
    fi
  done < <(jq -c '.remove[]' "$work/commands")
  while IFS= read -r entry; do
    cid="$(jq -r '.configId' <<< "$entry")"; cmd="$(jq -r '.commandId' <<< "$entry")"; email="$(jq -r '.email' <<< "$entry")"
    uuid="$(jq -r '.uuid' <<< "$entry")"; flow="$(jq -r '.flow' <<< "$entry")"
    outcome="$(apply_add "$uuid" "$email" "$flow" "$port")"
    if [[ "$outcome" == OK ]]; then
      jq -cn --argjson id "$cid" --arg c "$cmd" --arg email "$email" '{configId:$id,commandId:$c,email:$email}' >> "$work/added"
    else
      jq -cn --argjson id "$cid" --arg c "$cmd" --arg reason "$outcome" '{configId:$id,commandId:$c,reason:$reason}' >> "$work/failedAdd"
    fi
  done < <(jq -c '.add[]' "$work/commands")
  [[ "$(core_epoch 2>/dev/null || true)" == "$epoch" && -n "$tag" ]] || { log 'Xray changed during the batch; no acknowledgement sent.'; return 1; }
  jq -cn --arg epoch "$epoch" --slurpfile a "$work/added" --slurpfile f "$work/failedAdd" --slurpfile r "$work/removed" --slurpfile fr "$work/failedRemove" \
    '{coreEpoch:$epoch,added:$a,failedAdd:$f,removed:$r,failedRemove:$fr}' > "$STATE/report.tmp"
  mv -f -- "$STATE/report.tmp" "$STATE/report.json"
  flush_report "$epoch" || return 1
  if read_stats 'user>>>' > "$work/stats" && [[ "$(core_epoch 2>/dev/null || true)" == "$epoch" ]]; then
    while IFS= read -r sample; do
      request /api/nodes/agent/report "$sample" "$epoch" || return 1
    done < <(jq -c --arg e "$epoch" '. as $rows | range(0;length;200) as $i | {coreEpoch:$e,traffic:$rows[$i:$i+200]}' "$work/stats")
  fi
}

while true; do
  cycle || log 'Synchronization unavailable; retrying on the next poll.'
  sleep "$INTERVAL"
done
