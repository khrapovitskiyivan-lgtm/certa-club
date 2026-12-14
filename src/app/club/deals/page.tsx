import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { DEAL_STAGES, EXPERTISE_STATUSES, EXPERTISE_VERDICTS, PARTY_STAGES, dealRole, dealSteps, stageOf } from "@/core/deal";
import { formatAmount } from "@/core/listing";
import { fileUrl } from "@/core/upload";
import { currentMember } from "@/server/auth";
import { store } from "@/server/store";
import { AppHeader } from "../../app-header";
import { CuratorContact } from "@/app/curator-contact";
import s from "../../invite/invite.module.css";
import c from "../club.module.css";
import { BackLink } from "@/app/back-link";

export default function DealsPage() {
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

const fmt = (iso?: string) =>
  iso ? new Date(iso).toLocaleDateString("ru-RU", { day: "numeric", month: "long", timeZone: "Europe/Moscow" }) : "";

// Сделки участника: его отклики и отклики на его вещи и запросы. Имён другой стороны и заметок куратора здесь нет.
async function Content() {
  await connection();
  const me = await currentMember();
  if (!me) redirect("/login");
  const deals = (await store.listInquiries())
    .map((i) => ({ i, role: dealRole(i, me.id), stage: stageOf(i) }))
    .filter((d) => d.role !== null);

  return (
    <>
      <AppHeader me={me} area="club" />
      <BackLink href="/club" label="Витрина" />
      <h1 className={s.title}>Мои сделки</h1>
      <p className={s.lead}>Здесь видно, на каком этапе каждая сделка и что будет дальше. Этап отмечает куратор клуба.</p>
      {deals.length === 0 && (
        <p className={c.empty}>
          Сделок пока нет. Они появятся, когда вы откликнетесь на лот или кто-то откликнется на вашу вещь или запрос.{" "}
          <Link href="/club" style={{ textDecoration: "underline", color: "var(--accent)" }}>
            Перейти на витрину →
          </Link>
        </p>
      )}
      {deals.map(({ i, role, stage }) => (
        <article key={i.id} className={c.deal}>
          <p className={c.cardCat}>
            {role === "buyer" ? "Вы покупаете" : "Вы продаёте"} · с {fmt(i.createdAt)}
          </p>
          <h2 className={c.itemTitle}>
            <Link href={`/club/deals/${i.id}`}>{i.listingTitle}</Link>
          </h2>
          <p className={c.dealNow}>{PARTY_STAGES[stage].title}</p>
          <p className={c.itemText}>{PARTY_STAGES[stage].next}</p>
          <p className={s.hint} style={{ marginTop: 8 }}>
            {i.terms?.agreedAmount !== undefined ? `Согласовано: ${formatAmount(i.terms.agreedAmount, i.terms.agreedCurrency ?? "RUB")} · ` : ""}
            {i.docs?.length ? `Документов: ${i.docs.length} · ` : ""}
            {i.dispute?.status === "open" ? "Сделка на паузе (открыт спор) · " : ""}
            <Link href={`/club/deals/${i.id}`} style={{ textDecoration: "underline", color: "var(--accent)" }}>
              Открыть карточку сделки →
            </Link>
          </p>
          {i.expertise && i.expertise.status !== "declined" && (
            <div style={{ marginTop: 14, padding: "12px 16px", border: "1px solid var(--line)", display: "grid", gap: 6 }}>
              <p className={s.hint}>
                Экспертиза ({i.expertise.expertName}): {EXPERTISE_STATUSES[i.expertise.status]}
              </p>
              {i.expertise.intakeNote && <p className={s.hint}>Фиксация при приёме: {i.expertise.intakeNote}</p>}
              {i.expertise.intakePhotos && i.expertise.intakePhotos.length > 0 && (
                <div className={c.thumbs}>
                  {i.expertise.intakePhotos.map((src) => (
                    <div key={src} className={c.thumb}>
                      {/* eslint-disable-next-line @next/next/no-img-element -- приватный файл */}
                      <img src={src} alt="" />
                    </div>
                  ))}
                </div>
              )}
              {i.expertise.verdict && (
                <p style={{ fontSize: 14 }}>
                  Вердикт: <strong>{EXPERTISE_VERDICTS[i.expertise.verdict]}</strong>
                </p>
              )}
              {i.expertise.summary && <p className={c.itemText}>{i.expertise.summary}</p>}
              {i.expertise.reportDoc && (
                <p style={{ fontSize: 13 }}>
                  <a href={fileUrl(i.expertise.reportDoc.key)} style={{ textDecoration: "underline", color: "var(--accent)" }}>
                    Скачать заключение: {i.expertise.reportDoc.name}
                  </a>
                </p>
              )}
            </div>
          )}
          {stage !== "cancelled" && (
            <ol className={c.steps} aria-label="Этапы сделки">
              {dealSteps(stage).map((st) => (
                <li key={st.stage} className={c[`step_${st.state}`]} aria-current={st.state === "current" ? "step" : undefined}>
                  {st.stage === "new" ? "Отклик" : DEAL_STAGES[st.stage]}
                </li>
              ))}
            </ol>
          )}
        </article>
      ))}
      <p className={s.hint} style={{ marginTop: 28 }}>
        <CuratorContact />
      </p>
    </>
  );
}
