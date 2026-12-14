"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { CURRENCIES, rejectText, type Currency, type Listing } from "@/core/listing";
import { createInvite } from "@/core/invites";
import {
  canMoveDeal,
  CHECK_METHODS,
  DEAL_DOC_KINDS,
  DEAL_STAGES,
  dealRole,
  dealStatusMail,
  isCheckMethod,
  isDealDocKind,
  isDealStage,
  isOpenStage,
  isSettlementMethod,
  stageOf,
  type DealDocument,
  type DealStage,
  type DealTerms,
  type ExpertiseRecord,
} from "@/core/deal";
import { cleanName, ownKeys } from "@/core/upload";
import { displayName } from "@/core/expert";
import { curatorSignatureText } from "@/core/curator";
import type { Inquiry } from "@/server/store-types";
import { currentCouncil, revokeSessions } from "@/server/auth";
import { logEvent } from "@/server/events";
import { sendMail } from "@/server/mail";
import { notifyCurators } from "@/server/telegram";
import { store } from "@/server/store";
import { baseUrl } from "@/server/base-url";

export type InviteState = { error?: string; link?: string; code?: string; name?: string };

// Подтверждение участия только с указанием, как совет убедился в личности: решение без следа не принимается.
export async function approveMember(formData: FormData): Promise<void> {
  const me = await currentCouncil();
  if (!me) return;
  const id = String(formData.get("id") ?? "");
  const method = String(formData.get("checkMethod") ?? "");
  const note = String(formData.get("checkNote") ?? "").trim().slice(0, 300);
  if (!isCheckMethod(method)) return;
  const m = await store.getMember(id);
  if (!m || m.status !== "kyc_submitted") return;
  const now = new Date().toISOString();
  await store.updateMember(id, { status: "active", activatedAt: now, checkedBy: me.id, checkedAt: now, checkMethod: method, checkNote: note || undefined });
  await logEvent("approved", `Участие подтверждено: ${m.pseudonym}, ${CHECK_METHODS[method].toLowerCase()}${note ? ` (${note})` : ""}, решил ${me.pseudonym}`, id);
  const base = baseUrl();
  after(() =>
    sendMail(
      m.email,
      "Участие в Certa подтверждено",
      `Здравствуйте, ${m.pseudonym}.\n\nЭкспертный совет подтвердил ваше участие. Теперь вы можете размещать вещи, оставлять запросы и откликаться на лоты.\n\nВитрина клуба: ${base}/club\n\n${curatorSignatureText()}`,
    ),
  );
  revalidatePath("/council");
}

export async function issueInvite(_prev: InviteState, formData: FormData): Promise<InviteState> {
  if (!(await currentCouncil())) return { error: "Нет прав" };
  const name = String(formData.get("name") ?? "").trim();
  const days = Number(formData.get("days") ?? 14);
  const referrerId = String(formData.get("referrerId") ?? "").trim();
  if (name.length < 2) return { error: "Укажите имя приглашённого" };
  if (!Number.isInteger(days) || days < 1 || days > 60) return { error: "Срок от 1 до 60 дней" };
  const refMember = referrerId ? await store.getMember(referrerId) : undefined;
  const referrer = refMember && refMember.status === "active" ? { id: refMember.id, name: `${refMember.pseudonym} (${refMember.fullName})` } : undefined;
  const { code, invite } = createInvite(name, new Date(), days, referrer);
  await store.addInvite(invite);
  await logEvent(
    "invite_created",
    `Создано приглашение «${invite.inviteeName}» на ${days} дн.${refMember ? ` (рекомендовал ${refMember.pseudonym})` : ""}`,
  );
  const base = baseUrl();
  revalidatePath("/council");
  // Код показывается один раз: в хранилище остаётся только хеш.
  return { code, name: invite.inviteeName, link: `${base}/invite/${code}` };
}

// Отзыв неиспользованного приглашения: ссылка перестаёт работать.
export async function revokeInviteAction(formData: FormData): Promise<void> {
  const me = await currentCouncil();
  if (!me) return;
  const codeHash = String(formData.get("codeHash") ?? "");
  const inv = (await store.listInvites()).find((i) => i.codeHash === codeHash);
  if (inv && (await store.revokeInvite(codeHash, new Date()))) {
    await logEvent("invite_revoked", `Отозвано приглашение «${inv.inviteeName}» (${me.pseudonym})`);
  }
  revalidatePath("/council");
}

