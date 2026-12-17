import crypto from "crypto";

const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function generateBase32Secret(bytes = 20): string {
  const buffer = crypto.randomBytes(bytes);
  let bits = 0;
  let value = 0;
  let output = "";
  for (const byte of buffer) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  return output;
}

export function decodeBase32Secret(secret: string): Buffer {
  const clean = secret.toUpperCase().replace(/=+$/, "").replace(/\s/g, "");
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const char of clean) {
    const idx = BASE32_ALPHABET.indexOf(char);
    if (idx === -1) throw new Error("INVALID_BASE32_SECRET");
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

export function generateTotp(secret: string, at = Date.now()): { code: string; step: number } {
  const step = Math.floor(at / 1000 / 30);
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const hmac = crypto.createHmac("sha1", decodeBase32Secret(secret)).update(counter).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return { code: String(binary % 1_000_000).padStart(6, "0"), step };
}

export function verifyTotp(
  secret: string,
  code: string,
  lastUsedStep: number | null,
  at = Date.now()
): { valid: boolean; step: number | null } {
  if (!/^\d{6}$/.test(code)) return { valid: false, step: null };
  for (const window of [-1, 0, 1]) {
    const result = generateTotp(secret, at + window * 30_000);
    if (result.code === code && result.step > (lastUsedStep ?? -1)) {
      return { valid: true, step: result.step };
    }
  }
  return { valid: false, step: null };
}

export function buildOtpAuthUrl(params: {
  secret: string;
  accountName: string;
  issuer: string;
}): string {
  const label = encodeURIComponent(`${params.issuer}:${params.accountName}`);
  const query = new URLSearchParams({
    secret: params.secret,
    issuer: params.issuer,
    algorithm: "SHA1",
    digits: "6",
    period: "30",
  });
  return `otpauth://totp/${label}?${query.toString()}`;
}

export function hashRecoveryCodes(codes: string[]): string {
  return JSON.stringify(
    codes.map((code) => crypto.createHash("sha256").update(code).digest("hex"))
  );
}

export function verifyAndConsumeRecoveryCode(
  storedJson: string,
  code: string
): { valid: boolean; remainingJson: string } {
  try {
    const hashes = JSON.parse(storedJson) as string[];
    const hash = crypto.createHash("sha256").update(code.trim().toUpperCase()).digest("hex");
    const idx = hashes.indexOf(hash);
    if (idx < 0) return { valid: false, remainingJson: storedJson };
    hashes.splice(idx, 1);
    return { valid: true, remainingJson: JSON.stringify(hashes) };
  } catch {
    return { valid: false, remainingJson: storedJson };
  }
}

export function generateRecoveryCodes(count = 8): string[] {
  return Array.from({ length: count }, () =>
    crypto.randomBytes(5).toString("hex").toUpperCase().match(/.{1,4}/g)!.join("-")
  );
}
