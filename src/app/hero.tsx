"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useRouter } from "next/navigation";
import { browserSupportsWebAuthnAutofill, startAuthentication } from "@simplewebauthn/browser";
import { passkeyAuthenticationOptions, passkeyAuthenticationVerify } from "./passkey-actions";
import { enterCode, type CodeState } from "./actions";
import { CuratorContact } from "./curator-contact";
import s from "./hero.module.css";

const EASE = [0.22, 1, 0.36, 1] as const;
const LETTERS = "CERTA".split("");
const SEEN_KEY = "certa.intro.seen";

// Длительность интро в секундах. Само интро на CSS (hero.module.css): оно идёт и без скриптов.
const INTRO = 2.4;

type EntryMode = null | "login" | "invite";

export function Hero() {
  const reduced = useReducedMotion();
  const [skip, setSkip] = useState(false);
  const [done, setDone] = useState(false);
  const [mode, setMode] = useState<EntryMode>(null);
  const doneRef = useRef(false);
  const instant = Boolean(reduced) || skip;

  useEffect(() => {
    try {
      if (sessionStorage.getItem(SEEN_KEY)) {
        doneRef.current = true;
        const t = setTimeout(() => {
          setSkip(true);
          setDone(true);
        }, 0);
        return () => clearTimeout(t);
      }
      sessionStorage.setItem(SEEN_KEY, "1");
    } catch {}
    const total = INTRO * 1000;
    const id = setTimeout(() => {
      doneRef.current = true;
      setDone(true);
    }, instant ? 0 : total);
    const stop = () => {
      if (doneRef.current) return;
      doneRef.current = true;
      setSkip(true);
      setDone(true);
    };
    window.addEventListener("pointerdown", stop, { once: true });
    window.addEventListener("keydown", stop, { once: true });
    window.addEventListener("wheel", stop, { once: true });
    return () => {
      clearTimeout(id);
      window.removeEventListener("pointerdown", stop);
      window.removeEventListener("keydown", stop);
      window.removeEventListener("wheel", stop);
    };
  }, [instant]);

  return (
    <main className={s.root} data-done={done || instant ? "" : undefined} data-skip={instant ? "" : undefined}>
      <div className={s.center}>
        <h1 className={s.name} aria-label="Certa">
          {LETTERS.map((ch, i) => (
            <span key={i} aria-hidden className={s.letter} style={{ "--i": i } as React.CSSProperties}>
              {ch}
            </span>
          ))}
        </h1>
        <p className={s.tagline}>Редкие вещи. Проверенные люди.</p>

        <div className={s.line} />
      </div>

      <div className={s.invite}>
        <AnimatePresence mode="wait" initial={false}>
          {mode ? (
            <EntryCard key="card" mode={mode} onSwitch={setMode} onClose={() => setMode(null)} />
          ) : (
            <motion.div
              key="btn"
              className={s.inviteRow}
              exit={{ opacity: 0, transition: { duration: 0.15 } }}
            >
              <button type="button" className={s.inviteBtn} onClick={() => setMode("login")}>
                Войти
              </button>
              <span className={s.inviteSep} aria-hidden>
                ·
              </span>
              <button type="button" className={s.inviteBtn} onClick={() => setMode("invite")}>
                У меня приглашение
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </main>
  );
}

function EntryCard({
  mode,
  onSwitch,
  onClose,
}: {
  mode: "login" | "invite";
  onSwitch: (m: "login" | "invite") => void;
  onClose: () => void;
}) {
  const [state, action, pending] = useActionState<CodeState, FormData>(enterCode, {});
  const [forgotState, forgotAction, forgotPending] = useActionState<CodeState, FormData>(enterCode, {});
  const [forgot, setForgot] = useState(false);
  const [email, setEmail] = useState("");
  const [busyPasskey, setBusyPasskey] = useState(false);
  const [passkeyErr, setPasskeyErr] = useState<string | null>(null);
  const ref = useRef<HTMLInputElement>(null);
  const router = useRouter();

  useEffect(() => {
    ref.current?.focus();
  }, [mode]);

  useEffect(() => {
    if (mode !== "login") return;
    let active = true;
    (async () => {
      if (!(await browserSupportsWebAuthnAutofill())) return;
      try {
        const options = await passkeyAuthenticationOptions();
        const response = await startAuthentication({ optionsJSON: options, useBrowserAutofill: true });
        const r = await passkeyAuthenticationVerify(response);
        if (active && r.ok) router.push(r.next);
      } catch {
        // Пользователь не выбрал ключ: остаётся обычный ввод почты и пароля.
      }
    })();
    return () => {
      active = false;
    };
  }, [mode, router]);

  async function onPasskey() {
    setBusyPasskey(true);
    setPasskeyErr(null);
    try {
      const options = await passkeyAuthenticationOptions();
      const response = await startAuthentication({ optionsJSON: options });
      const r = await passkeyAuthenticationVerify(response);
      if (r.ok) router.push(r.next);
      else setPasskeyErr(r.error);
    } catch {
      setPasskeyErr("На этом устройстве нет сохранённого ключа входа. Войдите по почте и паролю выше.");
    } finally {
      setBusyPasskey(false);
    }
  }

  const activeState = mode === "login" && forgot ? forgotState : state;
  const errText = activeState.error ?? (mode === "login" && !forgot ? passkeyErr : null);

  return (
    <motion.div
      className={s.card}
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0, transition: { duration: 0.35, ease: EASE } }}
      exit={{ opacity: 0, transition: { duration: 0.2 } }}
      onKeyDown={(e) => e.key === "Escape" && onClose()}
    >
      <div className={s.modeTabs} role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={mode === "login"}
          className={mode === "login" ? s.modeTabActive : s.modeTab}
          onClick={() => {
            setPasskeyErr(null);
            setForgot(false);
            onSwitch("login");
          }}
        >
          Войти
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === "invite"}
          className={mode === "invite" ? s.modeTabActive : s.modeTab}
          onClick={() => {
            setPasskeyErr(null);
            setForgot(false);
            onSwitch("invite");
          }}
        >
          У меня приглашение
        </button>
      </div>

      {mode === "login" ? (
        forgot ? (
          <form action={forgotAction} noValidate className={s.cardForm}>
            <input type="hidden" name="source" value="login" />
            <input type="hidden" name="intent" value="link" />
            <p className={s.helpNote} style={{ margin: 0, textAlign: "left" }}>
              Пришлём одноразовую ссылку для входа на почту (15 минут). После перехода можно задать новый пароль.
            </p>
            <div className={s.field}>
              <label className={s.label} htmlFor="hero-forgot-email">
                Почта
              </label>
              <input
                ref={ref}
                id="hero-forgot-email"
                name="code"
                type="email"
                className={s.cardInput}
                placeholder="name@example.com"
                autoComplete="username"
                spellCheck={false}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            <button type="submit" className={s.primaryBtn} disabled={forgotPending}>
              {forgotPending ? "Отправляем..." : "Отправить ссылку на почту"}
            </button>
            <button type="button" className={s.forgot} onClick={() => setForgot(false)} disabled={forgotPending}>
              Вернуться ко входу по паролю
            </button>
          </form>
        ) : (
          <form action={action} noValidate className={s.cardForm}>
            <input type="hidden" name="source" value="login" />
            <div className={s.field}>
              <label className={s.label} htmlFor="hero-email">
                Почта
              </label>
              <input
                ref={ref}
                id="hero-email"
                name="code"
                type="email"
                className={s.cardInput}
                placeholder="name@example.com"
                autoComplete="username webauthn"
                spellCheck={false}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            <div className={s.field}>
              <label className={s.label} htmlFor="hero-password">
                Пароль
              </label>
              <input
                id="hero-password"
                name="password"
                type="password"
                className={s.cardInput}
                placeholder="Введите пароль"
                autoComplete="current-password"
              />
            </div>
            <button type="submit" className={s.primaryBtn} disabled={pending}>
              {pending ? "Проверяем" : "Войти в клуб"}
            </button>
            <button type="button" className={s.secondaryBtn} onClick={onPasskey} disabled={busyPasskey}>
              {busyPasskey ? "Ждём подтверждения" : "Войти по Face ID или отпечатку"}
            </button>
            <button type="button" className={s.forgot} onClick={() => setForgot(true)} disabled={pending}>
              Забыли пароль?
            </button>
          </form>
        )
      ) : (
        <form action={action} noValidate className={s.cardForm}>
          <input type="hidden" name="source" value="invite" />
          <div className={s.field}>
            <label className={s.label} htmlFor="hero-invite">
              Код приглашения
            </label>
            <input
              ref={ref}
              id="hero-invite"
              name="code"
              type="text"
              className={s.cardInput}
              placeholder="Например: CERTA-XXXX"
              autoComplete="off"
              spellCheck={false}
            />
          </div>
          <button type="submit" className={s.primaryBtn} disabled={pending}>
            {pending ? "Проверяем" : "Открыть приглашение"}
          </button>
        </form>
      )}

      {(errText || activeState.notice) && (
        <p className={errText ? s.error : s.notice} role="status" aria-live="polite">
          {errText ?? activeState.notice}
        </p>
      )}
      {(errText || activeState.notice) && (
        <p className={s.helpNote}>
          <CuratorContact prefix="Помощь со входом: " />
        </p>
      )}
      <button type="button" className={s.closeBtn} onClick={onClose}>
        Закрыть
      </button>
    </motion.div>
  );
}