// Удаление незавершённой регистрации (участник не подтверждён и не член совета).
export async function deleteUnfinishedAction(formData: FormData): Promise<void> {
  const me = await currentCouncil();
  if (!me) return;
  const id = String(formData.get("id") ?? "");
  const m = await store.getMember(id);
  if (m && (await store.deleteUnfinishedMember(id))) {
    await logEvent("member_deleted", `Удалена незавершённая регистрация: ${m.pseudonym} (${me.pseudonym})`);
  }
  revalidatePath("/council");
}

const ROLE_NAMES = { member: "участник", expert: "эксперт", council: "экспертный совет" } as const;
type Role = keyof typeof ROLE_NAMES;

// Смена роли подтверждённого участника. Последнего члена совета снять нельзя.
export async function setRoleAction(formData: FormData): Promise<void> {
  const me = await currentCouncil();
  if (!me) return;
  const id = String(formData.get("id") ?? "");
  const role = String(formData.get("role") ?? "") as Role;
  if (!(role in ROLE_NAMES)) return;
  const m = await store.getMember(id);
  if (!m || m.status !== "active") return;
  const current = (m.role ?? "member") as Role;
  if (current === role) return;
  if (current === "council") {
    const councils = (await store.listMembers()).filter((x) => x.role === "council" && x.status === "active");
    if (councils.length <= 1) return;
  }
  await store.updateMember(id, { role });
  await logEvent("role_changed", `Роль ${m.pseudonym}: ${ROLE_NAMES[current]} → ${ROLE_NAMES[role]} (${me.pseudonym})`, id);
  revalidatePath("/council");
}

// Сброс защиты входа: участник потерял телефон, коды и устройства. Удаляются ключи и 2FA-код, сессии гаснут.
// Дальше он входит по почте и паролю и заново настраивает 6-значный код или ключ.
// Себе сбросить нельзя: это делает второй член совета.
export async function resetKeysAction(formData: FormData): Promise<void> {
  const me = await currentCouncil();
  if (!me) return;
  const id = String(formData.get("id") ?? "");
  if (id === me.id) return;
  const m = await store.getMember(id);
  if (!m) return;
  const n = await store.deleteCredentials(id);
  const hadTotp = Boolean(m.totpSecretEnc || m.totpPendingEnc || m.totpEnabledAt);
  if (n === 0 && !hadTotp) return;
  if (hadTotp) {
    await store.updateMember(id, {
      totpSecretEnc: null,
      totpPendingEnc: null,
      totpEnabledAt: null,
      totpLastStep: null,
      totpRecoveryHashes: null,
    });
  }
  await revokeSessions(m);
  await logEvent("passkey_reset", `Сброшена защита входа (ключи: ${n}${hadTotp ? ", 2FA" : ""}): ${m.pseudonym} (${me.pseudonym})`, id);
  after(() =>
    sendMail(
      m.email,
      "Certa: сброшена защита входа",
      `Совет клуба сбросил ваши ключи и код подтверждения входа. Войдите на сайт по почте и паролю и настройте защиту заново.

Если вы об этом не просили, сразу свяжитесь с куратором клуба.

${baseUrl()}/login`,
    ),
  );
  revalidatePath("/council");
  revalidatePath("/club/password");
}

// Блокировка участника: все его сессии гаснут сразу, вход закрыт. Себя заблокировать нельзя,
// поэтому в совете всегда остаётся хотя бы один незаблокированный член.
export async function setBlockedAction(formData: FormData): Promise<void> {
  const me = await currentCouncil();
  if (!me) return;
  const id = String(formData.get("id") ?? "");
  const block = formData.get("block") === "1";
  if (id === me.id) return;
  const m = await store.getMember(id);
  if (!m || Boolean(m.blockedAt) === block) return;
  if (block && m.role === "council") {
    const others = (await store.listMembers()).filter((x) => x.id !== id && x.role === "council" && x.status === "active" && !x.blockedAt);
    if (others.length === 0) return;
  }
  if (block) {
    await store.updateMember(id, { blockedAt: new Date().toISOString() });
    await revokeSessions(m);
    const withdrawn = await store.withdrawMemberListings(id, new Date());
    if (withdrawn > 0) {
      await logEvent("listing_withdrawn", `Сняты лоты заблокированного участника (${withdrawn}): ${m.pseudonym} (${me.pseudonym})`, id);
      revalidatePath("/club");
    }
  } else {
    await store.updateMember(id, { blockedAt: null });
  }
  await logEvent(block ? "member_blocked" : "member_unblocked", `${block ? "Заблокирован" : "Разблокирован"}: ${m.pseudonym} (${me.pseudonym})`, id);
  revalidatePath("/council");
}

