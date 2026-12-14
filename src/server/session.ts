// Подписанные cookie-токены: id участника + срок, подпись HMAC. Без хранения сессий на сервере.
// Два вида: полная сессия и короткий «полувход» между паролем и вторым фактором.
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { store, type WebAuthnChallenge } from "./store";

const SESSION = { name: "certa_session", ttl: 60 * 60 * 24 * 30 };
const PENDING = { name: "certa_pending", ttl: 60 * 10 };
// После перехода по ссылке из письма: почта подтверждена, ждём создания ключа на устройстве.
const LINKED = { name: "certa_linked", ttl: 60 * 10 };
// После регистрации: доступ только к шагу верификации, не к клубу.
const REGISTRATION = { name: "certa_reg", ttl: 60 * 60 * 24 };

function secret(): string {
  const s = process.env.CERTA_SESSION_SECRET;
  if (s) return s;
  if (process.env.NODE_ENV === "production") throw new Error("CERTA_SESSION_SECRET не задан");
  return "dev-only-secret-change-me";
}

function sign(payload: string): string {
  return createHmac("sha256", secret()).update(payload).digest("base64url");
}

async function setToken(kind: typeof SESSION, purpose: string, memberId: string, ver?: number, strong = false): Promise<void> {
  const exp = Math.floor(Date.now() / 1000) + kind.ttl;
  // Версия сессии участника: её увеличение гасит все ранее выданные сессии.
  // Метка «k»: вход подтверждён ключом на устройстве (нужно для кабинета совета).
  const payload = `${purpose}.${memberId}.${exp}${ver === undefined ? "" : `.${ver}`}${strong ? ".k" : ""}`;
  (await cookies()).set(kind.name, `${payload}.${sign(payload)}`, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: kind.ttl,
  });
}

async function readToken(kind: typeof SESSION, purpose: string): Promise<string | null> {
  return (await readTokenFull(kind, purpose))?.id ?? null;
}

async function readTokenFull(kind: typeof SESSION, purpose: string): Promise<{ id: string; ver: number; issuedAt: number; strong: boolean } | null> {
  const raw = (await cookies()).get(kind.name)?.value;
  if (!raw) return null;
  const i = raw.lastIndexOf(".");
  if (i <= 0) return null;
  const payload = raw.slice(0, i);
  const sig = Buffer.from(raw.slice(i + 1));
  const expected = Buffer.from(sign(payload));
  if (sig.length !== expected.length || !timingSafeEqual(sig, expected)) return null;
  const [p, id, exp, ver, amr] = payload.split(".");
  const expNum = Number(exp);
  const verNum = ver === undefined ? 0 : Number(ver);
  if (p !== purpose || !id || !Number.isFinite(expNum) || !Number.isFinite(verNum) || expNum < Date.now() / 1000) return null;
  // Ранние сессии без версии считаются версией 0.
  return { id, ver: verNum, issuedAt: expNum - kind.ttl, strong: amr === "k" };
}

// ver: текущая sessionVersion участника (см. startMemberSession в auth.ts).
export const startSession = (memberId: string, ver = 0, strong = false) => setToken(SESSION, "s", memberId, ver, strong);
export const sessionMemberId = () => readToken(SESSION, "s");
export const sessionToken = () => readTokenFull(SESSION, "s");

export const startPending = (memberId: string) => setToken(PENDING, "p", memberId);
export const pendingMemberId = () => readToken(PENDING, "p");

export const startRegistration = (memberId: string) => setToken(REGISTRATION, "r", memberId);
export const registrationMemberId = () => readToken(REGISTRATION, "r");

export const startLinked = (memberId: string) => setToken(LINKED, "l", memberId);
export const linkedMemberId = () => readToken(LINKED, "l");

export async function endSession(): Promise<void> {
  const c = await cookies();
  c.delete(SESSION.name);
  c.delete(PENDING.name);
  c.delete(LINKED.name);
  c.delete(REGISTRATION.name);
}

export async function clearPending(): Promise<void> {
  const c = await cookies();
  c.delete(PENDING.name);
  c.delete(LINKED.name);
}

// Челлендж WebAuthn: одноразовое хранение в базе, в cookie передаётся только подписанный идентификатор.
const CHALLENGE = { name: "certa_wa", ttl: 60 * 5 };
type ChallengeData = Omit<WebAuthnChallenge, "id" | "expiresAt">;

export async function setChallenge(data: ChallengeData): Promise<void> {
  const id = randomUUID();
  const exp = Math.floor(Date.now() / 1000) + CHALLENGE.ttl;
  await store.putChallenge({
    id,
    ...data,
    expiresAt: new Date(exp * 1000).toISOString(),
  });
  const payload = Buffer.from(JSON.stringify({ id, exp })).toString("base64url");
  (await cookies()).set(CHALLENGE.name, `${payload}.${sign(payload)}`, {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: CHALLENGE.ttl,
  });
}

// Читает cookie, удаляет её и одноразово гасит челлендж в хранилище.
export async function takeChallenge(purpose: ChallengeData["purpose"]): Promise<WebAuthnChallenge | null> {
  const c = await cookies();
  const raw = c.get(CHALLENGE.name)?.value;
  c.delete(CHALLENGE.name);
  if (!raw) return null;
  const i = raw.lastIndexOf(".");
  if (i <= 0) return null;
  const payload = raw.slice(0, i);
  const sig = Buffer.from(raw.slice(i + 1));
  const expected = Buffer.from(sign(payload));
  if (sig.length !== expected.length || !timingSafeEqual(sig, expected)) return null;
  let d: { id?: string; exp?: number };
  try {
    d = JSON.parse(Buffer.from(payload, "base64url").toString()) as { id?: string; exp?: number };
  } catch {
    return null;
  }
  if (!d?.id || typeof d.exp !== "number" || !Number.isFinite(d.exp) || d.exp < Date.now() / 1000) return null;
  return (await store.consumeChallenge(d.id, purpose, new Date())) ?? null;
}
