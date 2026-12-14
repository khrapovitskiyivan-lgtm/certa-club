import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { currentMember, freshMember, strongSession } from "@/server/auth";
import { store } from "@/server/store";
import { BackLink } from "@/app/back-link";
import { ConfirmForm } from "@/app/confirm-submit";
import { AppHeader } from "../../app-header";
import { logoutEverywhere } from "../../auth-actions";
import { Enroll } from "../../passkey/enroll";
import { deleteOwnPasskeyAction } from "../../passkey-actions";
import { ChangePasswordForm } from "./form";
import s from "../../invite/invite.module.css";
import c from "../club.module.css";

const fmtDate = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleDateString("ru-RU", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Moscow" }) : "";

export default function PasswordPage() {
  return (
    <main className={s.page}>
      <div className={c.wide}>
        <Suspense fallback={null}>
          <Content />
        </Suspense>
      </div>
    </main>
  );
}

async function Content() {
  await connection();
  const me = await currentMember();
  if (!me) redirect("/login");
  const [credentials, fresh, strong] = await Promise.all([
    store.listCredentials(me.id),
    freshMember(),
    strongSession(),
  ]);
  const isCouncil = me.role === "council";
  const canEnrollPasskey = Boolean(fresh) && (!isCouncil || strong);
  const canDeletePasskey = !isCouncil || strong;

  return (
    <>
      <AppHeader me={me} area="club" />
      <div className={c.formWrap}>
        <BackLink href={isCouncil ? "/council" : "/club"} label={isCouncil ? "Кабинет совета" : "Витрина"} />
        <h1 className={s.title}>Пароль и вход</h1>
        <p className={s.lead}>Настройки входа для аккаунта {me.email}.</p>

        <div className={c.cardStack}>
          <section className={c.surfaceCard}>
            <div className={c.cardHead}>
              <h2 className={c.itemTitle} style={{ fontSize: 22 }}>
                Пароль и почта
              </h2>
              <span className={me.passwordHash ? c.pillAccent : c.pillAmber}>
                {me.passwordHash ? "Пароль задан" : "Пароль не задан"}
              </span>
            </div>
            <ChangePasswordForm hasPassword={Boolean(me.passwordHash)} email={me.email} />
          </section>

          {isCouncil && (
            <section className={c.surfaceCard}>
              <div className={c.cardHead}>
                <h2 className={c.itemTitle} style={{ fontSize: 22 }}>
                  Код подтверждения совета (2FA)
                </h2>
                <span className={me.totpEnabledAt ? c.pillAccent : c.pillAmber}>
                  {me.totpEnabledAt ? `Подключён · кодов: ${(me.totpRecoveryHashes ?? []).length}` : "Не настроен"}
                </span>
              </div>
              {me.totpEnabledAt ? (
                <p className={c.cardMeta}>
                  Подключён {fmtDate(me.totpEnabledAt)}. Если телефон потерян, сбросить защиту может второй член совета в разделе «Участники».
                </p>
              ) : (
                <p className={c.cardMeta}>
                  <Link href="/council/unlock" style={{ textDecoration: "underline", color: "var(--accent)" }}>
                    Подключите 6-значный код
                  </Link>
                  , чтобы открывать кабинет совета с любого устройства без привязки к одному телефону или компьютеру.
                </p>
              )}
            </section>
          )}

          <section className={c.surfaceCard}>
            <div className={c.cardHead}>
              <h2 className={c.itemTitle} style={{ fontSize: 22 }}>
                Быстрый вход по Face ID и устройства
              </h2>
              <span className={c.pillMuted}>Устройств: {credentials.length}</span>
            </div>
            <p className={c.cardMeta}>
              Ключ на устройстве позволяет входить в один тап без ввода пароля и кода. Работает в Safari на iPhone, Chrome на Android и Windows Hello.
            </p>
            {credentials.length > 0 ? (
              <div>
                {credentials.map((cred) => (
                  <div key={cred.id} className={c.deviceRow}>
                    <div>
                      <div style={{ fontSize: 15, fontWeight: 500 }}>{cred.label ?? "Ключ устройства"}</div>
                      <div className={s.hint} style={{ margin: 0 }}>
                        Добавлен {fmtDate(cred.createdAt)}
                      </div>
                    </div>
                    {canDeletePasskey && (
                      <ConfirmForm
                        action={deleteOwnPasskeyAction}
                        fields={[{ name: "id", value: cred.id }]}
                        label="Удалить"
                        confirmText="Удалить ключ с этого устройства?"
                        className={c.actionBtnDanger}
                        inline
                      />
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <p className={s.hint}>Ключи устройств ещё не добавлены.</p>
            )}

            {canEnrollPasskey ? (
              <Enroll />
            ) : isCouncil && !strong ? (
              <p className={s.hint}>
                Чтобы добавить или удалить ключ на устройстве, сначала{" "}
                <Link href="/council/unlock" style={{ textDecoration: "underline", color: "var(--accent)" }}>
                  подтвердите вход в совет
                </Link>{" "}
                6-значным кодом.
              </p>
            ) : (
              <p className={s.hint}>
                Новый ключ можно добавить в течение 10 минут после входа:{" "}
                <Link href="/login" style={{ textDecoration: "underline", color: "var(--accent)" }}>
                  войдите заново
                </Link>{" "}
                и вернитесь на эту страницу.
              </p>
            )}
          </section>

          <section className={`${c.surfaceCard} ${c.surfaceCardDanger}`}>
            <div className={c.cardHead}>
              <h2 className={c.itemTitle} style={{ fontSize: 22 }}>
                Все устройства
              </h2>
              <span className={c.pillDanger}>Экстренный выход</span>
            </div>
            <p className={c.cardMeta}>
              {isCouncil
                ? "Если телефон или компьютер потерян, выйдите из клуба везде. Войти заново можно по почте, паролю и 6-значному коду (или резервному коду)."
                : "Если телефон или компьютер потерян, выйдите из клуба везде. Войти заново можно по почте и паролю."}
            </p>
            <form action={logoutEverywhere}>
              <button type="submit" className={c.actionBtnDanger}>
                Выйти на всех устройствах
              </button>
            </form>
          </section>
        </div>
      </div>
    </>
  );
}