// Письмо обеим сторонам о новом этапе; заметка куратора в письмо не попадает.
function mailParties(i: Inquiry, stage: DealStage) {
  const url = `${baseUrl()}/club/deals`;
  after(async () => {
    for (const pid of [i.fromId, i.authorId]) {
      const m = await store.getMember(pid);
      const role = dealRole(i, pid);
      if (!m || !role) continue;
      const mail = dealStatusMail({ role, pseudonym: m.pseudonym, title: i.listingTitle, stage }, url);
      await sendMail(m.email, mail.subject, mail.text);
    }
  });
}

// Куратор ведёт сделку по отклику: этап и заметка. Каждая смена этапа попадает в журнал.
// Этап меняется только по таблице переходов (canMoveDeal): без перескоков и без возврата из закрытой.
export async function updateDealAction(formData: FormData): Promise<void> {
  const me = await currentCouncil();
  if (!me) return;
  const id = String(formData.get("id") ?? "");
  const stage = String(formData.get("stage") ?? "");
  const note = String(formData.get("note") ?? "").trim().slice(0, 1000);
  const expectedStageRaw = formData.get("expectedStage");
  const expectedRevRaw = formData.get("rev");
  const expectedRev = expectedRevRaw !== null && Number.isInteger(Number(expectedRevRaw)) ? Number(expectedRevRaw) : undefined;
  if (!isDealStage(stage)) return;
  const i = await store.getInquiry(id);
  if (!i) return;
  const from = stageOf(i);
  if (typeof expectedStageRaw === "string" && expectedStageRaw !== from) return;
  if (!canMoveDeal(from, stage)) return;
  // Пока открыт спор, сделка заморожена: нельзя двигать этап (кроме отмены или сохранения заметки).
  if (i.dispute?.status === "open" && stage !== from && stage !== "cancelled") return;
  const changed = from !== stage;
  const now = new Date().toISOString();
  const ok = await store.updateInquiryIf(
    id,
    from,
    {
      stage,
      note,
      status: stage === "new" ? "new" : "handled",
      rev: (i.rev ?? 0) + 1,
      ...(changed ? { stageAt: now } : {}),
    },
    expectedRev,
  );
  if (!ok) return;
  if (changed) {
    await logEvent("deal_stage", `Сделка «${i.listingTitle}» (${i.fromPseudonym} → ${i.authorPseudonym}): ${DEAL_STAGES[stage]}, ${me.pseudonym}`, me.id);
    if (stage !== "new") mailParties(i, stage);
  }
  // Сделка закрыта: вещь продана или запрос исполнен. Лот уходит с витрины, остальные открытые отклики по нему останавливаются.
  if (changed && stage === "closed") {
    if (await store.withdrawListing(i.listingId, new Date())) {
      await logEvent("listing_withdrawn", `Снято после сделки: «${i.listingTitle}» (${me.pseudonym})`, me.id);
    }
    const others = (await store.listInquiries()).filter((x) => x.listingId === i.listingId && x.id !== i.id && isOpenStage(stageOf(x)));
    for (const o of others) {
      const closedOther = await store.updateInquiryIf(
        o.id,
        stageOf(o),
        { stage: "cancelled", status: "handled", stageAt: now, rev: (o.rev ?? 0) + 1 },
        o.rev ?? 0,
      );
      if (!closedOther) continue;
      await logEvent("deal_stage", `Сделка «${o.listingTitle}» (${o.fromPseudonym} → ${o.authorPseudonym}): остановлена, лот продан по другому отклику`, me.id);
      mailParties(o, "cancelled");
    }
    revalidatePath("/club");
    revalidatePath(`/club/item/${i.listingId}`);
  }
  revalidatePath("/council");
  revalidatePath("/club/deals");
  revalidatePath(`/club/deals/${id}`);
}

