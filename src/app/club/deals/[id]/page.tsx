import { Suspense } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import {
  DEAL_DOC_KINDS,
  EXPERTISE_STATUSES,
  EXPERTISE_VERDICTS,
  PARTY_STAGES,
  SETTLEMENT_METHODS,
  dealRole,
  isOpenStage,
  stageOf,
  type DealStage,
} from "@/core/deal";
import { formatAmount } from "@/core/listing";
import { fileUrl } from "@/core/upload";
import { currentMember, strongSession } from "@/server/auth";
import { store } from "@/server/store";
import { AppHeader } from "../../../app-header";
import { BackLink } from "../../../back-link";
import { ConfirmForm } from "../../../confirm-submit";
import { CuratorContact } from "../../../curator-contact";
import { confirmDealTermsAction, consentDisclosureAction, withdrawInquiryAction } from "../actions";
import { DealDisputeForm } from "./deal-controls";
import s from "../../../invite/invite.module.css";
import c from "../../club.module.css";

export default function DealDetailPage({ params }: PageProps<"/club/deals/[id]">) {
  return (
    <main className={s.page}>
      <div className={c.wide}>
        <Suspense fallback={null}>
          <Content params={params} />
        </Suspense>
      </div>
    </main>
  );
}

const OPEN_STEPS: { key: DealStage; label: string }[] = [
  { key: "new", label: "Отклик" },
  { key: "connected", label: "Связь" },
  { key: "expertise", label: "Экспертиза" },
  { key: "contract", label: "Договор" },
  { key: "payment", label: "Оплата" },
  { key: "handover", label: "Передача" },
];

