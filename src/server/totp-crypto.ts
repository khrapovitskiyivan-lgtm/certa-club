// Шифрование TOTP-секретов для хранения в базе и локальная генерация QR-кода без внешних запросов.
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import QRCode from "qrcode";

function keyMaterial(): Buffer {
  const raw = process.env.CERTA_SESSION_SECRET;
  if (!raw && process.env.NODE_ENV === "production") {
    throw new Error("CERTA_SESSION_SECRET не задан");
  }
  return createHash("sha256")
    .update(`certa-totp-v1:${raw || "dev-only-secret-change-me"}`, "utf8")
    .digest();
}

export function encryptTotpSecret(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", keyMaterial(), iv);
  const ct = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1.${iv.toString("base64url")}.${tag.toString("base64url")}.${ct.toString("base64url")}`;
}

export function decryptTotpSecret(enc: string): string {
  const [ver, ivB64, tagB64, ctB64] = enc.split(".");
  if (ver !== "v1" || !ivB64 || !tagB64 || !ctB64) {
    throw new Error("Некорректный формат TOTP-секрета");
  }
  const decipher = createDecipheriv("aes-256-gcm", keyMaterial(), Buffer.from(ivB64, "base64url"));
  decipher.setAuthTag(Buffer.from(tagB64, "base64url"));
  const plain = Buffer.concat([decipher.update(Buffer.from(ctB64, "base64url")), decipher.final()]);
  return plain.toString("utf8");
}

export async function renderQrSvg(uri: string): Promise<string> {
  return QRCode.toString(uri, {
    type: "svg",
    margin: 1,
    width: 196,
    color: { dark: "#1F1D1A", light: "#F3EFE7" },
  });
}
