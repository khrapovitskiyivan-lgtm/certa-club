"use client";

import { useActionState, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { browserSupportsWebAuthn, startAuthentication } from "@simplewebauthn/browser";
import { confirmTotpSetupAction, initTotpSetupAction, verifyTotpUnlockAction, type ConfirmTotpState, type InitTotpState, type VerifyTotpState } from "./actions";
import { passkeyAuthenticationOptions, passkeyAuthenticationVerify } from "../../passkey-actions";
import s from "../../invite/invite.module.css";

const subscribeNoop = () => () => {};

function canUsePasskeyClient(): boolean {
  if (typeof navigator === "undefined") return false;
  if (!browserSupportsWebAuthn()) return false;
  // Во встроенном браузере мессенджеров WebAuthn/Passkey часто заблокирован.
  return !/Telegram|WhatsApp|Instagram|FBAN|FBAV|VK/i.test(navigator.userAgent);
}

export function TotpSetupClient({ initialSetup }: { initialSetup?: InitTotpState }) {
  const [setup, setSetup] = useState<InitTotpState | undefined>(initialSetup);
  const [loadingInit, setLoadingInit] = useState(false);
  const [copiedSecret, setCopiedSecret] = useState(false);
  const [copiedCodes, setCopiedCodes] = useState(false);
  const [state, action, pending] = useActionState<ConfirmTotpState, FormData>(confirmTotpSetupAction, {});

  async function startSetup() {
    setLoadingInit(true);
    try {
      const res = await initTotpSetupAction();
      setSetup(res);
    } finally {
      setLoadingInit(false);
    }
  }

  async function copyText(value: string, which: "secret" | "codes") {
    try {
      await navigator.clipboard.writeText(value);
      if (which === "secret") {
        setCopiedSecret(true);
        setTimeout(() => setCopiedSecret(false), 2000);
      } else {
        setCopiedCodes(true);
        setTimeout(() => setCopiedCodes(false), 2000);
      }
    } catch {
      // Буфер обмена недоступен, пользователь может выделить текст вручную.
    }
  }

  if (state.ok && state.recoveryCodes) {
    const joined = state.recoveryCodes.join("\n");
    return (
      <div className={s.form} style={{ marginTop: 24 }}>
        <h2 className={s.title} style={{ fontSize: 24, marginBottom: 8 }}>
          Сохраните резервные коды
        </h2>
        <p className={s.lead}>
          Защита включена. Запишите эти 5 одноразовых кодов в заметках или менеджере паролей: они выручат, если вы
          смените телефон.
        </p>
        <div
          style={{
            padding: "16px 18px",
            border: "1px solid var(--line)",
            background: "rgba(31, 29, 26, 0.03)",
            fontFamily: "monospace",
            fontSize: 15,
            letterSpacing: "0.08em",
            lineHeight: 1.8,
          }}
        >
          {state.recoveryCodes.map((code) => (
            <div key={code}>{code}</div>
          ))}
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 12, marginTop: 14 }}>
          <button type="button" className={s.backBtn} onClick={() => copyText(joined, "codes")}>
            {copiedCodes ? "Коды скопированы" : "Скопировать коды"}
          </button>
          <Link href="/council" className={s.submit} style={{ display: "inline-block", textAlign: "center" }}>
            Перейти в кабинет совета
          </Link>
        </div>
      </div>
    );
  }

  if (!setup?.uri) {
    return (
      <div className={s.form} style={{ marginTop: 24 }}>
        {setup?.error && (
          <p className={s.formError} role="alert">
            {setup.error}
          </p>
        )}
        <button type="button" className={s.submit} onClick={startSetup} disabled={loadingInit}>
          {loadingInit ? "Готовим ключ" : "Подключить приложение кодов"}
        </button>
      </div>
    );
  }

  return (
    <div className={s.form} style={{ marginTop: 24 }}>
      {setup.error && (
        <p className={s.formError} role="alert">
          {setup.error}
        </p>
      )}
      <p className={s.lead} style={{ marginBottom: 14 }}>
        Шаг 1. Откройте встроенные «Пароли» на iPhone, Яндекс Ключ или Google Authenticator и добавьте ключ одним нажатием
        или по QR-коду.
      </p>

      <div style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "center", marginBottom: 16 }}>
        <a href={setup.uri} className={s.submit} style={{ display: "inline-block", textAlign: "center" }}>
          Открыть в приложении кодов
        </a>
        {setup.secretFormatted && (
          <button type="button" className={s.backBtn} onClick={() => copyText(setup.secretFormatted!.replace(/\s+/g, ""), "secret")}>
            {copiedSecret ? "Ключ скопирован" : "Скопировать ключ вручную"}
          </button>
        )}
      </div>

      {setup.secretFormatted && (
        <p className={s.hint} style={{ fontFamily: "monospace", letterSpacing: "0.06em", wordBreak: "break-word" }}>
          Ключ: {setup.secretFormatted}
        </p>
      )}

      {setup.qrSvg && (
        <details style={{ marginTop: 12, marginBottom: 20 }}>
          <summary style={{ cursor: "pointer", fontSize: 13, color: "var(--ink-2)" }}>
            Показать QR-код для сканирования с другого устройства
          </summary>
          <div
            style={{ marginTop: 12, display: "inline-block", padding: 10, border: "1px solid var(--line)", background: "var(--bg)" }}
            dangerouslySetInnerHTML={{ __html: setup.qrSvg }}
          />
        </details>
      )}

      <form action={action} className={s.form} noValidate style={{ marginTop: 18 }}>
        <div className={s.field}>
          <label htmlFor="totp-setup-code" className={s.label}>
            Шаг 2. Введите 6 цифр из приложения
          </label>
          <input
            id="totp-setup-code"
            name="code"
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={7}
            placeholder="000 000"
            className={s.input}
            style={{ maxWidth: 220, letterSpacing: "0.18em", fontSize: 18 }}
          />
        </div>
        {state.error && (
          <p className={s.formError} role="alert">
            {state.error}
          </p>
        )}
        <button type="submit" className={s.submit} disabled={pending}>
          {pending ? "Проверяем" : "Подтвердить и войти"}
        </button>
      </form>
    </div>
  );
}