// Тестовые лоты для демонстрации витрины. Автор условный, псевдоним «Демо».
const DEMO: Omit<Listing, "id" | "createdAt" | "status" | "authorId" | "authorPseudonym" | "demo">[] = [
  {
    kind: "offer",
    category: "watches",
    title: "Patek Philippe Nautilus 5711/1A",
    description: "Синий циферблат, сталь. Полный комплект: коробка, документы, сервис 2024 года. Тестовый лот.",
    amount: 12500000,
    currency: "RUB",
    country: "Россия",
    city: "Москва",
    photos: ["/demo/watch.svg"],
  },
  {
    kind: "offer",
    category: "jewelry",
    title: "Кольцо с бриллиантом 2,1 карата",
    description: "Платина, сертификат GIA, огранка «принцесса». Тестовый лот.",
    onRequest: true,
    currency: "USD",
    country: "ОАЭ",
    city: "Дубай",
    photos: ["/demo/ring.svg"],
  },
  {
    kind: "offer",
    category: "art",
    title: "Морской пейзаж на закате, холст, масло",
    description: "Конец XIX века, провенанс прослеживается до 1920-х. Экспертиза по запросу. Тестовый лот.",
    amount: 180000,
    currency: "EUR",
    country: "Великобритания",
    city: "Лондон",
    photos: ["/demo/painting.svg"],
  },
  {
    kind: "offer",
    category: "collectibles",
    title: "Золотая монета 1913 года",
    description: "Сохранность AU, в слабе. Тестовый лот.",
    amount: 950000,
    currency: "RUB",
    country: "Россия",
    city: "Санкт-Петербург",
    photos: ["/demo/coin.svg"],
  },
  {
    kind: "request",
    category: "watches",
    title: "Audemars Piguet Royal Oak 15500",
    description: "Синий или серый циферблат, полный комплект. Тестовый запрос.",
    amount: 4000000,
    currency: "RUB",
    country: "Россия",
    city: "Москва",
  },
  {
    kind: "request",
    category: "art",
    title: "Графика русского авангарда",
    description: "Работы на бумаге 1910–1920-х, с провенансом. Тестовый запрос.",
    currency: "EUR",
    country: "Швейцария",
    city: "Женева",
  },
];

export async function createDemoListingsAction(): Promise<void> {
  const me = await currentCouncil();
  if (!me) return;
  const now = new Date().toISOString();
  for (const d of DEMO) {
    await store.addListing({ ...d, id: randomUUID(), authorId: "demo", authorPseudonym: "Демо", demo: true, status: "active", createdAt: now });
  }
  await logEvent("demo_created", `Созданы тестовые лоты (${me.pseudonym})`);
  revalidatePath("/club");
  revalidatePath("/council");
}

export async function withdrawDemoListingsAction(): Promise<void> {
  const me = await currentCouncil();
  if (!me) return;
  const now = new Date();
  for (const l of await store.listListings()) {
    if (l.demo && l.status === "active") await store.withdrawListing(l.id, now);
  }
  await logEvent("demo_withdrawn", `Тестовые лоты сняты (${me.pseudonym})`);
  revalidatePath("/club");
  revalidatePath("/council");
}

// Модерация лотов: решение принимается один раз и только по той версии лота, что совет видел.
// Если автор успел исправить лот, решение не пройдёт, лот останется на проверке в новой версии.
function formRev(formData: FormData): number {
  const n = Number(formData.get("rev"));
  return Number.isInteger(n) && n >= 0 ? n : -1;
}

async function mailAuthor(l: Listing, subject: string, text: string) {
  const author = await store.getMember(l.authorId);
  if (!author) return;
  const base = baseUrl();
  after(() => sendMail(author.email, subject, `${text}\n\nОткрыть лот: ${base}/club/item/${l.id}`));
}

export async function approveListingAction(formData: FormData): Promise<void> {
  const me = await currentCouncil();
  if (!me) return;
  const l = await store.getListing(String(formData.get("id") ?? ""));
  if (!l) return;
  const ok = await store.updateListingIf(l.id, ["pending"], { status: "active", reviewedAt: new Date().toISOString(), reviewedBy: me.id, rejectReason: null }, formRev(formData));
  if (!ok) return;
  await logEvent("listing_approved", `Лот опубликован: «${l.title}» (${l.authorPseudonym}), решил ${me.pseudonym}`, me.id);
  if (l.quiet) {
    await mailAuthor(
      l,
      "Тихий лот принят",
      `Здравствуйте, ${l.authorPseudonym}.\n\nЭкспертный совет принял тихий лот «${l.title}» в закрытый каталог куратора. На общей витрине он не показывается.\n\n${curatorSignatureText()}`,
    );
  } else {
    await mailAuthor(
      l,
      "Лот опубликован",
      `Здравствуйте, ${l.authorPseudonym}.\n\nЭкспертный совет проверил лот «${l.title}» и опубликовал его на витрине Certa.\n\n${curatorSignatureText()}`,
    );
  }
  revalidatePath("/council");
  revalidatePath("/club");
}

