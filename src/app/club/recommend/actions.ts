"use server";

import { after } from "next/server";
import { curatorSignatureText } from "@/core/curator";
import { currentMember, recommendLimiter } from "@/server/auth";
import { baseUrl } from "@/server/base-url";
import { logEvent } from "@/server/events";
import { sendMail } from "@/server/mail";
import { store } from "@/server/store";
import { notifyCurators } from "@/server/telegram";

export type RecommendState = { error?: string; done?: boolean };

export async function recommendMemberAction(_prev: RecommendState, formData: FormData): Promise<RecommendState> {
  const me = await currentMember();
  if (!me || me.status !== "active") return { error: "Рекомендовать могут только подтверждённые участники" };
  if (!(await recommendLimiter.hit(me.id))) return { error: "Слишком много рекомендаций подряд. Попробуйте позже" };

  const candidateName = String(formData.get("candidateName") ?? "").trim().slice(0, 120);
  const contact = String(formData.get("contact") ?? "").trim().slice(0, 160);
  const note = String(formData.get("note") ?? "").trim().slice(0, 500);
  if (candidateName.length < 2) return { error: "Укажите имя и фамилию знакомого" };
  if (contact.length < 3) return { error: "Укажите телефон, почту или Telegram для связи" };

  await logEvent("recommendation", `Рекомендация от ${me.pseudonym}: «${candidateName}»`, me.id);
  const base = baseUrl();
  after(async () => {
    const council = await store.listCouncilMembers();
    for (const c of council) {
      await sendMail(
        c.email,
        `Новая рекомендация в клуб от ${me.pseudonym}`,
        `Здравствуйте.\n\nУчастник ${me.pseudonym} (${me.fullName}) рекомендует пригласить в Certa нового кандидата.\n\nКандидат: ${candidateName}\nКонтакт: ${contact}\n${note ? `Комментарий: ${note}\n` : ""}\nВыдать приглашение с привязкой к рекомендателю: ${base}/council?tab=people\n\n${curatorSignatureText()}`,
      );
    }
    await notifyCurators(`Новая рекомендация в клуб от ${me.pseudonym}.\nПодробности отправлены на почту совета.\nКабинет совета: ${base}/council?tab=people`);
  });

  return { done: true };
}
