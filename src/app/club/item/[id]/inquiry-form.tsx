"use client";

import { useActionState } from "react";
import Link from "next/link";
import { inquire, type InquiryState } from "../../actions";
import { CuratorContact } from "@/app/curator-contact";
import s from "../../../invite/invite.module.css";

export function InquiryForm({ id, kind, onRequest }: { id: string; kind: "offer" | "request"; onRequest?: boolean }) {
  const [state, action, pending] = useActionState<InquiryState, FormData>(inquire, {});
  if (state.done) {
    return (
      <div style={{ display: "grid", gap: 10 }}>
        <p className={s.lead}>Отклик передан куратору клуба. Он свяжется с вами и с автором и организует следующий шаг.</p>
        <p style={{ fontSize: 13 }}>
          <Link href="/club/deals" style={{ textDecoration: "underline", color: "var(--accent)" }}>
            Перейти в «Мои сделки» →
          </Link>
        </p>
        <p className={s.hint}>
          <CuratorContact />
        </p>
      </div>
    );
  }
  const cta = kind === "request" ? "Есть у меня" : onRequest ? "Запросить цену" : "Запросить покупку";
  return (
    <form action={action} className={s.form} noValidate>
      <input type="hidden" name="id" value={id} />
      <div className={s.field}>
        <label htmlFor="message" className={s.label}>
          {kind === "offer" ? "Комментарий для куратора (необязательно)" : "Что у вас есть (необязательно)"}
        </label>
        <textarea id="message" name="message" rows={3} maxLength={1000} className={s.input} />
      </div>
      {state.error && <p className={s.formError}>{state.error}</p>}
      <button type="submit" className={s.submit} disabled={pending}>
        {pending ? "Отправляем" : cta}
      </button>
    </form>
  );
}