export async function rejectListingAction(formData: FormData): Promise<void> {
  const me = await currentCouncil();
  if (!me) return;
  const l = await store.getListing(String(formData.get("id") ?? ""));
  const reason = rejectText(String(formData.get("reason") ?? ""), String(formData.get("note") ?? ""));
  if (!l || !reason) return;
  const ok = await store.updateListingIf(l.id, ["pending"], { status: "rejected", rejectReason: reason, reviewedAt: new Date().toISOString(), reviewedBy: me.id }, formRev(formData));
  if (!ok) return;
  await logEvent("listing_rejected", `Лот отклонён: «${l.title}» (${l.authorPseudonym}), решил ${me.pseudonym}: ${reason}`, me.id);
  await mailAuthor(
    l,
    "Лот нужно доработать",
    `Здравствуйте, ${l.authorPseudonym}.\n\nЭкспертный совет вернул лот «${l.title}» на доработку.\n\nПричина: ${reason}\n\nИсправьте лот и отправьте его снова: кнопка «Исправить» на странице лота.\n\n${curatorSignatureText()}`,
  );
  revalidatePath("/council");
}

// Назначение профильного эксперта на открытую сделку; стороны сделки не могут быть её экспертом.
export async function assignExpertAction(formData: FormData): Promise<void> {
  const me = await currentCouncil();
  if (!me) return;
  const inquiryId = String(formData.get("inquiryId") ?? "");
  const expertMemberId = String(formData.get("expertMemberId") ?? "");
  const i = await store.getInquiry(inquiryId);
  if (!i || !isOpenStage(stageOf(i))) return;
  const ex = await store.getMember(expertMemberId);
  if (!ex || ex.status !== "active" || ex.blockedAt) return;
  if (ex.role !== "expert" && ex.role !== "council") return;
  if (ex.id === i.authorId || ex.id === i.fromId) return;
  // Конфликт интересов: эксперт не может оценивать сделки тех, кого сам рекомендовал.
  const [author, from] = await Promise.all([store.getMember(i.authorId), store.getMember(i.fromId)]);
  if (author?.invitedByMemberId === ex.id || from?.invitedByMemberId === ex.id) return;

  const profile = (await store.listExperts()).find((p) => p.memberId === ex.id);
  const expertName = profile ? displayName(profile) : ex.pseudonym;
  const now = new Date().toISOString();
  const expertise: ExpertiseRecord = {
    expertMemberId: ex.id,
    expertName,
    status: "assigned",
    assignedAt: now,
    assignedBy: me.id,
  };
  const ok = await store.updateInquiryIf(
    i.id,
    stageOf(i),
    { expertise, rev: (i.rev ?? 0) + 1 },
    i.rev ?? 0,
  );
  if (!ok) return;

  await logEvent("expertise_assigned", `Назначен эксперт ${expertName} на «${i.listingTitle}» (${me.pseudonym})`, me.id);
  const base = baseUrl();
  after(async () => {
    await sendMail(
      ex.email,
      `Заявка на экспертизу: «${i.listingTitle}»`,
      `Здравствуйте.\n\nКуратор клуба назначил вас экспертом по лоту «${i.listingTitle}».\n\nПримите или отклоните заявку в кабинете эксперта: ${base}/expert\n\n${curatorSignatureText()}`,
    );
    await notifyCurators(`Назначен эксперт ${expertName} по сделке «${i.listingTitle}».\nКабинет совета: ${base}/council`);
  });
  revalidatePath("/council");
  revalidatePath("/expert");
  revalidatePath("/club/deals");
}

