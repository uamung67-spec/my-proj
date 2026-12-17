import "dotenv/config";
import assert from "node:assert/strict";
import { execFile as execFileCallback, spawn, type ChildProcess } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { createServer as createHttpServer } from "node:http";
import { createServer as createTcpServer, connect } from "node:net";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { promisify } from "node:util";
import { buildXrayCustomProfile } from "../src/lib/xray-config";

const execFile = promisify(execFileCallback);
const delay = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
const binary = process.env.XRAY_BIN ? resolve(process.env.XRAY_BIN) : "";
const version = "26.11.9";
let passed = 0;
function check(name: string, condition: boolean) {
  assert.ok(condition, name);
  passed++;
  console.log(`PASS ${String(passed).padStart(2, "0")} ${name}`);
}

async function reservePort(): Promise<number> {
  const server = createTcpServer();
  await new Promise<void>((ok, reject) => server.listen(0, "127.0.0.1", () => ok()).once("error", reject));
  const address = server.address();
  if (typeof address !== "object" || !address) throw new Error("Failed to allocate a test port");
  await new Promise<void>((ok) => server.close(() => ok()));
  return address.port;
}
async function runXray(args: string[], input?: string) {
  if (input === undefined) return (await execFile(binary, args, { timeout: 12_000, maxBuffer: 1024 * 1024, env: process.env })).stdout;
  return await new Promise<string>((ok, reject) => {
    const child = spawn(binary, args, { stdio: ["pipe", "pipe", "pipe"], env: process.env });
    let stdout = "", stderr = "";
    const timer = setTimeout(() => { child.kill("SIGKILL"); reject(new Error("Xray CLI timed out")); }, 12_000);
    child.stdout.on("data", (chunk: Buffer) => { stdout += chunk.toString(); });
    child.stderr.on("data", (chunk: Buffer) => { stderr += chunk.toString(); });
    child.on("error", (error) => { clearTimeout(timer); reject(error); });
    child.on("close", (code) => { clearTimeout(timer); code === 0 ? ok(stdout) : reject(new Error(`Xray API exited ${code}: ${stderr.slice(0, 300)}`)); });
    child.stdin.end(input);
  });
}
async function waitApi(port: number) {
  for (let i = 0; i < 70; i++) {
    try { await runXray(["api", "statsquery", `--server=127.0.0.1:${port}`, "-pattern", "sonic-probe-does-not-exist"]); return; }
    catch { await delay(180); }
  }
  throw new Error("Local Xray API did not become ready");
}
async function waitPort(port: number) {
  for (let i = 0; i < 70; i++) {
    const available = await new Promise<boolean>((ok) => {
      const client = connect({ host: "127.0.0.1", port }, () => { client.destroy(); ok(true); });
      client.once("error", () => ok(false));
      client.setTimeout(450, () => { client.destroy(); ok(false); });
    });
    if (available) return;
    await delay(150);
  }
  throw new Error(`Local Xray client port ${port} did not open`);
}
async function stop(child: ChildProcess | undefined) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return;
  child.kill("SIGTERM");
  await Promise.race([new Promise((ok) => child.once("exit", ok)), delay(4000)]);
  if (child.exitCode === null && child.signalCode === null) child.kill("SIGKILL");
}

