"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { EXPERTISE_VERDICTS, isExpertiseVerdict, isOpenStage, stageOf } from "@/core/deal";
import { curatorSignatureText } from "@/core/curator";
import { cleanName, fileUrl, ownKeys } from "@/core/upload";
import { currentMember, strongSession } from "@/server/auth";
import { baseUrl } from "@/server/base-url";
import { logEvent } from "@/server/events";
import { sendMail } from "@/server/mail";
import { store, type Member } from "@/server/store";
import { notifyCurators } from "@/server/telegram";

export type ExpertActionState = { error?: string; done?: boolean; values?: Record<string, string> };

async function currentExpert(): Promise<Member | null> {
  const m = await currentMember();
  if (!m || m.status !== "active") return null;
  if (m.role === "expert") return m;
  if (m.role === "council" && (await strongSession())) return m;
  return null;
}

function notifyCouncilAndTg(subject: string, body: string, tgText: string) {
  after(async () => {
    const base = baseUrl();
    const council = await store.listCouncilMembers();
    for (const c of council) {
      await sendMail(c.email, subject, `${body}\n\nКабинет совета: ${base}/council\n\n${curatorSignatureText()}`);
    }
    await notifyCurators(`${tgText}\nКабинет совета: ${base}/council`);
  });
}

export async function acceptExpertiseAction(formData: FormData): Promise<void> {
  const me = await currentExpert();
  if (!me) return;
  const inquiryId = String(formData.get("inquiryId") ?? "");
  const i = await store.getInquiry(inquiryId);
  if (!i || !isOpenStage(stageOf(i))) return;
  if (i.expertise?.expertMemberId !== me.id || i.expertise.status !== "assigned") return;

  const now = new Date().toISOString();
  const ok = await store.updateInquiryIf(
    i.id,
    stageOf(i),
    {
      expertise: { ...i.expertise, status: "accepted", respondedAt: now },
      rev: (i.rev ?? 0) + 1,
    },
    i.rev ?? 0,
  );
  if (!ok) return;

  await logEvent("expertise_accepted", `Эксперт ${i.expertise.expertName} принял заявку по «${i.listingTitle}»`, me.id);
  notifyCouncilAndTg(
    `Эксперт принял заявку: «${i.listingTitle}»`,
    `Здравствуйте.\n\nЭксперт ${i.expertise.expertName} подтвердил готовность провести экспертизу по сделке «${i.listingTitle}».`,
    `Эксперт ${i.expertise.expertName} принял заявку: «${i.listingTitle}»`,
  );
  revalidatePath("/expert");
  revalidatePath("/council");
  revalidatePath("/club/deals");
}

export async function declineExpertiseAction(_prev: ExpertActionState, formData: FormData): Promise<ExpertActionState> {
  const me = await currentExpert();
  if (!me) return { error: "Нет доступа" };
  const inquiryId = String(formData.get("inquiryId") ?? "");
  const declineReason = String(formData.get("declineReason") ?? "").trim().slice(0, 500);
  if (declineReason.length < 3) {
    return { error: "Коротко укажите причину, почему не можете взять заявку", values: { declineReason } };
  }

  const i = await store.getInquiry(inquiryId);
  if (!i || !isOpenStage(stageOf(i))) return { error: "Сделка не найдена или закрыта" };
  if (i.expertise?.expertMemberId !== me.id || i.expertise.status !== "assigned") {
    return { error: "Заявка уже обработана" };
  }

  const now = new Date().toISOString();
  const ok = await store.updateInquiryIf(
    i.id,
    stageOf(i),
    {
      expertise: { ...i.expertise, status: "declined", respondedAt: now, declineReason },
      rev: (i.rev ?? 0) + 1,
    },
    i.rev ?? 0,
  );
  if (!ok) return { error: "Состояние изменилось, обновите страницу" };

  await logEvent("expertise_declined", `Эксперт ${i.expertise.expertName} отклонил заявку по «${i.listingTitle}»: ${declineReason}`, me.id);
  notifyCouncilAndTg(
    `Эксперт отклонил заявку: «${i.listingTitle}»`,
    `Здравствуйте.\n\nЭксперт ${i.expertise.expertName} отклонил заявку по сделке «${i.listingTitle}».\n\nПричина: ${declineReason}`,
    `Эксперт ${i.expertise.expertName} отклонил заявку по «${i.listingTitle}»: ${declineReason}`,
  );
  revalidatePath("/expert");
  revalidatePath("/council");
  revalidatePath("/club/deals");
  return { done: true };
}

