import { Suspense } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import {
  DEAL_DOC_KINDS,
  DEAL_STAGES,
  EXPERTISE_STATUSES,
  EXPERTISE_VERDICTS,
  PARTY_STAGES,
  SETTLEMENT_METHODS,
  dealRole,
  dealSteps,
  isOpenStage,
  stageOf,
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
  const canWithdraw = Boolean(role && i.fromId === me.id && (stage === "new" || stage === "connected"));

  const counterpartyId = i.fromId === me.id ? i.authorId : i.fromId;
  const counterparty = i.disclosure?.revealedAt ? await store.getMember(counterpartyId) : undefined;

  return (
    <>
      <AppHeader me={me} area="club" />
      <BackLink href="/club/deals" label="Мои сделки" />
      <article className={c.item} style={{ maxWidth: 760 }}>
        <p className={c.cardCat}>
          {role ? (role === "buyer" ? "Вы покупаете" : "Вы продаёте") : "Просмотр совета"} · с {fmt(i.createdAt)}
        </p>
        <h1 className={c.itemTitle}>
          <Link href={`/club/item/${i.listingId}`}>{i.listingTitle}</Link>
        </h1>

        {i.dispute?.status === "open" && (
          <div style={{ border: "1px solid var(--danger)", padding: "14px 18px", display: "grid", gap: 6 }}>
            <p className={c.cardCat} style={{ color: "var(--danger)" }}>
              Сделка на паузе · открыт спор ({fmt(i.dispute.openedAt)})
            </p>
            <p className={c.itemText}>{i.dispute.reason}</p>
          </div>
        )}
        {i.dispute?.status === "resolved" && (
          <div style={{ border: "1px solid var(--line)", padding: "14px 18px", display: "grid", gap: 6 }}>
            <p className={c.cardCat}>Спор рассмотрен советом ({fmt(i.dispute.resolvedAt)})</p>
            <p className={c.itemText}>{i.dispute.resolution}</p>
          </div>
        )}

        <div>
          <p className={c.dealNow}>{PARTY_STAGES[stage].title}</p>
          <p className={c.itemText}>{PARTY_STAGES[stage].next}</p>
          {stage !== "cancelled" && (
            <ol className={c.steps} aria-label="Этапы сделки">
              {dealSteps(stage).map((st) => (
                <li key={st.stage} className={c[`step_${st.state}`]} aria-current={st.state === "current" ? "step" : undefined}>
                  {st.stage === "new" ? "Отклик" : DEAL_STAGES[st.stage]}
                </li>
              ))}
            </ol>
          )}
        </div>

        <section style={{ paddingTop: 18, borderTop: "1px solid var(--line)", display: "grid", gap: 10 }}>
          <h2 className={c.cardCat}>Условия сделки и экспертизы</h2>
          {i.terms ? (
            <>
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
              {open && role && !termsConfirmedByMe && (
                <ConfirmForm
                  action={confirmDealTermsAction}
                  fields={[{ name: "inquiryId", value: i.id }]}
                  label="Подтвердить условия"
                  confirmText="Подтвердить зафиксированные условия?"
                  className={c.filterBtn}
                />
              )}
            </>
          ) : (
            <p className={s.hint}>Условия сделки и порядок оплаты экспертизы куратор внесёт после согласования со сторонами.</p>
          )}
        </section>

        {i.expertise && i.expertise.status !== "declined" && (
          <section style={{ paddingTop: 18, borderTop: "1px solid var(--line)", display: "grid", gap: 10 }}>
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

        <section style={{ paddingTop: 18, borderTop: "1px solid var(--line)", display: "grid", gap: 8 }}>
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

        <section style={{ paddingTop: 18, borderTop: "1px solid var(--line)", display: "grid", gap: 10 }}>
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
                До подписания договора стороны видят друг друга только через куратора. На этапе договора можно подтвердить взаимное раскрытие имён для расчёта и передачи.
              </p>
              <p className={s.hint}>
                Покупатель: {i.disclosure?.buyerAgreedAt ? "согласился" : "ждём"} · Продавец:{" "}
                {i.disclosure?.sellerAgreedAt ? "согласился" : "ждём"}
              </p>
              {canConsentDisclosure && !alreadyConsented && (
                <ConfirmForm
                  action={consentDisclosureAction}
                  fields={[{ name: "inquiryId", value: i.id }]}
                  label="Разрешить раскрытие имени для договора"
                  confirmText="Когда обе стороны согласятся, имя и телефон откроются второй стороне."
                  className={c.filterBtn}
                />
              )}
            </>
          )}
        </section>

        {open && role && (
          <section style={{ paddingTop: 18, borderTop: "1px solid var(--line)", display: "grid", gap: 14 }}>
            <h2 className={c.cardCat}>Действия по сделке</h2>
            {canWithdraw && (
              <ConfirmForm
                action={withdrawInquiryAction}
                fields={[{ name: "inquiryId", value: i.id }]}
                label="Отозвать отклик"
                confirmText="Отозвать отклик и остановить сделку?"
                className={s.backBtn}
              />
            )}
            {(!i.dispute || i.dispute.status !== "open") && <DealDisputeForm inquiryId={i.id} />}
          </section>
        )}

        {stage === "closed" && role && (
          <section style={{ paddingTop: 18, borderTop: "1px solid var(--line)", display: "grid", gap: 8 }}>
            <h2 className={c.cardCat}>Рекомендация в клуб</h2>
            <p className={s.hint}>
              Сделка завершена. Если знаете надёжного коллекционера или владельца редких вещей, вы можете{" "}
              <Link href="/club/recommend" style={{ textDecoration: "underline", color: "var(--accent)" }}>
                порекомендовать знакомого в Certa →
              </Link>
            </p>
          </section>
        )}

        <p className={s.hint} style={{ paddingTop: 12 }}>
          <CuratorContact />
        </p>
      </article>
    </>
  );
}
