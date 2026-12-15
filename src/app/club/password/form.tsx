"use client";

import { useActionState } from "react";
import { setPasswordAction, type SetPasswordState } from "../../auth-actions";
import s from "../../invite/invite.module.css";

export function ChangePasswordForm({
  hasPassword,
  requireCurrent = hasPassword,
  email,
}: {
  hasPassword: boolean;
  requireCurrent?: boolean;
  email: string;
}) {
  const [state, action, pending] = useActionState<SetPasswordState, FormData>(setPasswordAction, {});
  if (state.done) {
    return (
      <p className={s.lead} style={{ marginBottom: 0 }}>
        {hasPassword ? "Пароль обновлён." : "Пароль сохранён."} На других устройствах нужно войти заново.
      </p>
    );
  }
  return (
    <form action={action} className={s.form} noValidate>
      {/* Логин для менеджера паролей: без него новый пароль не привязать к учётной записи */}
      <input type="email" name="username" autoComplete="username" value={email} readOnly hidden />
      <div className={s.group}>
        {requireCurrent && (
          <div className={s.field}>
            <label htmlFor="currentPassword" className={s.label}>
              Текущий пароль
            </label>
            <input id="currentPassword" name="currentPassword" type="password" autoComplete="current-password" className={s.input} />
          </div>
        )}
        <div className={s.field}>
          <label htmlFor="password" className={s.label}>
            Новый пароль
          </label>
          <input id="password" name="password" type="password" autoComplete="new-password" className={s.input} />
          <p className={s.hint}>Не короче 8 символов</p>
        </div>
        <div className={s.field}>
          <label htmlFor="passwordConfirm" className={s.label}>
            Ещё раз
          </label>
          <input id="passwordConfirm" name="passwordConfirm" type="password" autoComplete="new-password" className={s.input} />
        </div>
      </div>
      {state.error && <p className={s.formError}>{state.error}</p>}
      <button type="submit" className={s.submit} disabled={pending}>
        {pending ? "Сохраняем" : "Сохранить пароль"}
      </button>
    </form>
  );
}