async function main() {
  assert.equal(process.env.SONIC_LOCAL_TEST, "1", "This real-core test runs only with explicit SONIC_LOCAL_TEST=1");
  assert.ok(binary.startsWith("/") && binary.startsWith("/tmp/"), "For this sandbox use a verified official Xray binary under /tmp");
  const binVersion = (await runXray(["version"])).split("\n")[0];
  check("pinned official Xray version available", binVersion.includes(`Xray ${version} `));
  const dir = await mkdtemp(join(tmpdir(), "sonic-real-xray-"));
  const ids = [randomUUID(), randomUUID()];
  const emails = ids.map((id) => `sonic-${id}@client`);
  const serverPort = await reservePort(), apiPort = await reservePort();
  const socksPorts = [await reservePort(), await reservePort()];
  const httpPorts = [await reservePort(), await reservePort()];
  const keyOutput = await runXray(["x25519"]);
  const priv = keyOutput.match(/^PrivateKey:\s*(\S+)$/m)?.[1];
  const pub = keyOutput.match(/^Password \(PublicKey\):\s*(\S+)$/m)?.[1];
  const sid = randomBytes(8).toString("hex");
  assert.ok(priv && pub && /^[A-Za-z0-9_-]{43}$/.test(pub), "Cannot parse pinned Xray REALITY keypair");
  const fixture = createHttpServer((req, res) => {
    if (req.url === "/bytes") {
      res.setHeader("Content-Type", "application/octet-stream");
      res.end(Buffer.alloc(7 * 1024 * 1024, 42));
    } else if (req.url === "/hold") {
      res.setHeader("Content-Type", "text/plain");
      let sent = 0;
      const timer = setInterval(() => {
        if (res.destroyed || ++sent > 45) { clearInterval(timer); res.end(); return; }
        res.write(`chunk-${sent}\n`);
      }, 110);
      res.on("close", () => clearInterval(timer));
    } else { res.statusCode = 404; res.end(); }
  });
  let server: ChildProcess | undefined;
  const clients: ChildProcess[] = [];
  try {
    await new Promise<void>((ok) => fixture.listen(0, "127.0.0.1", () => ok()));
    const fixtureAddress = fixture.address();
    if (typeof fixtureAddress !== "object" || !fixtureAddress) throw new Error("Missing local HTTP fixture port");
    const target = `http://127.0.0.1:${fixtureAddress.port}`;
    const direct = await execFile("curl", ["-sS", "-f", "--max-time", "5", "--noproxy", "*", `${target}/bytes`], { timeout: 7_000, maxBuffer: 12 * 1024 * 1024 });
    check("local fixture serves the test payload directly", direct.stdout.length === 7 * 1024 * 1024);
    const config = {
      log: { loglevel: "info" },
      inbounds: [
        { tag: "sonic-stage3a", listen: "127.0.0.1", port: serverPort, protocol: "vless", settings: { clients: [], decryption: "none" },
          streamSettings: { network: "tcp", security: "reality", realitySettings: { show: false, dest: "www.microsoft.com:443", serverNames: ["www.microsoft.com"], privateKey: priv, shortIds: [sid] } } },
        { tag: "api", listen: "127.0.0.1", port: apiPort, protocol: "dokodemo-door", settings: { address: "127.0.0.1" } },
      ],
      outbounds: [{ tag: "direct", protocol: "freedom" }],
      routing: { rules: [{ type: "field", inboundTag: ["api"], outboundTag: "api" }] },
      stats: {}, policy: { levels: { "0": { statsUserUplink: true, statsUserDownlink: true } } },
      api: { tag: "api", services: ["HandlerService", "StatsService"] },
    };
    const serverFile = join(dir, "server.json");
    await writeFile(serverFile, JSON.stringify(config), { mode: 0o600 });
    const coreLogs: string[] = [];
    const checkServer = await runXray(["run", "-test", "-config", serverFile]);
    check("REALITY inbound and loopback API config accepted", checkServer.includes("Configuration OK"));
    server = spawn(binary, ["run", "-config", serverFile], { stdio: ["ignore", "pipe", "pipe"], env: process.env });
    server.stderr?.on("data", (data: Buffer) => { coreLogs.push(`server-stderr:${data.toString().slice(0, 600)}`); });
    server.stdout?.on("data", (data: Buffer) => { coreLogs.push(`server:${data.toString().slice(0, 1800)}`); });
    await waitApi(apiPort);
    const emptyUsers = JSON.parse(await runXray(["api", "inbounduser", `--server=127.0.0.1:${apiPort}`, "-tag=sonic-stage3a"]));
    check("new REALITY inbound contains no customers", !emptyUsers.users?.length);
    const addPayload = JSON.stringify({ inbounds: [{ tag: "sonic-stage3a", port: serverPort, protocol: "vless", settings: { decryption: "none", clients: ids.map((id, i) => ({ id, email: emails[i], level: 0, flow: "xtls-rprx-vision" })) } }] });
    const addResult = await runXray(["api", "adu", `--server=127.0.0.1:${apiPort}`, "stdin:"], addPayload);
    check("official Xray adds two distinct users without restarting", addResult.includes("Added 2 user(s) in total"));
    const clientFiles: string[] = [];
    for (let i = 0; i < 2; i++) {
      const profile = buildXrayCustomProfile({ name: `Sonic | REALITY | test ${i + 1}`, address: "127.0.0.1", port: serverPort, uuid: ids[i], sni: "www.microsoft.com", transportMode: "reality", realityPublicKey: pub, realityShortId: sid });
      // LOCAL FIXTURE ONLY: route local HTTP target through Xray, not direct LAN.
      // The delivered production profile retains its private-IP routing rule.
      const file = join(dir, `client${i}.json`);
      const sourceFile = join(dir, `original-client${i}.json`);
      await writeFile(sourceFile, JSON.stringify(profile), { mode: 0o600 });
      check(`client ${i + 1} generated by Sonic passes xray run -test`, (await runXray(["run", "-test", "-config", sourceFile])).includes("Configuration OK"));
      const local = structuredClone(profile);
      local.inbounds[0].port = socksPorts[i];
      local.inbounds[1].port = httpPorts[i];
      local.log.loglevel = "info" as "warning"; // fixture-only diagnostics
      local.routing.rules = local.routing.rules.filter((rule) => !Array.isArray(rule.ip) || !rule.ip.includes("geoip:private"));
      await writeFile(file, JSON.stringify(local), { mode: 0o600 });
      clientFiles.push(file);
      const client = spawn(binary, ["run", "-config", file], { stdio: ["ignore", "pipe", "pipe"], env: process.env });
      client.stderr?.on("data", (data: Buffer) => { coreLogs.push(`client${i}-stderr:${data.toString().slice(0, 600)}`); });
      client.stdout?.on("data", (data: Buffer) => { coreLogs.push(`client${i}:${data.toString().slice(0, 600)}`); });
      clients.push(client);
      await waitPort(socksPorts[i]);
    }
    const curl = async (i: number, path: string) => {
      try {
        return await execFile("curl", ["-sS", "-f", "--max-time", "16", "--noproxy", "", "--proxy", `socks5h://127.0.0.1:${socksPorts[i]}`, `${target}${path}`], { timeout: 20_000, maxBuffer: 12 * 1024 * 1024 });
      } catch (error) { return { stdout: "", stderr: String(error) }; }
    };
    const first = await curl(0, "/bytes");
    if (first.stdout.length !== 7 * 1024 * 1024) {
      let outer = "";
      try { outer = (await execFile("curl", ["-sS", "-f", "--max-time", "12", "--noproxy", "", "--proxy", `socks5h://127.0.0.1:${socksPorts[0]}`, "https://example.com/"], { timeout: 15_000, maxBuffer: 1024 * 1024 })).stdout.slice(0, 80); }
      catch (err) { outer = String(err).slice(0, 160); }
      console.error("Local proxy transfer failed:", first.stderr.slice(0, 280), "bytes received:", first.stdout.length,
        "external proxy result:", outer, "core logs:", coreLogs.slice(-20).map((v) => v.slice(0, 1400)));
    }
    check("real traffic traverses generated REALITY profile", first.stdout.length === 7 * 1024 * 1024);
    const statsRaw = await runXray(["api", "statsquery", `--server=127.0.0.1:${apiPort}`, "-pattern", `user>>>${emails[0]}>>>traffic>>>`]);
    const stats = JSON.parse(statsRaw) as { stat?: Array<{ name: string; value: string }> };
    const traffic = (stats.stat || []).reduce((sum, item) => sum + Number(item.value || 0), 0);
    check("Xray StatsService counts real user bytes", traffic > 7 * 1024 * 1024);

    // Probe a long-lived session while removing its authenticated user.
    const stream = spawn("curl", ["-sS", "--no-buffer", "--max-time", "12", "--noproxy", "", "--proxy", `socks5h://127.0.0.1:${socksPorts[0]}`, `${target}/hold`], { stdio: ["ignore", "pipe", "pipe"] });
    let streamBytes = 0;
    stream.stdout.on("data", (data: Buffer) => { streamBytes += data.length; });
    for (let i = 0; i < 60 && streamBytes === 0; i++) await delay(100);
    check("long-lived test stream established before revocation", streamBytes > 0);
    const before = streamBytes;
    const removed = await runXray(["api", "rmu", `--server=127.0.0.1:${apiPort}`, "-tag=sonic-stage3a", emails[0]]);
    check("Xray removed user credentials from its inbound", removed.includes("Removed 1 user(s) in total"));
    await delay(650);
    const persisted = streamBytes > before;
    stream.kill("SIGTERM");
    await Promise.race([new Promise((ok) => stream.once("exit", ok)), delay(700)]);
    console.log(`OBSERVATION: official Xray ${version} ${persisted ? "continued an already-open stream after rmu; strict revocation needs a separate hard-cut strategy" : "did not continue the tested open stream after rmu"}.`);
    const afterRevocation = await curl(0, "/bytes");
    check("new connections by removed user fail", afterRevocation.stdout.length !== 7 * 1024 * 1024);
    const other = await curl(1, "/bytes");
    check("other user's tunnel still transfers after first user removal", other.stdout.length === 7 * 1024 * 1024);
    const active = JSON.parse(await runXray(["api", "inbounduser", `--server=127.0.0.1:${apiPort}`, "-tag=sonic-stage3a"]));
    check("surviving user remains in validator", active.users?.length === 1 && active.users[0].email === emails[1]);

    await stop(server);
    server = spawn(binary, ["run", "-config", serverFile], { stdio: ["ignore", "pipe", "pipe"], env: process.env });
    await waitApi(apiPort);
    const rebooted = JSON.parse(await runXray(["api", "inbounduser", `--server=127.0.0.1:${apiPort}`, "-tag=sonic-stage3a"]));
    check("after restart API-added users are absent until Agent resync", !rebooted.users?.length);
    const replay = JSON.stringify({ inbounds: [{ tag: "sonic-stage3a", port: serverPort, protocol: "vless", settings: { decryption: "none", clients: [{ id: ids[1], email: emails[1], level: 0, flow: "xtls-rprx-vision" }] } }] });
    check("live desired user can be resynced without reviving revoked user", (await runXray(["api", "adu", `--server=127.0.0.1:${apiPort}`, "stdin:"], replay)).includes("Added 1 user(s) in total"));
    const recovered = await curl(1, "/bytes");
    check("user's tunnel works again after Xray restart and resync", recovered.stdout.length === 7 * 1024 * 1024);
    console.log(`\n${passed} checks passed on real local Xray ${version}. No VPS or ISP performance was tested.`);
  } finally {
    for (const client of clients) await stop(client);
    await stop(server);
    fixture.closeAllConnections();
    await new Promise<void>((ok) => fixture.close(() => ok()));
    await rm(dir, { recursive: true, force: true });
  }
}

main().catch((error) => { console.error("REAL_CORE_TEST_FAILED:", error instanceof Error ? error.message.slice(0, 400) : "unknown error"); process.exitCode = 1; });
