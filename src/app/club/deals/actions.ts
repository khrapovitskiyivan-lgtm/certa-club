"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { curatorSignatureText } from "@/core/curator";
import { dealRole, isOpenStage, stageOf, type DealDisclosure, type DealTerms } from "@/core/deal";
import { currentMember } from "@/server/auth";
import { baseUrl } from "@/server/base-url";
import { logEvent } from "@/server/events";
import { sendMail } from "@/server/mail";
import { store } from "@/server/store";
import { notifyCurators } from "@/server/telegram";

export type DealActionState = { error?: string; done?: boolean };

export async function confirmDealTermsAction(formData: FormData): Promise<void> {
  const me = await currentMember();
  if (!me || me.status !== "active") return;
  const inquiryId = String(formData.get("inquiryId") ?? "");
  const i = await store.getInquiry(inquiryId);
  if (!i || !i.terms || !isOpenStage(stageOf(i))) return;
  const role = dealRole(i, me.id);
  if (!role) return;

  const now = new Date().toISOString();
  const terms: DealTerms = {
    ...i.terms,
    ...(role === "buyer" ? { buyerConfirmedTermsAt: i.terms.buyerConfirmedTermsAt ?? now } : {}),
    ...(role === "seller" ? { sellerConfirmedTermsAt: i.terms.sellerConfirmedTermsAt ?? now } : {}),
  };
  const ok = await store.updateInquiryIf(i.id, stageOf(i), { terms, rev: (i.rev ?? 0) + 1 }, i.rev ?? 0);
  if (!ok) return;

  await logEvent("deal_terms_confirmed", `Сторона (${me.pseudonym}) подтвердила условия по сделке «${i.listingTitle}»`, me.id);
  after(() =>
    notifyCurators(`Условия сделки «${i.listingTitle}» подтверждены участником ${me.pseudonym}.\nКабинет совета: ${baseUrl()}/council`),
  );
  revalidatePath("/council");
  revalidatePath("/club/deals");
  revalidatePath(`/club/deals/${i.id}`);
}

export async function consentDisclosureAction(formData: FormData): Promise<void> {
  const me = await currentMember();
  if (!me || me.status !== "active") return;
  const inquiryId = String(formData.get("inquiryId") ?? "");
  const i = await store.getInquiry(inquiryId);
  if (!i) return;
  const stage = stageOf(i);
  if (stage !== "contract" && stage !== "payment" && stage !== "handover") return;
  const role = dealRole(i, me.id);
  if (!role) return;

  const now = new Date().toISOString();
  const prev = i.disclosure ?? {};
  const buyerAgreedAt = role === "buyer" ? (prev.buyerAgreedAt ?? now) : prev.buyerAgreedAt;
  const sellerAgreedAt = role === "seller" ? (prev.sellerAgreedAt ?? now) : prev.sellerAgreedAt;
  const bothAgreed = Boolean(buyerAgreedAt && sellerAgreedAt);
  const disclosure: DealDisclosure = {
    buyerAgreedAt,
    sellerAgreedAt,
    revealedAt: bothAgreed ? (prev.revealedAt ?? now) : undefined,
  };

  const ok = await store.updateInquiryIf(i.id, stage, { disclosure, rev: (i.rev ?? 0) + 1 }, i.rev ?? 0);
  if (!ok) return;

  await logEvent(
    "deal_disclosure",
    bothAgreed
      ? `Раскрыты имена сторон по сделке «${i.listingTitle}»`
      : `Согласие на раскрытие имени (${me.pseudonym}) по сделке «${i.listingTitle}»`,
    me.id,
  );
  const base = baseUrl();
  after(async () => {
    if (bothAgreed && !prev.revealedAt) {
      for (const pid of [i.fromId, i.authorId]) {
        const party = await store.getMember(pid);
        if (!party) continue;
        await sendMail(
          party.email,
          `Имена сторон открыты: «${i.listingTitle}»`,
          `Здравствуйте, ${party.pseudonym}.\n\nОбе стороны подтвердили согласие на раскрытие данных для оформления договора по сделке «${i.listingTitle}».\n\nКарточка сделки: ${base}/club/deals/${i.id}\n\n${curatorSignatureText()}`,
        );
      }
      await notifyCurators(`Обе стороны дали согласие на раскрытие имён: «${i.listingTitle}».`);
    } else {
      await notifyCurators(`Согласие на раскрытие имени (${me.pseudonym}): «${i.listingTitle}».`);
    }
  });
  revalidatePath("/council");
  revalidatePath("/club/deals");
  revalidatePath(`/club/deals/${i.id}`);
}

