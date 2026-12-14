import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import {
  EXPERTISE_STATUSES,
  EXPERTISE_VERDICTS,
  PARTY_STAGES,
  dealRole,
  isOpenStage,
  stageOf,
  type DealStage,
} from "@/core/deal";
import { formatAmount } from "@/core/listing";
import { fileUrl } from "@/core/upload";
import { currentMember } from "@/server/auth";
import { store } from "@/server/store";
import { AppHeader } from "../../app-header";
import { CuratorContact } from "@/app/curator-contact";
import s from "../../invite/invite.module.css";
import c from "../club.module.css";

export default function DealsPage({ searchParams }: PageProps<"/club/deals">) {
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

type Params = Promise<Record<string, string | string[] | undefined>>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

const OPEN_STEPS: { key: DealStage; label: string }[] = [
  { key: "new", label: "Отклик" },
  { key: "connected", label: "Связь" },
  { key: "expertise", label: "Экспертиза" },
  { key: "contract", label: "Договор" },
  { key: "payment", label: "Оплата" },
  { key: "handover", label: "Передача" },
];

const fmt = (iso?: string) =>
  iso ? new Date(iso).toLocaleDateString("ru-RU", { day: "numeric", month: "long", timeZone: "Europe/Moscow" }) : "";

// Сделки участника: его отклики и отклики на его вещи и запросы. Имён другой стороны и заметок куратора здесь нет.
async function Content({ searchParams }: { searchParams: Params }) {
  await connection();
  const me = await currentMember();
  if (!me) redirect("/login");
  const sp = await searchParams;

  const deals = (await store.listInquiries())
    .map((i) => {
      const role = dealRole(i, me.id);
      if (!role) return null;
      const stage = stageOf(i);
      const open = isOpenStage(stage);
      const termsPending = Boolean(open && i.terms && !(role === "buyer" ? i.terms.buyerConfirmedTermsAt : i.terms.sellerConfirmedTermsAt));
      const disclosurePending = Boolean(
        open &&
          (stage === "contract" || stage === "payment" || stage === "handover") &&
          !i.disclosure?.revealedAt &&
          !(role === "buyer" ? i.disclosure?.buyerAgreedAt : i.disclosure?.sellerAgreedAt),
      );
      const hasDispute = i.dispute?.status === "open";
      const needsAction = termsPending || disclosurePending;
      return { i, role, stage, open, hasDispute, termsPending, disclosurePending, needsAction };
    })
    .filter((d): d is NonNullable<typeof d> => d !== null)
    .sort((a, b) => {
      if (a.open !== b.open) return a.open ? -1 : 1;
      if (a.hasDispute !== b.hasDispute) return a.hasDispute ? -1 : 1;
      if (a.needsAction !== b.needsAction) return a.needsAction ? -1 : 1;
      return b.i.createdAt.localeCompare(a.i.createdAt);
    });

  const openCount = deals.filter((d) => d.open).length;
  const actionCount = deals.filter((d) => d.needsAction || d.hasDispute).length;
  const closedCount = deals.filter((d) => !d.open).length;

  const filterRaw = one(sp.filter);
  const filter =
    filterRaw === "open" || filterRaw === "action" || filterRaw === "closed" || filterRaw === "all"
      ? filterRaw
      : openCount > 0
        ? "open"
        : "all";

  const visible = deals.filter((d) => {
    if (filter === "open") return d.open;
    if (filter === "action") return d.needsAction || d.hasDispute;
    if (filter === "closed") return !d.open;
    return true;
  });

  return (
    <>
      <AppHeader me={me} area="club" />
      <div className={c.pageHead}>
        <div>
          <h1 className={s.title}>Мои сделки</h1>
          <p className={s.lead} style={{ marginBottom: 0 }}>
            Здесь видно, на каком этапе каждая сделка и что будет дальше. Этап отмечает куратор клуба.
          </p>
        </div>
      </div>

      {deals.length > 0 && (
        <div className={c.chipBar} role="group" aria-label="Фильтр сделок">
          <Link href="/club/deals?filter=open" className={filter === "open" ? c.chipActive : c.chip}>
            В работе ({openCount})
          </Link>
          {actionCount > 0 && (
            <Link href="/club/deals?filter=action" className={filter === "action" ? c.chipActive : c.chip}>
              Ждут ответа ({actionCount})
            </Link>
          )}
          {closedCount > 0 && (
            <Link href="/club/deals?filter=closed" className={filter === "closed" ? c.chipActive : c.chip}>
              Завершённые ({closedCount})
            </Link>
          )}
          <Link href="/club/deals?filter=all" className={filter === "all" ? c.chipActive : c.chip}>
            Все ({deals.length})
          </Link>
        </div>
      )}

      {deals.length === 0 ? (
        <div className={c.surfaceCard}>
          <p className={c.cardMeta}>
            Сделок пока нет. Они появятся, когда вы откликнетесь на лот или кто-то откликнется на вашу вещь или запрос.
          </p>
          <div>
            <Link href="/club" className={c.actionBtnPrimary}>
              Перейти на витрину →
            </Link>
          </div>
        </div>
      ) : visible.length === 0 ? (
        <div className={c.surfaceCard}>
          <p className={c.cardMeta}>В этом разделе сделок сейчас нет.</p>
          <div>
            <Link href="/club/deals?filter=all" className={c.actionBtn}>
              Показать все сделки
            </Link>
          </div>
        </div>
      ) : (
        <div className={c.cardStack}>
          {visible.map(({ i, role, stage, hasDispute, termsPending, disclosurePending, needsAction }) => {
            const stepIdx = stage === "closed" ? OPEN_STEPS.length : Math.max(0, OPEN_STEPS.findIndex((st) => st.key === stage));
            const cardCls = [c.surfaceCard, hasDispute ? c.surfaceCardDanger : needsAction ? c.surfaceCardAction : ""].filter(Boolean).join(" ");
            const stagePillCls = hasDispute ? c.pillDanger : stage === "closed" ? c.pillAccent : needsAction ? c.pillAmber : c.pillMuted;
            const stageLabel =
              stage === "closed"
                ? "Завершена"
                : stage === "cancelled"
                  ? "Остановлена"
                  : `Шаг ${stepIdx + 1}/6 · ${PARTY_STAGES[stage].title}`;
            const actionText =
              termsPending && disclosurePending
                ? "Требуется ответ: подтвердить условия сделки и раскрытие имени"
                : termsPending
                  ? "Требуется ваш ответ: подтвердить условия сделки"
                  : disclosurePending
                    ? "Требуется ответ: разрешить раскрытие имени для договора"
                    : "";

            return (
              <article key={i.id} className={cardCls}>
                <div className={c.cardHead}>
                  <div className={c.pillRow}>
                    <span className={c.pillAccent}>{role === "buyer" ? "Вы покупаете" : "Вы продаёте"}</span>
                    <span className={stagePillCls}>{stageLabel}</span>
                    {hasDispute && <span className={c.pillDanger}>Спор открыт</span>}
                  </div>
                  <span className={s.hint}>с {fmt(i.createdAt)}</span>
                </div>

                <h2 className={c.itemTitle} style={{ fontSize: "clamp(22px, 3vw, 28px)" }}>
                  <Link href={`/club/deals/${i.id}`}>{i.listingTitle}</Link>
                </h2>

                <p className={c.itemText} style={{ color: "var(--ink-2)" }}>
                  {PARTY_STAGES[stage].next}
                </p>

                {stage !== "cancelled" && (
                  <div className={c.stepperWrap} aria-label="Этапы сделки">
                    <div className={c.stepperBars}>
                      {OPEN_STEPS.map((st, idx) => {
                        const segCls =
                          stage === "closed" || idx < stepIdx
                            ? c.stepSegDone
                            : idx === stepIdx
                              ? hasDispute || needsAction
                                ? c.stepSegAmber
                                : c.stepSegCurrent
                              : "";
                        return <span key={st.key} className={[c.stepSeg, segCls].filter(Boolean).join(" ")} />;
                      })}
                    </div>
                    <div className={c.stepperLabels}>
                      {OPEN_STEPS.map((st, idx) => (
                        <span
                          key={st.key}
                          style={
                            stage !== "closed" && idx === stepIdx
                              ? { color: hasDispute ? "var(--danger)" : needsAction ? "var(--amber)" : "var(--accent)", fontWeight: 600 }
                              : undefined
                          }
                        >
                          {st.label}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {actionText && (
                  <div className={c.actionBox}>
                    <strong>{actionText}</strong>
                    <Link href={`/club/deals/${i.id}#next-action`} className={c.actionBtnPrimary}>
                      Перейти к действию →
                    </Link>
                  </div>
                )}

                {i.expertise && i.expertise.status !== "declined" && (
                  <div style={{ padding: "12px 14px", border: "1px solid var(--line)", borderRadius: 6, background: "var(--paper)", display: "grid", gap: 6 }}>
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

                <div className={c.cardHead} style={{ paddingTop: 6, borderTop: "1px solid var(--line)" }}>
                  <span className={s.hint}>
                    {[
                      i.terms?.agreedAmount !== undefined ? `Согласовано: ${formatAmount(i.terms.agreedAmount, i.terms.agreedCurrency ?? "RUB")}` : "Условия согласуются",
                      i.docs?.length ? `Документов: ${i.docs.length}` : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                  <Link href={`/club/deals/${i.id}`} style={{ textDecoration: "underline", color: "var(--accent)", fontSize: 13 }}>
                    Открыть карточку сделки →
                  </Link>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <p className={s.hint} style={{ marginTop: 28 }}>
        <CuratorContact />
      </p>
    </>
  );
}
