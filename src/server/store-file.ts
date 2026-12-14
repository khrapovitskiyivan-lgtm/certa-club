// Файловое хранилище для локальной разработки без базы данных.
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Invite } from "../core/invites";
import type { LoginLink } from "../core/entry";
import type { Listing } from "../core/listing";
import type { Expert } from "../core/expert";
import type { ClubEvent, Credential, Inquiry, Member, Store, TgThread, Verification, WebAuthnChallenge } from "./store-types";

type Data = {
  invites: Invite[];
  members: Member[];
  loginLinks?: LoginLink[];
  credentials?: Credential[];
  challenges?: (WebAuthnChallenge & { usedAt?: string })[];
  tgThreads?: TgThread[];
  events?: ClubEvent[];
  listings?: Listing[];
  inquiries?: Inquiry[];
  limits?: Record<string, number[]>;
  experts?: Expert[];
};

const DATA_DIR = process.env.CERTA_DATA_DIR ?? path.join(process.cwd(), ".data");
const FILE = path.join(DATA_DIR, "store.json");

async function load(): Promise<Data> {
  // Пустая база только если файла нет. Битый файл не считаем пустым: иначе следующая запись затёрла бы данные.
  let text: string;
  try {
    text = await readFile(FILE, "utf8");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return { invites: [], members: [] };
    throw e;
  }
  return JSON.parse(text) as Data;
}

async function save(data: Data): Promise<void> {
  await mkdir(DATA_DIR, { recursive: true });
  // Атомарная запись через временный файл, чтобы не получить битый JSON.
  const tmp = FILE + ".tmp";
  await writeFile(tmp, JSON.stringify(data, null, 2), "utf8");
  await rename(tmp, FILE);
}

function assignPatch(target: Record<string, unknown>, patch: Record<string, unknown>) {
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined) delete target[k];
    else target[k] = v;
  }
}

// Последовательная очередь записи: исключает гонку двух регистраций по одному коду.
let queue: Promise<unknown> = Promise.resolve();
function exclusive<T>(fn: () => Promise<T>): Promise<T> {
  const run = queue.then(fn, fn);
  queue = run.catch(() => undefined);
  return run;
}

