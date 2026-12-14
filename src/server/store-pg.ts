// Хранилище на Postgres. Участники и приглашения лежат в jsonb: модель ещё меняется,
// а уникальность почты и атомарность операций обеспечивают колонки и условия в SQL.
import postgres from "postgres";
import type { Invite } from "../core/invites";
import type { LoginLink } from "../core/entry";
import type { Listing } from "../core/listing";
import type { ClubEvent, Credential, Inquiry, Member, Store, TgThread, WebAuthnChallenge } from "./store-types";
import type { Expert } from "../core/expert";

let client: postgres.Sql | null = null;
let ready: Promise<void> | null = null;

function sql(): postgres.Sql {
  // Ленивое подключение: модуль импортируется и там, где база не настроена.
  if (!client) {
    const url = process.env.DATABASE_URL!;
    // Удалённая база только с проверкой сертификата и имени хоста; без TLS только локальная.
    const local = ["localhost", "127.0.0.1", "::1", "[::1]"].includes(new URL(url).hostname);
    client = postgres(url, { max: 5, onnotice: () => {}, ssl: local ? false : "verify-full" });
  }
  return client;
}

// Схема создаётся при первом обращении; полноценные миграции понадобятся с ростом модели.
function schema(): Promise<void> {
  ready ??= (async () => {
    const db = sql();
    await db`create table if not exists invites (code_hash text primary key, data jsonb not null)`;
    await db`create table if not exists members (id text primary key, email text unique not null, data jsonb not null)`;
    await db`create table if not exists listings (id text primary key, created_at timestamptz not null, data jsonb not null)`;
    await db`create table if not exists inquiries (id text primary key, created_at timestamptz not null, data jsonb not null)`;
    await db`create table if not exists events (id text primary key, at timestamptz not null, data jsonb not null)`;
    await db`create table if not exists credentials (id text primary key, member_id text not null, data jsonb not null)`;
    await db`create table if not exists experts (id text primary key, created_at timestamptz not null, data jsonb not null)`;
    await db`create table if not exists rate_hits (key text not null, at timestamptz not null)`;
    await db`create index if not exists rate_hits_key_at on rate_hits (key, at)`;
    await db`create table if not exists login_links (
      token_hash text primary key, member_id text not null,
      expires_at timestamptz not null, used_at timestamptz)`;
    await db`create table if not exists webauthn_challenges (
      id text primary key, purpose text not null, member_id text,
      challenge text not null, expires_at timestamptz not null, used_at timestamptz)`;
    await db`create table if not exists tg_threads (
      client_chat_id text primary key,
      topic_id integer unique not null,
      client_label text not null,
      created_at timestamptz not null
    )`;
    await db`create index if not exists credentials_member_id on credentials (member_id)`;
    await db`create index if not exists events_at_desc on events (at desc)`;
    await db`create index if not exists listings_created_at_desc on listings (created_at desc)`;
    await db`create index if not exists inquiries_created_at_desc on inquiries (created_at desc)`;
    await db`create index if not exists login_links_expires_at on login_links (expires_at)`;
  })().catch((e) => {
    ready = null;
    throw e;
  });
  return ready;
}

type Json = Parameters<postgres.Sql["json"]>[0];
const j = (v: unknown) => sql().json(v as Json);

function splitPatch(patch: Record<string, unknown>): { cleanPatch: Record<string, unknown>; removeKeys: string[] } {
  const cleanPatch: Record<string, unknown> = {};
  const removeKeys: string[] = [];
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined) removeKeys.push(k);
    else cleanPatch[k] = v;
  }
  return { cleanPatch, removeKeys };
}