export async function withdrawInquiryAction(formData: FormData): Promise<void> {
  const me = await currentMember();
  if (!me || me.status !== "active") return;
  const inquiryId = String(formData.get("inquiryId") ?? "");
  const i = await store.getInquiry(inquiryId);
  if (!i || i.fromId !== me.id) return;
  const stage = stageOf(i);
  if (stage !== "new" && stage !== "connected") return;

  const now = new Date().toISOString();
  const ok = await store.updateInquiryIf(
    i.id,
    stage,
    {
      stage: "cancelled",
      status: "handled",
      stageAt: now,
      withdrawnBy: me.id,
      withdrawnAt: now,
      rev: (i.rev ?? 0) + 1,
    },
    i.rev ?? 0,
  );
  if (!ok) return;

  await logEvent("inquiry_withdrawn", `Отклик отозван инициатором (${me.pseudonym}) по «${i.listingTitle}»`, me.id);
  const base = baseUrl();
  after(async () => {
    const author = await store.getMember(i.authorId);
    if (author && author.role !== "council") {
      await sendMail(
        author.email,
        `Отклик отозван: «${i.listingTitle}»`,
        `Здравствуйте, ${author.pseudonym}.\n\nУчастник отозвал свой отклик по «${i.listingTitle}» до начала экспертизы.\n\nМои сделки: ${base}/club/deals\n\n${curatorSignatureText()}`,
      );
    }
    await notifyCurators(`Отклик отозван инициатором (${me.pseudonym}): «${i.listingTitle}».`);
  });
  revalidatePath("/council");
  revalidatePath("/club/deals");
  revalidatePath(`/club/deals/${i.id}`);
  revalidatePath(`/club/item/${i.listingId}`);
}

export async function openDisputeAction(_prev: DealActionState, formData: FormData): Promise<DealActionState> {
  const me = await currentMember();
  if (!me || me.status !== "active") return { error: "Войдите в клуб" };
  const inquiryId = String(formData.get("inquiryId") ?? "");
  const reason = String(formData.get("reason") ?? "").trim().slice(0, 1000);
  if (reason.length < 5) return { error: "Коротко опишите причину паузы или спора (от 5 символов)" };

  const i = await store.getInquiry(inquiryId);
  if (!i || !isOpenStage(stageOf(i))) return { error: "Сделка уже завершена" };
  if (!dealRole(i, me.id)) return { error: "Нет доступа" };
  if (i.dispute?.status === "open") return { error: "Спор уже открыт" };

  const now = new Date().toISOString();
  const ok = await store.updateInquiryIf(
    i.id,
    stageOf(i),
    {
      dispute: { status: "open", openedBy: me.id, openedAt: now, reason },
      rev: (i.rev ?? 0) + 1,
    },
    i.rev ?? 0,
  );
  if (!ok) return { error: "Сделка обновилась, повторите попытку" };

  await logEvent("deal_dispute_opened", `Открыт спор по сделке «${i.listingTitle}» (${me.pseudonym}): ${reason}`, me.id);
  const base = baseUrl();
  after(async () => {
    const council = await store.listCouncilMembers();
    for (const c of council) {
      await sendMail(
        c.email,
        `Спор / пауза по сделке: «${i.listingTitle}»`,
        `Здравствуйте.\n\nУчастник ${me.pseudonym} поставил сделку «${i.listingTitle}» на паузу.\n\nПричина: ${reason}\n\nКабинет совета: ${base}/council\n\n${curatorSignatureText()}`,
      );
    }
    await notifyCurators(`Спор / пауза по сделке «${i.listingTitle}» от ${me.pseudonym}: ${reason}\nКабинет совета: ${base}/council`);
  });
  revalidatePath("/council");
  revalidatePath("/club/deals");
  revalidatePath(`/club/deals/${i.id}`);
  return { done: true };
}
