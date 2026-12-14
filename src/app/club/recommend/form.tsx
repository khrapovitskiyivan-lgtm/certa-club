"use client";

import { useActionState } from "react";
import Link from "next/link";
import { recommendMemberAction, type RecommendState } from "./actions";
import s from "../../invite/invite.module.css";
import c from "../club.module.css";

export function RecommendForm() {
  const [state, action, pending] = useActionState<RecommendState, FormData>(recommendMemberAction, {});
  if (state.done) {
    return (
      <section className={c.surfaceCard}>
        <div>
          <span className={c.pillAccent}>Рекомендация передана</span>
        </div>
        <p className={c.itemText}>
          Экспертный совет рассмотрит заявку и при одобрении оформит личное приглашение с привязкой к вам.
        </p>
        <div>
          <Link href="/club" className={c.actionBtn}>
            Вернуться на витрину →
          </Link>
        </div>
      </section>
    );
  }
  return (
    <section className={c.surfaceCard}>
      <span className={c.cardCat}>Анкета рекомендации</span>
      <form action={action} className={s.form} noValidate>
        <div className={c.formGrid2}>
          <div className={s.field}>
            <label htmlFor="candidateName" className={s.label}>
              Имя и фамилия знакомого
            </label>
            <input id="candidateName" name="candidateName" className={s.input} required />
          </div>
          <div className={s.field}>
            <label htmlFor="contact" className={s.label}>
              Контакт (телефон, почта или Telegram)
            </label>
            <input id="contact" name="contact" className={s.input} required />
          </div>
        </div>
        <div className={s.field}>
          <label htmlFor="note" className={s.label}>
            Коротко о человеке или интересах (необязательно)
          </label>
          <textarea id="note" name="note" rows={3} maxLength={500} className={s.input} />
        </div>
        {state.error && <p className={s.formError}>{state.error}</p>}
        <div>
          <button type="submit" className={s.submit} disabled={pending}>
            {pending ? "Отправляем..." : "Отправить рекомендацию"}
          </button>
        </div>
      </form>
    </section>
  );
}