export function TotpVerifyClient({ hasPasskey }: { hasPasskey: boolean }) {
  const router = useRouter();
  const [mode, setMode] = useState<"totp" | "recovery">("totp");
  const [state, action, pending] = useActionState<VerifyTotpState, FormData>(verifyTotpUnlockAction, {});
  const [busyPasskey, setBusyPasskey] = useState(false);
  const [passkeyErr, setPasskeyErr] = useState<string | null>(null);
  const showPasskey = useSyncExternalStore(subscribeNoop, () => hasPasskey && canUsePasskeyClient(), () => false);

  async function unlockByPasskey() {
    setBusyPasskey(true);
    setPasskeyErr(null);
    try {
      const options = await passkeyAuthenticationOptions(true);
      const response = await startAuthentication({ optionsJSON: options });
      const r = await passkeyAuthenticationVerify(response);
      if (r.ok) router.push(r.next);
      else setPasskeyErr(r.error);
    } catch {
      setPasskeyErr("На этом устройстве нет сохранённого ключа входа. Введите 6-значный код выше.");
    } finally {
      setBusyPasskey(false);
    }
  }

  return (
    <div className={s.form} style={{ marginTop: 22 }}>
      <form action={action} className={s.form} noValidate>
        <input type="hidden" name="mode" value={mode} />
        <div className={s.field}>
          <label htmlFor="council-totp-code" className={s.label}>
            {mode === "totp" ? "6-значный код из приложения" : "Одноразовый резервный код"}
          </label>
          <input
            id="council-totp-code"
            name="code"
            type="text"
            inputMode={mode === "totp" ? "numeric" : "text"}
            autoComplete={mode === "totp" ? "one-time-code" : "off"}
            autoFocus
            maxLength={mode === "totp" ? 7 : 12}
            placeholder={mode === "totp" ? "000 000" : "XXXX-XXXX"}
            className={s.input}
            style={{ maxWidth: 240, letterSpacing: "0.14em", fontSize: 18, textTransform: mode === "recovery" ? "uppercase" : undefined }}
          />
        </div>
        {state.error && (
          <p className={s.formError} role="alert">
            {state.error}
          </p>
        )}
        <button type="submit" className={s.submit} disabled={pending}>
          {pending ? "Проверяем" : "Войти в кабинет совета"}
        </button>
      </form>

      <div style={{ marginTop: 14 }}>
        <button
          type="button"
          className={s.backBtn}
          onClick={() => setMode(mode === "totp" ? "recovery" : "totp")}
        >
          {mode === "totp" ? "Использовать резервный код" : "Вернуться к 6-значному коду"}
        </button>
      </div>

      {showPasskey && (
        <div style={{ marginTop: 28, paddingTop: 20, borderTop: "1px solid var(--line)" }}>
          <p className={s.hint} style={{ marginBottom: 10 }}>
            Если на этом устройстве уже сохранён ключ клуба:
          </p>
          <button type="button" className={s.backBtn} onClick={unlockByPasskey} disabled={busyPasskey}>
            {busyPasskey ? "Ждём подтверждения" : "Подтвердить по Face ID / ключу этого устройства"}
          </button>
          {passkeyErr && (
            <p className={s.formError} role="alert" style={{ marginTop: 10 }}>
              {passkeyErr}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
