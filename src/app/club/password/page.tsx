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
      <AppHeader me={me} area={isCouncil ? "council" : "club"} />
      <div className={s.narrow} style={{ margin: 0 }}>
        <BackLink href={isCouncil ? "/council" : "/club"} label={isCouncil ? "Кабинет совета" : "Витрина"} />
        <h1 className={s.title}>Пароль и вход</h1>
        <p className={s.lead}>Новый пароль для входа по почте ({me.email}).</p>
        <ChangePasswordForm hasPassword={Boolean(me.passwordHash)} email={me.email} />

        {isCouncil && (
          <section style={{ marginTop: 48 }}>
            <h2 className={s.title} style={{ fontSize: 24 }}>
              Код подтверждения совета
            </h2>
            {me.totpEnabledAt ? (
              <p className={s.lead}>
                Подключён {fmtDate(me.totpEnabledAt)}. Осталось одноразовых резервных кодов:{" "}
                {(me.totpRecoveryHashes ?? []).length}. Если телефон потерян, сбросить защиту может второй член совета в
                разделе «Участники».
              </p>
            ) : (
              <p className={s.lead}>
                Ещё не настроен. <Link href="/council/unlock">Подключите 6-значный код</Link>, чтобы открывать кабинет
                совета с любого устройства без привязки к одному телефону или компьютеру.
              </p>
            )}
          </section>
        )}

        <section style={{ marginTop: 48 }}>
          <h2 className={s.title} style={{ fontSize: 24 }}>
            Быстрый вход по Face ID и устройства
          </h2>
          <p className={s.lead}>
            Ключ на устройстве позволяет входить в один тап без ввода пароля и кода. Работает в Safari на iPhone, Chrome на
            Android и Windows Hello.
          </p>
          {credentials.length > 0 ? (
            <ul style={{ listStyle: "none", padding: 0, margin: "12px 0 20px", borderTop: "1px solid var(--line)" }}>
              {credentials.map((cred) => (
                <li
                  key={cred.id}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: 12,
                    padding: "10px 0",
                    borderBottom: "1px solid var(--line)",
                  }}
                >
                  <div>
                    <div style={{ fontSize: 15 }}>{cred.label ?? "Ключ устройства"}</div>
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
                      className={s.backBtn}
                      inline
                    />
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className={s.hint}>Ключи устройств ещё не добавлены.</p>
          )}

          {canEnrollPasskey ? (
            <Enroll />
          ) : isCouncil && !strong ? (
            <p className={s.hint}>
              Чтобы добавить или удалить ключ на устройстве, сначала <Link href="/council/unlock">подтвердите вход в совет</Link>{" "}
              6-значным кодом.
            </p>
          ) : (
            <p className={s.hint}>
              Новый ключ можно добавить в течение 10 минут после входа: <Link href="/login">войдите заново</Link> и
              вернитесь на эту страницу.
            </p>
          )}
        </section>

        <h2 className={s.title} style={{ fontSize: 24, marginTop: 48 }}>
          Все устройства
        </h2>
        <p className={s.lead}>
          {isCouncil
            ? "Если телефон или компьютер потерян, выйдите из клуба везде. Войти заново можно по почте, паролю и 6-значному коду (или резервному коду)."
            : "Если телефон или компьютер потерян, выйдите из клуба везде. Войти заново можно по почте и паролю."}
        </p>
        <form action={logoutEverywhere}>
          <button type="submit" className={s.backBtn}>
            Выйти на всех устройствах
          </button>
        </form>
      </div>
    </>
  );
}