export const fileStore: Store = {
  addListing(l) {
    return exclusive(async () => {
      const d = await load();
      (d.listings ??= []).push(l);
      await save(d);
    });
  },
  async getListing(id) {
    return (await load()).listings?.find((l) => l.id === id);
  },
  async findListingByPhotoUrl(url) {
    return (await load()).listings?.find((l) => l.photos?.includes(url));
  },
  async listListings() {
    return [...((await load()).listings ?? [])].reverse();
  },
  withdrawListing(id, now) {
    return exclusive(async () => {
      const d = await load();
      const l = d.listings?.find((x) => x.id === id);
      if (!l || l.status === "withdrawn") return false;
      l.status = "withdrawn";
      l.withdrawnAt = now.toISOString();
      await save(d);
      return true;
    });
  },
  withdrawMemberListings(memberId, now) {
    return exclusive(async () => {
      const d = await load();
      const iso = now.toISOString();
      let n = 0;
      for (const l of d.listings ?? []) {
        if (l.authorId === memberId && l.status !== "withdrawn") {
          l.status = "withdrawn";
          l.withdrawnAt = iso;
          n += 1;
        }
      }
      if (n > 0) await save(d);
      return n;
    });
  },
  updateListingIf(id, from, patch, rev) {
    return exclusive(async () => {
      const d = await load();
      const l = d.listings?.find((x) => x.id === id);
      if (!l || !from.includes(l.status)) return false;
      if (rev !== undefined && (l.rev ?? 0) !== rev) return false;
      assignPatch(l as Record<string, unknown>, patch);
      await save(d);
      return true;
    });
  },
  addInquiry(i) {
    return exclusive(async () => {
      const d = await load();
      (d.inquiries ??= []).push(i);
      await save(d);
    });
  },
  async listInquiries() {
    return [...((await load()).inquiries ?? [])].reverse();
  },
  async getInquiry(id) {
    return (await load()).inquiries?.find((x) => x.id === id);
  },
  updateInquiry(id, patch) {
    return exclusive(async () => {
      const d = await load();
      const i = d.inquiries?.find((x) => x.id === id);
      if (!i) return false;
      assignPatch(i as Record<string, unknown>, patch);
      await save(d);
      return true;
    });
  },
  updateInquiryIf(id, expectedStage, patch, rev) {
    return exclusive(async () => {
      const d = await load();
      const i = d.inquiries?.find((x) => x.id === id);
      if (!i || (i.stage ?? "new") !== expectedStage) return false;
      if (rev !== undefined && (i.rev ?? 0) !== rev) return false;
      assignPatch(i as Record<string, unknown>, patch);
      await save(d);
      return true;
    });
  },
  async listExperts() {
    return (await load()).experts ?? [];
  },
  async getExpert(id) {
    return (await load()).experts?.find((x) => x.id === id);
  },
  putExpert(e) {
    return exclusive(async () => {
      const d = await load();
      const list = (d.experts ??= []);
      const k = list.findIndex((x) => x.id === e.id);
      if (k >= 0) list[k] = e;
      else list.push(e);
      await save(d);
    });
  },
  deleteExpert(id) {
    return exclusive(async () => {
      const d = await load();
      const before = d.experts?.length ?? 0;
      d.experts = (d.experts ?? []).filter((x) => x.id !== id);
      if (d.experts.length === before) return false;
      await save(d);
      return true;
    });
  },
  hitLimit(key, max, windowMs, nowMs) {
    return exclusive(async () => {
      const d = await load();
      const limits = (d.limits ??= {});
      const recent = (limits[key] ?? []).filter((t) => nowMs - t < windowMs);
      const ok = recent.length < max;
      if (ok) recent.push(nowMs);
      limits[key] = recent;
      await save(d);
      return ok;
    });
  },
  resetLimit(key) {
    return exclusive(async () => {
      const d = await load();
      if (d.limits?.[key]) {
        delete d.limits[key];
        await save(d);
      }
    });
  },
  addEvent(e) {
    return exclusive(async () => {
      const d = await load();
      (d.events ??= []).push(e);
      await save(d);
    });
  },
  async listEvents(limit) {
    return [...((await load()).events ?? [])].reverse().slice(0, limit);
  },
  revokeInvite(codeHash, now) {
    return exclusive(async () => {
      const d = await load();
      const i = d.invites.find((x) => x.codeHash === codeHash);
      if (!i || i.usedAt || i.revokedAt) return false;
      i.revokedAt = now.toISOString();
      await save(d);
      return true;
    });
  },
  deleteUnfinishedMember(id) {
    return exclusive(async () => {
      const d = await load();
      const m = d.members.find((x) => x.id === id);
      if (!m || m.status === "active" || m.role === "council") return false;
      d.members = d.members.filter((x) => x.id !== id);
      d.credentials = (d.credentials ?? []).filter((c) => c.memberId !== id);
      await save(d);
      return true;
    });
  },
  addCredential(c) {
    return exclusive(async () => {
      const d = await load();
      const list = (d.credentials ??= []);
      if (list.some((x) => x.id === c.id)) return;
      list.push(c);
      await save(d);
    });
  },
  async getCredential(id) {
    return (await load()).credentials?.find((c) => c.id === id);
  },
  async listCredentials(memberId) {
    return ((await load()).credentials ?? []).filter((c) => c.memberId === memberId);
  },
  async countCredentialsByMember() {
    const counts = new Map<string, number>();
    for (const c of (await load()).credentials ?? []) {
      counts.set(c.memberId, (counts.get(c.memberId) ?? 0) + 1);
    }
    return counts;
  },
  deleteCredentials(memberId) {
    return exclusive(async () => {
      const d = await load();
      const before = (d.credentials ?? []).length;
      d.credentials = (d.credentials ?? []).filter((c) => c.memberId !== memberId);
      await save(d);
      return before - d.credentials.length;
    });
  },
  deleteCredential(memberId, credentialId) {
    return exclusive(async () => {
      const d = await load();
      const before = (d.credentials ?? []).length;
      d.credentials = (d.credentials ?? []).filter((c) => !(c.memberId === memberId && c.id === credentialId));
      if (d.credentials.length === before) return false;
      await save(d);
      return true;
    });
  },
  updateCredentialCounter(id, counter) {
    return exclusive(async () => {
      const d = await load();
      const c = d.credentials?.find((x) => x.id === id);
      if (c) c.counter = counter;
      await save(d);
    });
  },
  async getInvite(codeHash: string): Promise<Invite | undefined> {
    return (await load()).invites.find((i) => i.codeHash === codeHash);
  },
  async listInvites(): Promise<Invite[]> {
    return (await load()).invites;
  },
  async isEmpty() {
    const d = await load();
    return d.invites.length === 0 && d.members.length === 0;
  },
  addFirstInvite(invite: Invite): Promise<boolean> {
    return exclusive(async () => {
      const d = await load();
      if (d.invites.length || d.members.length) return false;
      d.invites.push(invite);
      await save(d);
      return true;
    });
  },
  addInvite(invite: Invite): Promise<void> {
    return exclusive(async () => {
      const d = await load();
      d.invites.push(invite);
      await save(d);
    });
  },
  putChallenge(c: WebAuthnChallenge): Promise<void> {
    return exclusive(async () => {
      const d = await load();
      const now = Date.now();
      d.challenges = (d.challenges ?? []).filter((x) => !x.usedAt && new Date(x.expiresAt).getTime() > now);
      d.challenges.push(c);
      await save(d);
    });
  },
  consumeChallenge(id: string, purpose: WebAuthnChallenge["purpose"], now: Date): Promise<WebAuthnChallenge | undefined> {
    return exclusive(async () => {
      const d = await load();
      const c = (d.challenges ?? []).find((x) => x.id === id);
      if (!c || c.purpose !== purpose || c.usedAt || new Date(c.expiresAt).getTime() <= now.getTime()) return undefined;
      c.usedAt = now.toISOString();
      await save(d);
      return c;
    });
  },
  async getTgThreadByClient(clientChatId: string): Promise<TgThread | undefined> {
    return (await load()).tgThreads?.find((x) => x.clientChatId === clientChatId);
  },
  async getTgThreadByTopic(topicId: number): Promise<TgThread | undefined> {
    return (await load()).tgThreads?.find((x) => x.topicId === topicId);
  },
  putTgThread(t: TgThread): Promise<void> {
    return exclusive(async () => {
      const d = await load();
      const list = (d.tgThreads ??= []);
      const idx = list.findIndex((x) => x.clientChatId === t.clientChatId);
      if (idx >= 0) list[idx] = t;
      else list.push(t);
      await save(d);
    });
  },
  addLoginLink(link: LoginLink): Promise<void> {
    return exclusive(async () => {
      const d = await load();
      // Заодно чистим просроченные ссылки, чтобы файл не рос.
      const now = Date.now();
      d.loginLinks = (d.loginLinks ?? []).filter((l) => new Date(l.expiresAt).getTime() > now);
      d.loginLinks.push(link);
      await save(d);
    });
  },
  // Гасит ссылку и возвращает её; повторно по той же ссылке войти нельзя.
  consumeLoginLink(tokenHash: string, now: Date): Promise<LoginLink | undefined> {
    return exclusive(async () => {
      const d = await load();
      const l = (d.loginLinks ?? []).find((x) => x.tokenHash === tokenHash);
      if (!l || l.usedAt || new Date(l.expiresAt) <= now) return undefined;
      l.usedAt = now.toISOString();
      await save(d);
      return l;
    });
  },
  async getMember(id: string): Promise<Member | undefined> {
    return (await load()).members.find((m) => m.id === id);
  },
  async findByEmail(email: string): Promise<Member | undefined> {
    const e = email.trim().toLowerCase();
    return (await load()).members.find((m) => m.email === e);
  },
  async listMembers(): Promise<Member[]> {
    return (await load()).members;
  },
  async listCouncilMembers(): Promise<Member[]> {
    return (await load()).members.filter((m) => m.role === "council" && m.status === "active" && !m.blockedAt);
  },
  // Частичное обновление участника одной операцией.
  updateMember(id: string, patch: Partial<Omit<Member, "id">>): Promise<boolean> {
    return exclusive(async () => {
      const d = await load();
      const m = d.members.find((x) => x.id === id);
      if (!m) return false;
      assignPatch(m as Record<string, unknown>, patch);
      await save(d);
      return true;
    });
  },
  submitVerification(id: string, v: Verification): Promise<boolean> {
    return exclusive(async () => {
      const d = await load();
      const m = d.members.find((x) => x.id === id);
      if (!m || m.status === "active") return false;
      m.verification = v;
      m.status = "kyc_submitted";
      await save(d);
      return true;
    });
  },
  // Помечает приглашение использованным и создаёт участника одной операцией.
  redeem(codeHash: string, member: Member, now: Date): Promise<"ok" | "unavailable" | "email_taken" | "pseudonym_taken"> {
    return exclusive(async () => {
      const d = await load();
      const inv = d.invites.find((i) => i.codeHash === codeHash);
      if (!inv || inv.usedAt || inv.revokedAt || new Date(inv.expiresAt) <= now) return "unavailable";
      const email = member.email.trim().toLowerCase();
      if (d.members.some((m) => m.email === email)) return "email_taken";
      const pLower = member.pseudonym.trim().toLowerCase();
      if (d.members.some((m) => m.pseudonym.trim().toLowerCase() === pLower)) return "pseudonym_taken";
      inv.usedAt = now.toISOString();
      d.members.push({ ...member, email });
      await save(d);
      return "ok";
    });
  },
};