export const pgStore: Store = {
  async addListing(l) {
    await schema();
    await sql()`insert into listings (id, created_at, data) values (${l.id}, ${l.createdAt}, ${j(l)})`;
  },

  async getListing(id) {
    await schema();
    const rows = await sql()`select data from listings where id = ${id}`;
    return rows[0]?.data as Listing | undefined;
  },

  async findListingByPhotoUrl(url) {
    await schema();
    const rows = await sql()`select data from listings where data->'photos' @> ${j([url])} limit 1`;
    return rows[0]?.data as Listing | undefined;
  },

  async listListings() {
    await schema();
    const rows = await sql()`select data from listings order by created_at desc`;
    return rows.map((r) => r.data as Listing);
  },

  async withdrawListing(id, now) {
    await schema();
    const rows = await sql()`update listings set data = data || ${j({ status: "withdrawn", withdrawnAt: now.toISOString() })}
      where id = ${id} and data->>'status' <> 'withdrawn' returning id`;
    return rows.length > 0;
  },

  async withdrawMemberListings(memberId, now) {
    await schema();
    const rows = await sql()`update listings set data = data || ${j({ status: "withdrawn", withdrawnAt: now.toISOString() })}
      where data->>'authorId' = ${memberId} and data->>'status' <> 'withdrawn' returning id`;
    return rows.length;
  },

  async updateListingIf(id, from, patch, rev) {
    await schema();
    const { cleanPatch, removeKeys } = splitPatch(patch);
    const rows = await sql()`update listings set data = (data - ${removeKeys}::text[]) || ${j(cleanPatch)}
      where id = ${id} and data->>'status' = any(${from as string[]})
        and (${rev ?? null}::int is null or coalesce((data->>'rev')::int, 0) = ${rev ?? null}::int) returning id`;
    return rows.length > 0;
  },

  async addInquiry(i) {
    await schema();
    await sql()`insert into inquiries (id, created_at, data) values (${i.id}, ${i.createdAt}, ${j(i)})`;
  },

  async listInquiries() {
    await schema();
    const rows = await sql()`select data from inquiries order by created_at desc`;
    return rows.map((r) => r.data as Inquiry);
  },

  async getInquiry(id) {
    await schema();
    const rows = await sql()`select data from inquiries where id = ${id}`;
    return rows[0]?.data as Inquiry | undefined;
  },

  async updateInquiry(id, patch) {
    await schema();
    const rows = await sql()`update inquiries set data = data || ${j(patch)} where id = ${id} returning id`;
    return rows.length > 0;
  },

  async updateInquiryIf(id, expectedStage, patch, rev) {
    await schema();
    const { cleanPatch, removeKeys } = splitPatch(patch);
    const rows = await sql()`update inquiries set data = (data - ${removeKeys}::text[]) || ${j(cleanPatch)}
      where id = ${id} and coalesce(data->>'stage', 'new') = ${expectedStage}
        and (${rev ?? null}::int is null or coalesce((data->>'rev')::int, 0) = ${rev ?? null}::int) returning id`;
    return rows.length > 0;
  },

  async listExperts() {
    await schema();
    const rows = await sql()`select data from experts order by created_at`;
    return rows.map((r) => r.data as Expert);
  },

  async getExpert(id) {
    await schema();
    const rows = await sql()`select data from experts where id = ${id}`;
    return rows[0]?.data as Expert | undefined;
  },

  async putExpert(e) {
    await schema();
    await sql()`insert into experts (id, created_at, data) values (${e.id}, ${e.createdAt}, ${j(e)})
      on conflict (id) do update set data = excluded.data`;
  },

  async deleteExpert(id) {
    await schema();
    const rows = await sql()`delete from experts where id = ${id} returning id`;
    return rows.length > 0;
  },

  async hitLimit(key, max, windowMs, nowMs) {
    await schema();
    // Блокировка по ключу на время транзакции: параллельные попытки считаются по очереди.
    return sql().begin(async (tx) => {
      await tx`select pg_advisory_xact_lock(hashtext(${key}))`;
      const since = new Date(nowMs - windowMs);
      await tx`delete from rate_hits where key = ${key} and at < ${since}`;
      if (Math.random() < 0.05) {
        await tx`delete from rate_hits where at < ${new Date(nowMs - 24 * 60 * 60 * 1000)}`;
      }
      const [{ n }] = await tx`select count(*)::int as n from rate_hits where key = ${key}`;
      if (n >= max) return false;
      await tx`insert into rate_hits (key, at) values (${key}, ${new Date(nowMs)})`;
      return true;
    }) as Promise<boolean>;
  },

  async resetLimit(key) {
    await schema();
    await sql()`delete from rate_hits where key = ${key}`;
  },

  async addEvent(e) {
    await schema();
    await sql()`insert into events (id, at, data) values (${e.id}, ${e.at}, ${j(e)})`;
  },

  async listEvents(limit) {
    await schema();
    const rows = await sql()`select data from events order by at desc limit ${limit}`;
    return rows.map((r) => r.data as ClubEvent);
  },

  async revokeInvite(codeHash, now) {
    await schema();
    const rows = await sql()`update invites set data = data || ${j({ revokedAt: now.toISOString() })}
      where code_hash = ${codeHash} and data->>'usedAt' is null and data->>'revokedAt' is null returning code_hash`;
    return rows.length > 0;
  },

  async deleteUnfinishedMember(id) {
    await schema();
    return sql().begin(async (tx) => {
      const rows = await tx`delete from members where id = ${id}
        and data->>'status' <> 'active' and coalesce(data->>'role', '') <> 'council' returning id`;
      if (!rows.length) return false;
      await tx`delete from credentials where member_id = ${id}`;
      return true;
    });
  },

  async addCredential(c) {
    await schema();
    await sql()`insert into credentials (id, member_id, data) values (${c.id}, ${c.memberId}, ${j(c)})`;
  },

  async getCredential(id) {
    await schema();
    const rows = await sql()`select data from credentials where id = ${id}`;
    return rows[0]?.data as Credential | undefined;
  },

  async listCredentials(memberId) {
    await schema();
    const rows = await sql()`select data from credentials where member_id = ${memberId}`;
    return rows.map((r) => r.data as Credential);
  },

  async countCredentialsByMember() {
    await schema();
    const rows = await sql()`select member_id, count(*)::int as n from credentials group by member_id`;
    return new Map(rows.map((r) => [r.member_id as string, Number(r.n)]));
  },

  async deleteCredentials(memberId) {
    await schema();
    const r = await sql()`delete from credentials where member_id = ${memberId}`;
    return r.count;
  },

  async deleteCredential(memberId, credentialId) {
    await schema();
    const rows = await sql()`delete from credentials where id = ${credentialId} and member_id = ${memberId} returning id`;
    return rows.length > 0;
  },

  async updateCredentialCounter(id, counter) {
    await schema();
    await sql()`update credentials set data = data || jsonb_build_object('counter', ${counter}::int) where id = ${id}`;
  },

  async getInvite(codeHash) {
    await schema();
    const rows = await sql()`select data from invites where code_hash = ${codeHash}`;
    return rows[0]?.data as Invite | undefined;
  },

  async listInvites() {
    await schema();
    const rows = await sql()`select data from invites order by data->>'createdAt'`;
    return rows.map((r) => r.data as Invite);
  },

  async isEmpty() {
    await schema();
    const rows = await sql()`select (select count(*) from invites) + (select count(*) from members) as n`;
    return Number(rows[0].n) === 0;
  },

  async addFirstInvite(invite) {
    await schema();
    return sql().begin(async (tx) => {
      // Блокировка таблиц: два одновременных запроса не создадут два первичных приглашения.
      await tx`lock table invites, members in exclusive mode`;
      const rows = await tx`select (select count(*) from invites) + (select count(*) from members) as n`;
      if (Number(rows[0].n) !== 0) return false;
      await tx`insert into invites (code_hash, data) values (${invite.codeHash}, ${tx.json(invite as unknown as Json)})`;
      return true;
    });
  },

  async addInvite(invite) {
    await schema();
    await sql()`insert into invites (code_hash, data) values (${invite.codeHash}, ${j(invite)})`;
  },

  async putChallenge(c: WebAuthnChallenge) {
    await schema();
    await sql()`delete from webauthn_challenges where expires_at < now()`;
    await sql()`insert into webauthn_challenges (id, purpose, member_id, challenge, expires_at)
      values (${c.id}, ${c.purpose}, ${c.memberId ?? null}, ${c.challenge}, ${c.expiresAt})`;
  },

  async consumeChallenge(id, purpose, now) {
    await schema();
    const rows = await sql()`update webauthn_challenges set used_at = ${now.toISOString()}
      where id = ${id} and purpose = ${purpose} and used_at is null and expires_at > ${now.toISOString()}
      returning id, purpose, member_id, challenge, expires_at`;
    const r = rows[0];
    if (!r) return undefined;
    return {
      id: r.id,
      purpose: r.purpose as WebAuthnChallenge["purpose"],
      memberId: r.member_id ?? undefined,
      challenge: r.challenge,
      expiresAt: new Date(r.expires_at).toISOString(),
    };
  },

  async getTgThreadByClient(clientChatId) {
    await schema();
    const rows = await sql()`select client_chat_id, topic_id, client_label, created_at from tg_threads where client_chat_id = ${clientChatId}`;
    const r = rows[0];
    if (!r) return undefined;
    return {
      clientChatId: r.client_chat_id,
      topicId: Number(r.topic_id),
      clientLabel: r.client_label,
      createdAt: new Date(r.created_at).toISOString(),
    };
  },

  async getTgThreadByTopic(topicId) {
    await schema();
    const rows = await sql()`select client_chat_id, topic_id, client_label, created_at from tg_threads where topic_id = ${topicId}`;
    const r = rows[0];
    if (!r) return undefined;
    return {
      clientChatId: r.client_chat_id,
      topicId: Number(r.topic_id),
      clientLabel: r.client_label,
      createdAt: new Date(r.created_at).toISOString(),
    };
  },

  async putTgThread(t: TgThread) {
    await schema();
    await sql()`insert into tg_threads (client_chat_id, topic_id, client_label, created_at)
      values (${t.clientChatId}, ${t.topicId}, ${t.clientLabel}, ${t.createdAt})
      on conflict (client_chat_id) do update set topic_id = excluded.topic_id, client_label = excluded.client_label`;
  },

  async addLoginLink(link: LoginLink) {
    await schema();
    await sql()`delete from login_links where expires_at < now()`;
    await sql()`insert into login_links (token_hash, member_id, expires_at)
      values (${link.tokenHash}, ${link.memberId}, ${link.expiresAt})`;
  },

  async consumeLoginLink(tokenHash, now) {
    await schema();
    const rows = await sql()`update login_links set used_at = ${now.toISOString()}
      where token_hash = ${tokenHash} and used_at is null and expires_at > ${now.toISOString()}
      returning token_hash, member_id, expires_at, used_at`;
    const r = rows[0];
    if (!r) return undefined;
    return {
      tokenHash: r.token_hash,
      memberId: r.member_id,
      expiresAt: new Date(r.expires_at).toISOString(),
      usedAt: new Date(r.used_at).toISOString(),
    };
  },

  async getMember(id) {
    await schema();
    const rows = await sql()`select data from members where id = ${id}`;
    return rows[0]?.data as Member | undefined;
  },

  async findByEmail(email) {
    await schema();
    const rows = await sql()`select data from members where email = ${email.trim().toLowerCase()}`;
    return rows[0]?.data as Member | undefined;
  },

  async listMembers() {
    await schema();
    const rows = await sql()`select data from members order by data->>'createdAt'`;
    return rows.map((r) => r.data as Member);
  },

  async listCouncilMembers() {
    await schema();
    const rows = await sql()`select data from members
      where data->>'role' = 'council' and data->>'status' = 'active' and data->>'blockedAt' is null
      order by data->>'createdAt'`;
    return rows.map((r) => r.data as Member);
  },

  async updateMember(id, patch) {
    await schema();
    const { cleanPatch, removeKeys } = splitPatch(patch);
    const rows = await sql()`update members set data = (data - ${removeKeys}::text[]) || ${j(cleanPatch)} where id = ${id} returning id`;
    return rows.length > 0;
  },

  async submitVerification(id, v) {
    await schema();
    const rows = await sql()`update members set data = data || ${j({ verification: v, status: "kyc_submitted" })}
      where id = ${id} and data->>'status' <> 'active' returning id`;
    return rows.length > 0;
  },

  async redeem(codeHash, member, now) {
    await schema();
    return sql().begin(async (tx) => {
      // Блокируем строку приглашения: две одновременные регистрации по одному коду невозможны.
      const inv = await tx`select data from invites where code_hash = ${codeHash} for update`;
      const data = inv[0]?.data as Invite | undefined;
      if (!data || data.usedAt || data.revokedAt || new Date(data.expiresAt) <= now) return "unavailable" as const;
      const pseudoTaken = await tx`select 1 from members where lower(data->>'pseudonym') = lower(${member.pseudonym.trim()}) limit 1`;
      if (pseudoTaken.length) return "pseudonym_taken" as const;
      const email = member.email.trim().toLowerCase();
      const normMember = { ...member, email };
      const inserted = await tx`insert into members (id, email, data) values (${member.id}, ${email}, ${tx.json(normMember as unknown as Json)})
        on conflict (email) do nothing returning id`;
      if (!inserted.length) return "email_taken" as const;
      await tx`update invites set data = data || ${tx.json({ usedAt: now.toISOString() })} where code_hash = ${codeHash}`;
      return "ok" as const;
    });
  },
};
