"use client";

import { useActionState, useState } from "react";
import { issueInvite, type InviteState } from "./actions";
import s from "../invite/invite.module.css";
import c from "./council.module.css";

type ReferrerChoice = { id: string; pseudonym: string; fullName: string; role?: string };

export function InviteForm({ members = [] }: { members?: ReferrerChoice[] }) {
  const [state, action, pending] = useActionState<InviteState, FormData>(issueInvite, {});
  const [copied, setCopied] = useState(false);

  return (
    <div className={c.inviteBox}>
      <form action={action} style={{ display: "grid", gap: 16 }} noValidate>
        <div className={c.inline}>
          <div className={s.field}>
            <label htmlFor="name" className={s.label}>
              Кого приглашаем
            </label>
            <input id="name" name="name" className={s.input} placeholder="Имя и фамилия" />
          </div>
          <div className={s.field}>
            <label htmlFor="days" className={s.label}>
              Срок, дней
            </label>
            <input id="days" name="days" type="number" min={1} max={60} defaultValue={14} className={s.input} />
          </div>
        </div>
        {members.length > 0 && (
          <div className={s.field}>
            <label htmlFor="referrerId" className={s.label}>
              Кто рекомендовал (необязательно)
            </label>
            <select id="referrerId" name="referrerId" className={s.select} defaultValue="">
              <option value="">Без рекомендателя (приглашение от совета)</option>
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.pseudonym} ({m.fullName}){m.role === "expert" ? " · эксперт" : ""}
                </option>
              ))}
            </select>
          </div>
        )}
        <button type="submit" className={s.submit} disabled={pending}>
          {pending ? "Создаём" : "Создать приглашение"}
        </button>
      </form>
      {state.error && <p className={s.formError}>{state.error}</p>}
      {state.link && (
        <div className={c.issued}>
          <p className={s.label}>Приглашение создано: {state.name}. Ссылка показывается один раз, сохраните её.</p>
          <p className={c.warn}>
            Не открывайте ссылку сами: она одноразовая и сработает только для первого, кто по ней зарегистрируется.
            Отправьте её лично и попросите открыть в Safari или Chrome, а не внутри Telegram.
          </p>
          <p className={c.link}>{state.link}</p>
          <p className={s.hint}>Код для ввода на главной: {state.code}</p>
          <button
            type="button"
            className={s.backBtn}
            onClick={async () => {
              await navigator.clipboard.writeText(state.link!);
              setCopied(true);
            }}
          >
            {copied ? "Скопировано" : "Скопировать ссылку"}
          </button>
        </div>
      )}
    </div>
  );
}
