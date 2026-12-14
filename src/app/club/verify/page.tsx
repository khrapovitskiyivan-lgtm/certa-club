import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { safeNext } from "@/core/next-path";
import { AGENT_TYPES } from "@/core/verification";
import { currentMember } from "@/server/auth";
import { store } from "@/server/store";
import { ClubHeader } from "../club-header";
import { VerifyForm } from "../../verify/verify-form";
import { CuratorContact } from "../../curator-contact";
import s from "../../invite/invite.module.css";
import c from "../club.module.css";
import { BackLink } from "@/app/back-link";

// Кабинет верификации внутри клуба: сюда ведут «Предложить», «Ищу» и отклик на лот, пока участник не подтверждён.
export default function ClubVerifyPage({ searchParams }: PageProps<"/club/verify">) {
  return (
    <main className={s.page}>
      <div className={c.wide}>
        <Suspense fallback={null}>
          <Content searchParams={searchParams} />
        </Suspense>
      </div>
    </main>
  );
}

const fmt = (iso: string) => new Date(iso).toLocaleDateString("ru-RU", { day: "numeric", month: "long", year: "numeric" });

async function Content({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  const me = await currentMember();
  if (!me) redirect("/login");
  const next = safeNext((await searchParams).next);

  // Что человек хотел сделать: отклик на лот или размещение.
  let goal = "размещать лоты и откликаться на них";
  const itemId = next.match(/^\/club\/item\/([\w-]+)$/)?.[1];
  if (itemId) {
    const l = await store.getListing(itemId);
    if (l) goal = `откликнуться на «${l.title}»`;
  } else if (next.startsWith("/club/new")) {
    goal = next.includes("kind=request") ? "разместить запрос «Ищу»" : "предложить лот";
  }

  const v = me.verification;
  return (
    <>
      <ClubHeader me={me} />
      <div className={c.formWrap}>
        <BackLink href={next} label="Назад" />
        {me.status === "active" && (
          <section className={c.surfaceCard}>
            <div className={c.cardHead}>
              <span className={c.cardCat}>Кабинет верификации</span>
              <span className={c.pillAccent}>Подтверждено</span>
            </div>
            <h1 className={s.title}>Участие подтверждено</h1>
            <p className={s.lead} style={{ marginBottom: 4 }}>
              Вы можете размещать лоты, видеть цены и города и откликаться через куратора.
            </p>
            <div>
              <Link href={next} className={c.actionBtnPrimary}>
                Продолжить →
              </Link>
            </div>
          </section>
        )}
        {me.status === "kyc_submitted" && (
          <section className={`${c.surfaceCard} ${c.surfaceCardAction}`}>
            <div className={c.cardHead}>
              <span className={c.cardCat}>Кабинет верификации</span>
              <span className={c.pillAmber}>На рассмотрении · 1–2 дня</span>
            </div>
            <h1 className={s.title}>Верификация на рассмотрении</h1>
            <p className={s.lead} style={{ marginBottom: 4 }}>
              Экспертный совет рассматривает заявку (обычно 1–2 рабочих дня). Когда участие будет подтверждено, вы сможете {goal}. Сейчас открыт предпросмотр каталога.
            </p>
            {v && (
              <dl className={c.dl}>
                <dt>Способ</dt>
                <dd>{v.method === "self" ? "Лично, с куратором клуба" : `Через агента: ${AGENT_TYPES[v.agentType as keyof typeof AGENT_TYPES] ?? v.agentType}, ${v.agentName}`}</dd>
                <dt>Отправлено</dt>
                <dd>{fmt(v.submittedAt)}</dd>
              </dl>
            )}
            <p className={s.hint}>
              <CuratorContact />
            </p>
            <div>
              <Link href={next} className={c.actionBtn}>
                Вернуться →
              </Link>
            </div>
          </section>
        )}
        {me.status === "awaiting_kyc" && (
          <section className={c.surfaceCard}>
            <div className={c.cardHead}>
              <span className={c.cardCat}>Кабинет верификации</span>
              <span className={c.pillMuted}>Ожидает подтверждения</span>
            </div>
            <h1 className={s.title}>Верификация</h1>
            <p className={s.lead} style={{ marginBottom: 4 }}>
              Чтобы {goal}, подтвердите личность. Мы не спрашиваем о составе активов и доходах; проверка проходит один раз через личную встречу/видеозвонок с куратором или через вашего агента.
            </p>
            <VerifyForm next={next} />
            <p className={s.hint}>
              <CuratorContact />
            </p>
          </section>
        )}
      </div>
    </>
  );
}