export async function recordIntakeAction(_prev: ExpertActionState, formData: FormData): Promise<ExpertActionState> {
  const me = await currentExpert();
  if (!me) return { error: "Нет доступа" };
  const inquiryId = String(formData.get("inquiryId") ?? "");
  const intakeNote = String(formData.get("intakeNote") ?? "").trim().slice(0, 2000);
  if (intakeNote.length < 5) {
    return { error: "Опишите состояние, комплектность и серийный номер при приёме", values: { intakeNote } };
  }

  const i = await store.getInquiry(inquiryId);
  if (!i || !isOpenStage(stageOf(i))) return { error: "Сделка не найдена или закрыта" };
  if (i.expertise?.expertMemberId !== me.id || i.expertise.status !== "accepted") {
    return { error: "Сначала примите заявку на экспертизу" };
  }

  const photos = ownKeys(formData.getAll("photo"), me.id, "photo").slice(0, 6).map(fileUrl);
  const now = new Date().toISOString();
  const ok = await store.updateInquiryIf(
    i.id,
    stageOf(i),
    {
      expertise: {
        ...i.expertise,
        status: "received",
        receivedAt: now,
        intakeNote,
        intakePhotos: photos.length > 0 ? photos : undefined,
      },
      rev: (i.rev ?? 0) + 1,
    },
    i.rev ?? 0,
  );
  if (!ok) return { error: "Состояние изменилось, обновите страницу" };

  await logEvent("expertise_received", `Вещь принята на осмотр экспертом ${i.expertise.expertName}: «${i.listingTitle}»`, me.id);
  notifyCouncilAndTg(
    `Вещь принята на осмотр: «${i.listingTitle}»`,
    `Здравствуйте.\n\nЭксперт ${i.expertise.expertName} зафиксировал приём предмета на осмотр по сделке «${i.listingTitle}».\n\nФиксация: ${intakeNote}`,
    `Вещь принята на осмотр (${i.expertise.expertName}): «${i.listingTitle}»`,
  );
  revalidatePath("/expert");
  revalidatePath("/council");
  revalidatePath("/club/deals");
  return { done: true };
}

export async function submitReportAction(_prev: ExpertActionState, formData: FormData): Promise<ExpertActionState> {
  const me = await currentExpert();
  if (!me) return { error: "Нет доступа" };
  const inquiryId = String(formData.get("inquiryId") ?? "");
  const verdict = String(formData.get("verdict") ?? "");
  const summary = String(formData.get("summary") ?? "").trim().slice(0, 2000);
  const values = { verdict, summary };
  if (!isExpertiseVerdict(verdict)) return { error: "Выберите итоговый вердикт", values };
  if (summary.length < 10) return { error: "Опишите выводы экспертизы подробнее (от 10 символов)", values };

  const i = await store.getInquiry(inquiryId);
  if (!i || !isOpenStage(stageOf(i))) return { error: "Сделка не найдена или закрыта" };
  if (i.expertise?.expertMemberId !== me.id || (i.expertise.status !== "received" && i.expertise.status !== "accepted")) {
    return { error: "Нельзя отправить заключение на текущем этапе" };
  }

  const docRaw = String(formData.get("doc") ?? "");
  let reportDoc: { key: string; name: string } | undefined;
  if (docRaw) {
    const [rawKey, ...rest] = docRaw.split("|");
    const validKey = ownKeys([rawKey], me.id, "doc")[0];
    if (validKey) reportDoc = { key: validKey, name: cleanName(rest.join("|")) };
  }

  const now = new Date().toISOString();
  const ok = await store.updateInquiryIf(
    i.id,
    stageOf(i),
    {
      expertise: {
        ...i.expertise,
        status: "completed",
        completedAt: now,
        verdict,
        summary,
        reportDoc,
      },
      rev: (i.rev ?? 0) + 1,
    },
    i.rev ?? 0,
  );
  if (!ok) return { error: "Состояние изменилось, обновите страницу" };

  await logEvent("expertise_completed", `Заключение готово (${EXPERTISE_VERDICTS[verdict]}): «${i.listingTitle}», эксперт ${i.expertise.expertName}`, me.id);
  notifyCouncilAndTg(
    `Готово заключение экспертизы: «${i.listingTitle}»`,
    `Здравствуйте.\n\nЭксперт ${i.expertise.expertName} завершил экспертизу по сделке «${i.listingTitle}».\n\nВердикт: ${EXPERTISE_VERDICTS[verdict]}\nВывод: ${summary}`,
    `Заключение готово (${EXPERTISE_VERDICTS[verdict]}): «${i.listingTitle}», эксперт ${i.expertise.expertName}`,
  );
  revalidatePath("/expert");
  revalidatePath("/council");
  revalidatePath("/club/deals");
  return { done: true };
}
