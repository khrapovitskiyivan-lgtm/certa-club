import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { currentMember } from "@/server/auth";
import { AppHeader } from "../../app-header";
import { BackLink } from "../../back-link";
import { CuratorContact } from "../../curator-contact";
import { RecommendForm } from "./form";
import s from "../../invite/invite.module.css";
import c from "../club.module.css";

export default function RecommendPage() {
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
  if (me.status !== "active") redirect("/club/verify?next=/club/recommend");

  return (
    <>
      <AppHeader me={me} area="club" />
      <div className={c.formWrap}>
        <BackLink href="/club" label="Витрина" />
        <h1 className={s.title}>Рекомендовать знакомого</h1>
        <p className={s.lead}>
          Certa растёт по личным рекомендациям. Передайте имя и контакт человека, которому можно доверять: экспертный совет
          проверит заявку и выпустит именное приглашение.
        </p>
        <div className={c.stepsGrid3}>
          <div className={c.stepCard}>
            <strong>1. Контакт</strong>
            <span className={c.cardMeta}>Передаёте имя и удобный способ связи</span>
          </div>
          <div className={c.stepCard}>
            <strong>2. Решение</strong>
            <span className={c.cardMeta}>Экспертный совет рассматривает рекомендацию</span>
          </div>
          <div className={c.stepCard}>
            <strong>3. Приглашение</strong>
            <span className={c.cardMeta}>Куратор передаёт личный код с привязкой к вам</span>
          </div>
        </div>
        <RecommendForm />
        <p className={s.hint} style={{ marginTop: 22 }}>
          <CuratorContact />
        </p>
      </div>
    </>
  );
}