const fmt = (iso?: string) =>
  iso ? new Date(iso).toLocaleDateString("ru-RU", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Moscow" }) : "";

async function Content({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const me = await currentMember();
  if (!me) redirect("/login");
  const { id } = await params;
  const i = await store.getInquiry(id);
  const isCouncil = me.role === "council" && (await strongSession());
  const role = i ? dealRole(i, me.id) : null;
  if (!i || (!role && !isCouncil)) notFound();

  const stage = stageOf(i);
  const open = isOpenStage(stage);
  const canConsentDisclosure = Boolean(role && (stage === "contract" || stage === "payment" || stage === "handover"));
  const alreadyConsented = role === "buyer" ? Boolean(i.disclosure?.buyerAgreedAt) : role === "seller" ? Boolean(i.disclosure?.sellerAgreedAt) : false;
  const termsConfirmedByMe = role === "buyer" ? Boolean(i.terms?.buyerConfirmedTermsAt) : role === "seller" ? Boolean(i.terms?.sellerConfirmedTermsAt) : false;
  const needsTermsConfirm = Boolean(open && role && i.terms && !termsConfirmedByMe);
  const needsDisclosureConfirm = Boolean(open && role && canConsentDisclosure && !alreadyConsented && !i.disclosure?.revealedAt);
  const hasAction = needsTermsConfirm || needsDisclosureConfirm;
  const hasDispute = i.dispute?.status === "open";
  const canWithdraw = Boolean(role && i.fromId === me.id && (stage === "new" || stage === "connected"));

  const counterpartyId = i.fromId === me.id ? i.authorId : i.fromId;
  const counterparty = i.disclosure?.revealedAt ? await store.getMember(counterpartyId) : undefined;
  const stepIdx = stage === "closed" ? OPEN_STEPS.length : Math.max(0, OPEN_STEPS.findIndex((st) => st.key === stage));

  return (
    <>
      <AppHeader me={me} area="club" />
      <BackLink href="/club/deals" label="Мои сделки" />

      <div className={c.twoCol}>
        <div className={c.twoColMain}>
          <section className={[c.surfaceCard, hasDispute ? c.surfaceCardDanger : hasAction ? c.surfaceCardAction : ""].filter(Boolean).join(" ")}>
            <div className={c.cardHead}>
              <div className={c.pillRow}>
                <span className={c.pillAccent}>
                  {role ? (role === "buyer" ? "Вы покупаете" : "Вы продаёте") : "Просмотр совета"}
                </span>
                <span className={hasDispute ? c.pillDanger : stage === "closed" ? c.pillAccent : hasAction ? c.pillAmber : c.pillMuted}>
                  {stage === "closed"
                    ? "Завершена"
                    : stage === "cancelled"
                      ? "Остановлена"
                      : `Шаг ${stepIdx + 1}/6 · ${PARTY_STAGES[stage].title}`}
                </span>
              </div>
              <span className={s.hint}>с {fmt(i.createdAt)}</span>
            </div>

            <h1 className={c.itemTitle}>
              <Link href={`/club/item/${i.listingId}`}>{i.listingTitle}</Link>
            </h1>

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
                          ? hasDispute || hasAction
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
                          ? { color: hasDispute ? "var(--danger)" : hasAction ? "var(--amber)" : "var(--accent)", fontWeight: 600 }
                          : undefined
                      }
                    >
                      {st.label}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </section>

          {i.dispute?.status === "open" && (
            <div className={c.dangerBox}>
              <p className={c.cardCat} style={{ color: "var(--danger)" }}>
                Сделка на паузе · открыт спор ({fmt(i.dispute.openedAt)})
              </p>
              <p className={c.itemText}>{i.dispute.reason}</p>
            </div>
          )}
          {i.dispute?.status === "resolved" && (
            <div className={c.surfaceCard}>
              <p className={c.cardCat}>Спор рассмотрен советом ({fmt(i.dispute.resolvedAt)})</p>
              <p className={c.itemText}>{i.dispute.resolution}</p>
            </div>
          )}

          <section className={c.surfaceCard}>
            <h2 className={c.cardCat}>Условия сделки и экспертизы</h2>
            {i.terms ? (
              <dl className={c.dl}>
                <dt>Согласованная цена</dt>
                <dd>{i.terms.agreedAmount !== undefined ? formatAmount(i.terms.agreedAmount, i.terms.agreedCurrency ?? "RUB") : "Согласуется с куратором"}</dd>
                <dt>Оплата экспертизы</dt>
                <dd>{i.terms.expertiseCostNote || "Фиксируется до передачи вещи на осмотр"}</dd>
                <dt>Способ расчёта</dt>
                <dd>
                  {i.terms.settlementMethod ? SETTLEMENT_METHODS[i.terms.settlementMethod] : "Выбирается сторонами и куратором"}
                  {i.terms.settlementNote ? ` · ${i.terms.settlementNote}` : ""}
                </dd>
                <dt>Подтверждение условий</dt>
                <dd>
                  Покупатель: {i.terms.buyerConfirmedTermsAt ? `подтвердил (${fmt(i.terms.buyerConfirmedTermsAt)})` : "ожидается"} · Продавец:{" "}
                  {i.terms.sellerConfirmedTermsAt ? `подтвердил (${fmt(i.terms.sellerConfirmedTermsAt)})` : "ожидается"}
                </dd>
              </dl>
            ) : (
              <p className={s.hint}>Условия сделки и порядок оплаты экспертизы куратор внесёт после согласования со сторонами.</p>
            )}
          </section>

          {i.expertise && i.expertise.status !== "declined" && (
            <section className={c.surfaceCard}>
              <h2 className={c.cardCat}>Экспертиза</h2>
              <p className={s.hint}>
                Эксперт: {i.expertise.expertName} · {EXPERTISE_STATUSES[i.expertise.status]}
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
                <p style={{ fontSize: 15 }}>
                  Вердикт: <strong>{EXPERTISE_VERDICTS[i.expertise.verdict]}</strong>
                </p>
              )}
              {i.expertise.summary && <p className={c.itemText}>{i.expertise.summary}</p>}
              {i.expertise.reportDoc && (
                <p style={{ fontSize: 14 }}>
                  <a href={fileUrl(i.expertise.reportDoc.key)} style={{ textDecoration: "underline", color: "var(--accent)" }}>
                    Скачать заключение: {i.expertise.reportDoc.name}
                  </a>
                </p>
              )}
            </section>
          )}

          <section className={c.surfaceCard}>
            <h2 className={c.cardCat}>Документы сделки</h2>
            {!i.docs?.length ? (
              <p className={s.hint}>Документы появятся по мере прохождения этапов сделки.</p>
            ) : (
              i.docs.map((d) => (
                <div key={d.id} className={c.docRow}>
                  <span>
                    {DEAL_DOC_KINDS[d.kind]} · {d.name}
                  </span>
                  <a href={fileUrl(d.key)} style={{ textDecoration: "underline", color: "var(--accent)" }}>
                    Скачать
                  </a>
                </div>
              ))
            )}
          </section>
        </div>

        <aside className={c.twoColSide}>
          {hasAction && (
            <section id="next-action" className={`${c.surfaceCard} ${c.surfaceCardAction}`}>
              <span className={c.cardCat} style={{ color: "var(--amber)" }}>
                Следующий шаг
              </span>
              {needsTermsConfirm && (
                <div style={{ display: "grid", gap: 8 }}>
                  <p style={{ fontSize: 14 }}>
                    Проверьте согласованную цену, оплату экспертизы и способ расчёта в блоке условий и подтвердите их со своей стороны.
                  </p>
                  <ConfirmForm
                    action={confirmDealTermsAction}
                    fields={[{ name: "inquiryId", value: i.id }]}
                    label="Подтвердить условия"
                    confirmText="Подтвердить зафиксированные условия?"
                    className={c.actionBtnPrimary}
                  />
                </div>
              )}
              {needsDisclosureConfirm && (
                <div style={{ display: "grid", gap: 8 }}>
                  <p style={{ fontSize: 14 }}>
                    На этапе договора можно разрешить взаимное раскрытие имён и телефона для оформления расчёта и передачи.
                  </p>
                  <ConfirmForm
                    action={consentDisclosureAction}
                    fields={[{ name: "inquiryId", value: i.id }]}
                    label="Разрешить раскрытие имени"
                    confirmText="Когда обе стороны согласятся, имя и телефон откроются второй стороне."
                    className={c.actionBtnPrimary}
                  />
                </div>
              )}
            </section>
          )}

          <section className={c.surfaceCard}>
            <h2 className={c.cardCat}>Конфиденциальность и раскрытие имён</h2>
            {i.disclosure?.revealedAt && counterparty ? (
              <dl className={c.dl}>
                <dt>Вторая сторона</dt>
                <dd>{counterparty.fullName}</dd>
                <dt>Город</dt>
                <dd>{counterparty.city}</dd>
                <dt>Телефон</dt>
                <dd>{counterparty.phone}</dd>
              </dl>
            ) : (
              <>
                <p className={s.hint}>
                  До подписания договора стороны общаются только через куратора. На этапе договора можно подтвердить взаимное раскрытие имён.
                </p>
                <p className={s.hint}>
                  Покупатель: {i.disclosure?.buyerAgreedAt ? "согласился" : "ждём"} · Продавец:{" "}
                  {i.disclosure?.sellerAgreedAt ? "согласился" : "ждём"}
                </p>
              </>
            )}
          </section>

          {open && role && (
            <section className={c.surfaceCard}>
              <h2 className={c.cardCat}>Действия по сделке</h2>
              {canWithdraw && (
                <ConfirmForm
                  action={withdrawInquiryAction}
                  fields={[{ name: "inquiryId", value: i.id }]}
                  label="Отозвать отклик"
                  confirmText="Отозвать отклик и остановить сделку?"
                  className={c.actionBtnDanger}
                />
              )}
              {(!i.dispute || i.dispute.status !== "open") && <DealDisputeForm inquiryId={i.id} />}
            </section>
          )}

          {stage === "closed" && role && (
            <section className={c.surfaceCard}>
              <h2 className={c.cardCat}>Рекомендация в клуб</h2>
              <p className={s.hint}>
                Сделка завершена. Если знаете надёжного коллекционера или владельца редких вещей, вы можете{" "}
                <Link href="/club/recommend" style={{ textDecoration: "underline", color: "var(--accent)" }}>
                  порекомендовать знакомого в Certa →
                </Link>
              </p>
            </section>
          )}

          <div className={c.surfaceCard}>
            <p className={s.hint}>
              <CuratorContact />
            </p>
          </div>
        </aside>
      </div>
    </>
  );
}
