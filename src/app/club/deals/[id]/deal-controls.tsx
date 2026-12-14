"use client";

import { useActionState, useState } from "react";
import { openDisputeAction, type DealActionState } from "../actions";
import s from "../../../invite/invite.module.css";
import cc from "../../../council/council.module.css";

export function DealDisputeForm({ inquiryId }: { inquiryId: string }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState<DealActionState, FormData>(openDisputeAction, {});

  if (state.done) {
    return <p className={s.hint}>Обращение передано совету и куратору. Сделка поставлена на паузу.</p>;
  }

  if (!open) {
    return (
      <button type="button" className={cc.danger} onClick={() => setOpen(true)}>
        Приостановить сделку / сообщить о споре
      </button>
    );
  }

  return (
    <form action={action} className={cc.rejectForm} style={{ marginTop: 8 }}>
      <input type="hidden" name="inquiryId" value={inquiryId} />
      <label htmlFor={`dispute-${inquiryId}`} className={s.label}>
        Опишите вопрос или причину паузы
      </label>
      <textarea
        id={`dispute-${inquiryId}`}
        name="reason"
        rows={3}
        maxLength={1000}
        className={s.input}
        placeholder="Например: есть расхождение по состоянию, нужно уточнить условия расчёта"
        required
      />
      {state.error && <p className={s.fieldError}>{state.error}</p>}
      <div style={{ display: "flex", gap: 14 }}>
        <button type="submit" className={cc.danger} disabled={pending}>
          {pending ? "Отправляем" : "Поставить на паузу"}
        </button>
        <button type="button" className={cc.danger} style={{ color: "var(--ink-2)" }} onClick={() => setOpen(false)}>
          Отмена
        </button>
      </div>
    </form>
  );
}
