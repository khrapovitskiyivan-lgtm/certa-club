"use client";

import { useActionState, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { startAuthentication } from "@simplewebauthn/browser";
import { enterCode, type CodeState } from "../actions";
import { redeemLoginLink, type AuthState } from "../auth-actions";
import { passkeyAuthenticationOptions, passkeyAuthenticationVerify } from "../passkey-actions";
import { CuratorContact } from "../curator-contact";
import s from "../invite/invite.module.css";

export function LinkForm() {
  const { token } = useParams<{ token: string }>();
  const [state, action, pending] = useActionState<AuthState, FormData>(() => redeemLoginLink(token), {});
  return (
    <form action={action} className={s.form}>
      {state.error && (
        <p className={s.formError} role="alert">
          {state.error}
        </p>
      )}
      <button type="submit" className={s.submit} disabled={pending}>
        {pending ? "Проверяем" : "Продолжить вход"}
      </button>
    </form>
  );
}

// Явный вход по Face ID (страница /login, например из закладки).
export function PasskeyLogin() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function login() {
    setBusy(true);
    setError(null);
    try {
      const response = await startAuthentication({ optionsJSON: await passkeyAuthenticationOptions() });
      const r = await passkeyAuthenticationVerify(response);
      if (r.ok) router.push(r.next);
      else setError(r.error);
    } catch {
      setError("Не удалось подтвердить вход. Войдите по почте и паролю в форме выше.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className={s.form}>
      <button type="button" className={s.submit} onClick={login} disabled={busy}>
        {busy ? "Ждём подтверждения" : "Войти по Face ID или отпечатку"}
      </button>
      {error && (
        <p className={s.formError} role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

// Вход по почте и паролю и отдельный сценарий восстановления через одноразовую ссылку.
export function PasswordLogin() {
  const [loginState, loginAction, loginPending] = useActionState<CodeState, FormData>(enterCode, {});
  const [forgotState, forgotAction, forgotPending] = useActionState<CodeState, FormData>(enterCode, {});
  const [mode, setMode] = useState<"password" | "forgot">("password");
  const [email, setEmail] = useState("");

  if (mode === "forgot") {
    return (
      <form action={forgotAction} className={s.form} noValidate>
        <input type="hidden" name="source" value="login" />
        <input type="hidden" name="intent" value="link" />
        <p className={s.hint} style={{ margin: 0 }}>
          Пришлём одноразовую ссылку для входа на вашу почту (действует 15 минут). После перехода можно сразу задать новый пароль.
        </p>
        <div className={s.group}>
          <div className={s.field}>
            <label htmlFor="forgot-code" className={s.label}>
              Почта, указанная при регистрации
            </label>
            <input
              id="forgot-code"
              name="code"
              type="email"
              autoComplete="username"
              className={s.input}
              placeholder="name@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
        </div>
        {forgotState.error && (
          <p className={s.formError} role="alert">
            {forgotState.error}
          </p>
        )}
        {forgotState.notice && (
          <div
            role="status"
            style={{
              background: "#E9F0ED",
              border: "1px solid rgba(31, 74, 59, 0.28)",
              borderRadius: 6,
              padding: "14px 16px",
              display: "grid",
              gap: 6,
              fontSize: 13,
            }}
          >
            <strong style={{ color: "var(--accent)" }}>Проверьте почту</strong>
            <span>{forgotState.notice}. Проверьте папки «Входящие» и «Спам».</span>
            <span style={{ color: "var(--ink-2)" }}>
              <CuratorContact prefix="Не пришло письмо? " />
            </span>
          </div>
        )}
        <button type="submit" className={s.submit} disabled={forgotPending}>
          {forgotPending ? "Отправляем..." : "Отправить ссылку на почту"}
        </button>
        <button type="button" className={s.backBtn} onClick={() => setMode("password")} disabled={forgotPending}>
          Вернуться ко входу по паролю
        </button>
      </form>
    );
  }

  return (
    <form action={loginAction} className={s.form} noValidate>
      <input type="hidden" name="source" value="login" />
      <div className={s.group}>
        <div className={s.field}>
          <label htmlFor="code" className={s.label}>
            Почта
          </label>
          <input
            id="code"
            name="code"
            type="email"
            autoComplete="username"
            className={s.input}
            placeholder="name@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>
        <div className={s.field}>
          <label htmlFor="password" className={s.label}>
            Пароль
          </label>
          <input id="password" name="password" type="password" autoComplete="current-password" className={s.input} />
        </div>
      </div>
      {loginState.error && (
        <p className={s.formError} role="alert">
          {loginState.error}
        </p>
      )}
      <button type="submit" className={s.submit} disabled={loginPending}>
        {loginPending ? "Проверяем..." : "Войти"}
      </button>
      <button type="button" className={s.backBtn} onClick={() => setMode("forgot")} disabled={loginPending}>
        Забыли пароль?
      </button>
    </form>
  );
}