// Фиксация условий сделки куратором: цена, оплата экспертизы до осмотра, способ расчёта.
// При обновлении условий подтверждения сторон сбрасываются.
export async function updateDealTermsAction(formData: FormData): Promise<void> {
  const me = await currentCouncil();
  if (!me) return;
  const inquiryId = String(formData.get("inquiryId") ?? "");
  const i = await store.getInquiry(inquiryId);
  if (!i || !isOpenStage(stageOf(i))) return;

  const rawAmount = String(formData.get("agreedAmount") ?? "").trim().replace(/[\s,]/g, "");
  if (rawAmount !== "" && !/^\d{1,12}$/.test(rawAmount)) return;
  const agreedAmount = rawAmount === "" ? undefined : Number(rawAmount);
  const rawCur = String(formData.get("agreedCurrency") ?? "RUB");
  const agreedCurrency: Currency = rawCur in CURRENCIES ? (rawCur as Currency) : "RUB";
  const expertiseCostNote = String(formData.get("expertiseCostNote") ?? "").trim().slice(0, 500) || undefined;
  const rawMethod = String(formData.get("settlementMethod") ?? "");
  const settlementMethod = isSettlementMethod(rawMethod) ? rawMethod : undefined;
  const settlementNote = String(formData.get("settlementNote") ?? "").trim().slice(0, 300) || undefined;

  const terms: DealTerms = {
    agreedAmount,
    agreedCurrency: agreedAmount !== undefined ? agreedCurrency : undefined,
    expertiseCostNote,
    settlementMethod,
    settlementNote,
  };
  const ok = await store.updateInquiryIf(
    i.id,
    stageOf(i),
    { terms, rev: (i.rev ?? 0) + 1 },
    i.rev ?? 0,
  );
  if (!ok) return;

  await logEvent("deal_terms", `Обновлены условия сделки «${i.listingTitle}» (${me.pseudonym})`, me.id);
  revalidatePath("/council");
  revalidatePath("/club/deals");
  revalidatePath(`/club/deals/${i.id}`);
}

export async function addDealDocAction(formData: FormData): Promise<void> {
  const me = await currentCouncil();
  if (!me) return;
  const inquiryId = String(formData.get("inquiryId") ?? "");
  const kind = String(formData.get("kind") ?? "");
  if (!isDealDocKind(kind)) return;
  const docRaw = String(formData.get("doc") ?? "");
  const [rawKey, ...rest] = docRaw.split("|");
  const key = ownKeys([rawKey], me.id, "doc")[0];
  if (!key) return;
  const name = cleanName(rest.join("|"));

  const i = await store.getInquiry(inquiryId);
  if (!i) return;
  const doc: DealDocument = {
    id: randomUUID(),
    kind,
    key,
    name,
    addedAt: new Date().toISOString(),
    addedBy: me.id,
  };
  const docs = [...(i.docs ?? []), doc];
  const ok = await store.updateInquiryIf(
    i.id,
    stageOf(i),
    { docs, rev: (i.rev ?? 0) + 1 },
    i.rev ?? 0,
  );
  if (!ok) return;

  await logEvent("deal_doc_added", `Документ «${DEAL_DOC_KINDS[kind]}» к сделке «${i.listingTitle}» (${me.pseudonym})`, me.id);
  const base = baseUrl();
  after(async () => {
    for (const pid of [i.fromId, i.authorId]) {
      const party = await store.getMember(pid);
      if (!party) continue;
      await sendMail(
        party.email,
        `Новый документ по сделке «${i.listingTitle}»`,
        `Здравствуйте, ${party.pseudonym}.\n\nКуратор добавил документ «${DEAL_DOC_KINDS[kind]}» (${name}) в карточку сделки «${i.listingTitle}».\n\nОткрыть сделку: ${base}/club/deals/${i.id}\n\n${curatorSignatureText()}`,
      );
    }
  });
  revalidatePath("/council");
  revalidatePath("/club/deals");
  revalidatePath(`/club/deals/${i.id}`);
}

