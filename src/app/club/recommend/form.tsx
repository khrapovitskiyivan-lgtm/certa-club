"use client";

import { useActionState } from "react";
import { recommendMemberAction, type RecommendState } from "./actions";
import s from "../../invite/invite.module.css";

export function RecommendForm() {
  const [state, action, pending] = useActionState<RecommendState, FormData>(recommendMemberAction, {});
  if (state.done) {
    return (
      <p className={s.lead}>
        Рекомендация передана экспертному совету. После одобрения куратор оформит личное приглашение с привязкой к вам.
      </p>
    );
  }
  return (
    <form action={action} className={s.form} noValidate>
      <div className={s.group}>
        <div className={s.field}>
          <label htmlFor="candidateName" className={s.label}>
            Имя и фамилия знакомого
          </label>
          <input id="candidateName" name="candidateName" className={s.input} required />
        </div>
        <div className={s.field}>
          <label htmlFor="contact" className={s.label}>
            Контакт для приглашения (телефон, почта или Telegram)
          </label>
          <input id="contact" name="contact" className={s.input} required />
        </div>
        <div className={s.field}>
          <label htmlFor="note" className={s.label}>
            Коротко о человеке или интересах (необязательно)
          </label>
          <textarea id="note" name="note" rows={3} maxLength={500} className={s.input} />
        </div>
      </div>
      {state.error && <p className={s.formError}>{state.error}</p>}
      <button type="submit" className={s.submit} disabled={pending}>
        {pending ? "Отправляем" : "Отправить рекомендацию"}
      </button>
    </form>
  );
}
