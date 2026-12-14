// RFC 6238 TOTP (6 цифр, SHA-1, шаг 30 секунд) и одноразовые резервные коды для кабинета совета.
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
// Алфавит без похожих символов (0/O, 1/I) для ручного ввода резервных кодов. Длина = 32 (степень двойки).
const RECOVERY_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";

export function encodeBase32(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let out = "";
  for (const b of bytes) {
    value = (value << 8) | b;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      out += BASE32[(value >>> bits) & 31];
    }
  }
  if (bits > 0) out += BASE32[(value << (5 - bits)) & 31];
  return out;
}

export function decodeBase32(input: string): Buffer {
  const clean = input.toUpperCase().replace(/=+$/g, "").replace(/[\s-]+/g, "");
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of clean) {
    const idx = BASE32.indexOf(ch);
    if (idx === -1) throw new Error("Некорректный секрет Base32");
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      out.push((value >>> bits) & 0xff);
    }
  }
  return Buffer.from(out);
}

export function generateTotpSecret(): string {
  return encodeBase32(randomBytes(20));
}

export function formatTotpSecret(secret: string): string {
  return secret.match(/.{1,4}/g)?.join(" ") ?? secret;
}

export function otpauthUri(secret: string, email: string, issuer = "Certa"): string {
  const label = `${encodeURIComponent(issuer)}:${encodeURIComponent(email)}`;
  const params = new URLSearchParams({
    secret,
    issuer,
    algorithm: "SHA1",
    digits: "6",
    period: "30",
  });
  return `otpauth://totp/${label}?${params.toString()}`;
}

function totpForStep(key: Buffer, step: number): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const hmac = createHmac("sha1", key).update(counter).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const code =
    (((hmac[offset] & 0x7f) << 24) |
      ((hmac[offset + 1] & 0xff) << 16) |
      ((hmac[offset + 2] & 0xff) << 8) |
      (hmac[offset + 3] & 0xff)) %
    1_000_000;
  return String(code).padStart(6, "0");
}

export function totpCode(secret: string, nowMs = Date.now(), stepSec = 30): string {
  const step = Math.floor(nowMs / 1000 / stepSec);
  return totpForStep(decodeBase32(secret), step);
}

export function verifyTotpCode(
  secret: string,
  input: string,
  nowMs = Date.now(),
  window = 1,
): { ok: true; step: number } | { ok: false } {
  const digits = input.replace(/[\s-]+/g, "");
  if (!/^\d{6}$/.test(digits)) return { ok: false };
  const actual = Buffer.from(digits, "utf8");
  const key = decodeBase32(secret);
  const currentStep = Math.floor(nowMs / 1000 / 30);
  let matchedStep: number | null = null;
  for (let delta = -window; delta <= window; delta++) {
    const candidateStep = currentStep + delta;
    if (candidateStep < 0) continue;
    const expected = Buffer.from(totpForStep(key, candidateStep), "utf8");
    if (expected.length === actual.length && timingSafeEqual(expected, actual)) {
      matchedStep = candidateStep;
    }
  }
  return matchedStep === null ? { ok: false } : { ok: true, step: matchedStep };
}

export function generateRecoveryCodes(count = 5): string[] {
  const codes: string[] = [];
  for (let i = 0; i < count; i++) {
    const bytes = randomBytes(8);
    let raw = "";
    for (let j = 0; j < 8; j++) {
      raw += RECOVERY_ALPHABET[bytes[j] & 31];
    }
    codes.push(`${raw.slice(0, 4)}-${raw.slice(4)}`);
  }
  return codes;
}

function normalizeRecovery(code: string): string {
  return code.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export function hashRecoveryCode(code: string): string {
  return createHash("sha256").update(normalizeRecovery(code), "utf8").digest("hex");
}

export function matchRecoveryCode(input: string, hashes: string[]): number {
  const norm = normalizeRecovery(input);
  if (norm.length !== 8) return -1;
  const candidate = Buffer.from(hashRecoveryCode(norm), "hex");
  let found = -1;
  for (let i = 0; i < hashes.length; i++) {
    const expected = Buffer.from(hashes[i], "hex");
    if (expected.length === candidate.length && timingSafeEqual(expected, candidate)) {
      found = i;
    }
  }
  return found;
}
