import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { currentMember } from "@/server/auth";
import { ChangePasswordForm } from "./form";
import { logoutEverywhere } from "../../auth-actions";
import { AppHeader } from "../../app-header";
import s from "../../invite/invite.module.css";
import c from "../club.module.css";
import { BackLink } from "@/app/back-link";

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
  return (
    <>
      <AppHeader me={me} area={me.role === "council" ? "council" : "club"} />
      <div className={s.narrow} style={{ margin: 0 }}>
        <BackLink href={me.role === "council" ? "/council" : "/club"} label={me.role === "council" ? "Кабинет совета" : "Витрина"} />
        <h1 className={s.title}>Пароль</h1>
        <p className={s.lead}>Новый пароль для входа по почте ({me.email}).</p>
        <ChangePasswordForm hasPassword={Boolean(me.passwordHash)} email={me.email} />
        <h2 className={s.title} style={{ fontSize: 24, marginTop: 48 }}>
          Все устройства
        </h2>
        <p className={s.lead}>Если телефон или компьютер потерян, выйдите из клуба везде. Войти заново можно по почте и паролю.</p>
        <form action={logoutEverywhere}>
          <button type="submit" className={s.backBtn}>
            Выйти на всех устройствах
          </button>
        </form>
      </div>
    </>
  );
}