export async function resolveDisputeAction(formData: FormData): Promise<void> {
  const me = await currentCouncil();
  if (!me) return;
  const inquiryId = String(formData.get("inquiryId") ?? "");
  const resolution = String(formData.get("resolution") ?? "").trim().slice(0, 1000);
  if (resolution.length < 5) return;
  const i = await store.getInquiry(inquiryId);
  if (!i || i.dispute?.status !== "open") return;

  const now = new Date().toISOString();
  const ok = await store.updateInquiryIf(
    i.id,
    stageOf(i),
    {
      dispute: { ...i.dispute, status: "resolved", resolvedAt: now, resolvedBy: me.id, resolution },
      rev: (i.rev ?? 0) + 1,
    },
    i.rev ?? 0,
  );
  if (!ok) return;

  await logEvent("deal_dispute_resolved", `Спор по сделке «${i.listingTitle}» закрыт советом (${me.pseudonym}): ${resolution}`, me.id);
  const base = baseUrl();
  after(async () => {
    for (const pid of [i.fromId, i.authorId]) {
      const party = await store.getMember(pid);
      if (!party) continue;
      await sendMail(
        party.email,
        `Решение совета по сделке «${i.listingTitle}»`,
        `Здравствуйте, ${party.pseudonym}.\n\nЭкспертный совет рассмотрел обращение по сделке «${i.listingTitle}».\n\nРешение: ${resolution}\n\nКарточка сделки: ${base}/club/deals/${i.id}\n\n${curatorSignatureText()}`,
      );
    }
    await notifyCurators(`Спор по сделке «${i.listingTitle}» закрыт (${me.pseudonym}).`);
  });
  revalidatePath("/council");
  revalidatePath("/club/deals");
  revalidatePath(`/club/deals/${i.id}`);
}

export async function createQuietDealAction(formData: FormData): Promise<void> {
  const me = await currentCouncil();
  if (!me) return;
  const listingId = String(formData.get("listingId") ?? "").trim();
  const requestId = String(formData.get("requestId") ?? "").trim();
  if (!listingId || !requestId) return;

  const [quiet, req] = await Promise.all([store.getListing(listingId), store.getListing(requestId)]);
  if (!quiet || !quiet.quiet || quiet.status !== "active") return;
  if (!req || req.kind !== "request" || req.status !== "active") return;
  if (quiet.authorId === req.authorId) return;

  const existing = (await store.listInquiries()).find(
    (x) => x.listingId === quiet.id && x.fromId === req.authorId && isOpenStage(stageOf(x)),
  );
  if (existing) return;

  const reqAuthor = await store.getMember(req.authorId);
  if (!reqAuthor || reqAuthor.status !== "active" || reqAuthor.blockedAt) return;

  const id = randomUUID();
  const now = new Date().toISOString();
  await store.addInquiry({
    id,
    listingId: quiet.id,
    listingKind: quiet.kind,
    listingTitle: quiet.title,
    authorId: quiet.authorId,
    authorPseudonym: quiet.authorPseudonym,
    fromId: reqAuthor.id,
    fromPseudonym: reqAuthor.pseudonym,
    message: `Подбор совета по запросу «${req.title}»`,
    status: "new",
    createdAt: now,
    stage: "new",
    stageAt: now,
  });

  await logEvent(
    "inquiry",
    `Совет создал сделку по тихому лоту «${quiet.title}» и запросу «${req.title}» (${me.pseudonym})`,
    me.id,
  );

  const base = baseUrl();
  after(async () => {
    const deal = { listingKind: quiet.kind, authorId: quiet.authorId, fromId: reqAuthor.id };
    const url = `${base}/club/deals/${id}`;
    const quietAuthor = await store.getMember(quiet.authorId);
    if (quietAuthor && quietAuthor.role !== "council") {
      const mail = dealStatusMail(
        { role: dealRole(deal, quietAuthor.id)!, pseudonym: quietAuthor.pseudonym, title: quiet.title, stage: "new" },
        url,
      );
      await sendMail(quietAuthor.email, "Подобран запрос к вашему тихому лоту", mail.text);
    }
    if (reqAuthor.role !== "council") {
      const mail = dealStatusMail(
        { role: dealRole(deal, reqAuthor.id)!, pseudonym: reqAuthor.pseudonym, title: quiet.title, stage: "new" },
        url,
      );
      await sendMail(reqAuthor.email, "Куратор подобрал лот под ваш запрос", mail.text);
    }
    await notifyCurators(
      `Сделка по тихому лоту «${quiet.title}» и запросу «${req.title}» создана (${me.pseudonym}).\nКарточка: ${base}/council`,
    );
  });

  revalidatePath("/council");
  revalidatePath("/club/deals");
  revalidatePath("/club/lots");
  revalidatePath(`/club/item/${quiet.id}`);
}
