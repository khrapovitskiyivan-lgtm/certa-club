import { describe, expect, it } from "vitest";
import {
  decodeBase32,
  encodeBase32,
  formatTotpSecret,
  generateRecoveryCodes,
  generateTotpSecret,
  hashRecoveryCode,
  matchRecoveryCode,
  otpauthUri,
  totpCode,
  verifyTotpCode,
} from "./totp";

describe("totp", () => {
  // RFC 6238 Test Vector (SHA-1, ASCII "12345678901234567890")
  const rfcSecret = encodeBase32(Buffer.from("12345678901234567890", "ascii"));

  it("кодирует и декодирует Base32 без искажений", () => {
    const raw = Buffer.from("12345678901234567890", "ascii");
    expect(rfcSecret).toBe("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ");
    expect(decodeBase32(rfcSecret)).toEqual(raw);
    expect(formatTotpSecret("ABCDEFGH")).toBe("ABCD EFGH");
    expect(generateTotpSecret()).toMatch(/^[A-Z2-7]{32}$/);
  });

  it("вычисляет коды по тестовым векторам RFC 6238", () => {
    expect(totpCode(rfcSecret, 59_000)).toBe("287082");
    expect(totpCode(rfcSecret, 1_111_111_109_000)).toBe("081804");
  });

  it("проверяет код в окне ±1 шаг и очищает пробелы", () => {
    const secret = generateTotpSecret();
    const baseMs = 1_700_000_015_000;
    const prevCode = totpCode(secret, baseMs - 30_000);
    const currCode = totpCode(secret, baseMs);
    const nextCode = totpCode(secret, baseMs + 30_000);
    const staleCode = totpCode(secret, baseMs - 90_000);

    expect(verifyTotpCode(secret, ` ${currCode.slice(0, 3)} ${currCode.slice(3)} `, baseMs)).toEqual({
      ok: true,
      step: Math.floor(baseMs / 1000 / 30),
    });
    expect(verifyTotpCode(secret, prevCode, baseMs).ok).toBe(true);
    expect(verifyTotpCode(secret, nextCode, baseMs).ok).toBe(true);
    expect(verifyTotpCode(secret, staleCode, baseMs)).toEqual({ ok: false });
    expect(verifyTotpCode(secret, "abcdef", baseMs)).toEqual({ ok: false });
  });

  it("формирует корректную otpauth-ссылку", () => {
    const uri = otpauthUri("JBSWY3DPEHPK3PXP", "ivan@certa-club.ru");
    expect(uri.startsWith("otpauth://totp/Certa:ivan%40certa-club.ru?")).toBe(true);
    expect(uri).toContain("secret=JBSWY3DPEHPK3PXP");
    expect(uri).toContain("issuer=Certa");
  });

  it("генерирует и сверяет одноразовые резервные коды", () => {
    const codes = generateRecoveryCodes(5);
    expect(codes).toHaveLength(5);
    for (const c of codes) expect(c).toMatch(/^[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}$/);
    const hashes = codes.map(hashRecoveryCode);
    expect(matchRecoveryCode(codes[2].toLowerCase().replace("-", " "), hashes)).toBe(2);
    expect(matchRecoveryCode("AAAA-AAAA", hashes)).toBe(-1);
    expect(matchRecoveryCode("short", hashes)).toBe(-1);
  });
});
