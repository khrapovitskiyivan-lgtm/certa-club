import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { CATEGORIES, CURRENCIES, formatAmount, matchQuietToRequests } from "@/core/listing";
import { fileUrl } from "@/core/upload";
import type { Invite } from "@/core/invites";
import { AGENT_TYPES } from "@/core/verification";
import {
  allowedStages,
  CHECK_METHODS,
  DEAL_STAGES,
  EXPERTISE_STATUSES,
  EXPERTISE_VERDICTS,
  isOpenStage,
  SETTLEMENT_METHODS,
  stageOf,
  type DealStage,
} from "@/core/deal";
import { councilRedirect, currentCouncil } from "@/server/auth";
import { store, type Member } from "@/server/store";
import Link from "next/link";
import { withdrawListing } from "../club/actions";
import { ConfirmForm } from "../confirm-submit";
import { DealDocsForm } from "./deal-docs-form";
import {
  approveMember,
  assignExpertAction,
  createDemoListingsAction,
  createQuietDealAction,
  deleteUnfinishedAction,
  resolveDisputeAction,
  setBlockedAction,
  updateDealAction,
  updateDealTermsAction,
  resetKeysAction,
  revokeInviteAction,
  withdrawDemoListingsAction,
} from "./actions";
import { InviteForm } from "./invite-form";
import { ModerationQueue } from "./moderation";
import { RoleSelect } from "./role-select";
import { AppHeader } from "../app-header";
import { PasskeyOffer } from "../passkey/offer";
import { SetPassword } from "../passkey/set-password";
import s from "../invite/invite.module.css";
import c from "./council.module.css";

export default function CouncilPage({ searchParams }: PageProps<"/council">) {
  return (
    <main className={s.page}>
      <div className={c.wide}>
        <Suspense fallback={null}>
          <CouncilContent searchParams={searchParams} />
        </Suspense>
      </div>
    </main>
  );
}

const fmt = (iso?: string) =>
  iso ? new Date(iso).toLocaleDateString("ru-RU", { day: "numeric", month: "long", year: "numeric" }) : "";
// Дата и время по Москве: для журнала и регистраций важна точная минута.
const fmtTime = (iso?: string) =>
  iso
    ? new Date(iso).toLocaleString("ru-RU", {
        day: "numeric",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
        timeZone: "Europe/Moscow",
      })
    : "";

const OPEN_STEPS: { key: DealStage; short: string }[] = [
  { key: "new", short: "Отклик" },
  { key: "connected", short: "Связь" },
  { key: "expertise", short: "Эксперт." },
  { key: "contract", short: "Договор" },
  { key: "payment", short: "Оплата" },
  { key: "handover", short: "Передача" },
];

function verificationText(m: Member): string {
  const v = m.verification;
  if (!v) return "не отправлена";
  if (v.method === "self") return "лично, с куратором";
  return `через агента: ${AGENT_TYPES[v.agentType as keyof typeof AGENT_TYPES] ?? v.agentType}, ${v.agentName}, ${v.agentContact}`;
}

// Контакты стороны сделки видит только совет: стороны друг друга не знают до договора.
function PartyBox({ roleLabel, pseudonym, m }: { roleLabel: string; pseudonym: string; m?: Member }) {
  return (
    <div className={c.partyBox}>
      <span className={c.partyRole}>{roleLabel}</span>
      <span className={c.partyPseudo}>{pseudonym}</span>
      {m ? (
        <span className={c.partySub}>
          {m.fullName} ·{" "}
          <a href={`tel:${m.phone}`} style={{ textDecoration: "underline" }}>
            {m.phone}
          </a>{" "}
          · {m.email}
        </span>
      ) : (
        <span className={c.partySub}>Контакты не найдены</span>
      )}
    </div>
  );
}

// Страница динамическая (connection), поэтому текущее время читается на каждый запрос.
function inviteStatus(i: Invite): string {
  if (i.usedAt) return "использовано";
  if (i.revokedAt) return "отозвано";
  return new Date(i.expiresAt).getTime() < Date.now() ? "истекло" : "ждёт";
}

function invitePillClass(status: string): string {
  if (status === "ждёт") return c.pillNew;
  if (status === "использовано") return c.pillStage;
  return c.pillMuted;
}

// Вкладки через адрес (?tab=), без скриптов: действия формы возвращают на ту же вкладку.
type Tab = "work" | "people" | "journal";

async function CouncilContent({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  const me = await currentCouncil();
  if (!me) redirect(await councilRedirect());

  const [members, invites, events, keys, keyCount] = await Promise.all([
    store.listMembers(),
    store.listInvites(),
    store.listEvents(200),
    store.listCredentials(me.id),
    store.countCredentialsByMember(),
  ]);
  const inquiries = await store.listInquiries();
  const listings = await store.listListings();
  const demoActive = listings.filter((l) => l.demo && l.status === "active").length;
  const toReview = listings.filter((l) => l.status === "pending").reverse();
  const activeQuiet = listings.filter((l) => l.status === "active" && l.quiet);
  const activeRequests = listings.filter((l) => l.kind === "request" && l.status === "active");
  const openInquiries = inquiries.filter((i) => isOpenStage(stageOf(i)));
  const closedDealsByMember = new Set<string>();
  for (const x of inquiries) {
    if (stageOf(x) === "closed") {
      closedDealsByMember.add(x.authorId);
      closedDealsByMember.add(x.fromId);
    }
  }
  const openByListing = new Map<string, number>();
  for (const x of openInquiries) openByListing.set(x.listingId, (openByListing.get(x.listingId) ?? 0) + 1);
  const byId = new Map(members.map((m) => [m.id, m]));
  const pending = members.filter((m) => m.status === "kyc_submitted");
  const waitingKyc = members.filter((m) => m.status === "awaiting_kyc");

  const sp = await searchParams;
  const tab: Tab = sp.tab === "people" || sp.tab === "journal" ? sp.tab : "work";
  const stageFilter = typeof sp.stage === "string" ? sp.stage : "all";
  const active = members.filter((m) => m.status === "active");

  const disputeCount = openInquiries.filter((i) => i.dispute?.status === "open").length;
  const stageCounts = new Map<DealStage, number>();
  for (const x of openInquiries) {
    const st = stageOf(x);
    stageCounts.set(st, (stageCounts.get(st) ?? 0) + 1);
  }
  const filteredInquiries =
    stageFilter === "dispute"
      ? openInquiries.filter((i) => i.dispute?.status === "open")
      : OPEN_STEPS.some((st) => st.key === stageFilter)
        ? openInquiries.filter((i) => stageOf(i) === stageFilter)
        : openInquiries;

  return (
    <>
      <AppHeader me={me} area="council" />
      {!me.passwordHash && <SetPassword email={me.email} />}
      {keys.length === 0 && <PasskeyOffer />}

      <nav className={c.tabs} aria-label="Разделы кабинета">
        <Link href="/council" className={tab === "work" ? c.tabActive : c.tab}>
          В работе <span className={c.count}>{toReview.length + pending.length + openInquiries.length}</span>
        </Link>
        <Link href="/council?tab=people" className={tab === "people" ? c.tabActive : c.tab}>
          Участники <span className={c.count}>{active.length}</span>
        </Link>
        <Link href="/council?tab=journal" className={tab === "journal" ? c.tabActive : c.tab}>
          Журнал
        </Link>
      </nav>

      {tab === "work" && (
        <>
          <ModerationQueue lots={toReview} />

          <section className={c.section}>
            <h2 className={c.h2}>
              На рассмотрении <span className={c.count}>{pending.length}</span>
            </h2>
            {pending.length === 0 && <p className={s.hint}>Новых заявок на верификацию нет.</p>}
            <div className={c.cardList}>
              {pending.map((m) => (
                <article key={m.id} className={c.card}>
                  <div className={c.cardHead}>
                    <div>
                      <p className={c.name}>{m.fullName}</p>
                      <p className={s.hint}>
                        Псевдоним {m.pseudonym} · приглашение на имя {m.invitedAs} · {fmt(m.createdAt)}
                      </p>
                    </div>
                    <form action={approveMember} className={c.approve}>
                      <input type="hidden" name="id" value={m.id} />
                      <select name="checkMethod" className={s.select} defaultValue="" required aria-label="Как проверена личность">
                        <option value="" disabled>
                          Как проверена личность
                        </option>
                        {Object.entries(CHECK_METHODS).map(([k, v]) => (
                          <option key={k} value={k}>
                            {v}
                          </option>
                        ))}
                      </select>
                      <input name="checkNote" className={s.input} placeholder="Уточнение (необязательно)" maxLength={300} />
                      <button type="submit" className={s.submit}>
                        Подтвердить участие
                      </button>
                    </form>
                  </div>
                  <dl className={c.dl}>
                    <dt>Почта</dt>
                    <dd>{m.email}</dd>
                    <dt>Телефон</dt>
                    <dd>{m.phone}</dd>
                    <dt>Город</dt>
                    <dd>{m.city}</dd>
                    <dt>Род занятий</dt>
                    <dd>{m.occupation}</dd>
                    {m.about && (
                      <>
                        <dt>О себе</dt>
                        <dd>{m.about}</dd>
                      </>
                    )}
                    <dt>Верификация</dt>
                    <dd>{verificationText(m)}</dd>
                  </dl>
                </article>
              ))}
            </div>
          </section>

          <section className={c.section}>
            <h2 className={c.h2}>
              Отклики и сделки <span className={c.count}>{openInquiries.length}</span>
            </h2>

            {openInquiries.length > 0 && (
              <div className={c.filterBar} role="group" aria-label="Фильтр сделок по этапам">
                <Link href="/council" className={stageFilter === "all" ? c.chipActive : c.chip}>
                  Все ({openInquiries.length})
                </Link>
                {disputeCount > 0 && (
                  <Link href="/council?stage=dispute" className={stageFilter === "dispute" ? c.chipActive : c.chip}>
                    Спор ({disputeCount})
                  </Link>
                )}
                {OPEN_STEPS.map((st) => {
                  const n = stageCounts.get(st.key) ?? 0;
                  if (n === 0) return null;
                  return (
                    <Link key={st.key} href={`/council?stage=${st.key}`} className={stageFilter === st.key ? c.chipActive : c.chip}>
                      {st.short} ({n})
                    </Link>
                  );
                })}
              </div>
            )}

            {openInquiries.length === 0 && <p className={s.hint}>Открытых откликов и сделок нет.</p>}
            {openInquiries.length > 0 && filteredInquiries.length === 0 && (
              <p className={s.hint}>На выбранном этапе сделок сейчас нет.</p>
            )}

            <div className={c.cardList}>
              {filteredInquiries.map((i) => {
                const stage = stageOf(i);
                const stepIdx = Math.max(
                  0,
                  OPEN_STEPS.findIndex((st) => st.key === stage),
                );
                const hasDispute = i.dispute?.status === "open";
                const cardClass = [c.dealCard, hasDispute ? c.dealDispute : stage === "new" ? c.dealNew : ""].filter(Boolean).join(" ");
                const pillClass = hasDispute ? c.pillDispute : stage === "new" ? c.pillNew : c.pillStage;
                const pillText = hasDispute ? `Пауза · Спор (Этап ${stepIdx + 1})` : `Этап ${stepIdx + 1} из 6 · ${DEAL_STAGES[stage]}`;

                return (
                  <article key={i.id} className={cardClass}>
                    <div className={c.dealTop}>
                      <div>
                        <p className={c.dealTitle}>
                          <Link href={`/club/item/${i.listingId}`}>«{i.listingTitle}»</Link>
                        </p>
                        <p className={c.dealMeta}>
                          {fmtTime(i.createdAt)} · {i.listingKind === "offer" ? "запрос по лоту" : "«есть у меня»"}
                        </p>
                      </div>
                      <span className={pillClass}>{pillText}</span>
                    </div>

                    <div className={c.stepperWrap} aria-label="Этапы сделки">
                      <div className={c.stepperHead}>
                        <span className={hasDispute ? c.stepperCurDispute : c.stepperCur}>
                          Этап {stepIdx + 1} из 6 · {DEAL_STAGES[stage]}
                        </span>
                        <span className={c.stepperNext}>
                          {stepIdx + 1 < OPEN_STEPS.length ? `Далее: ${DEAL_STAGES[OPEN_STEPS[stepIdx + 1].key]}` : "Финальный шаг"}
                        </span>
                      </div>
                      <div className={c.stepperBars}>
                        {OPEN_STEPS.map((st, idx) => {
                          const cls =
                            idx < stepIdx
                              ? c.stepSegDone
                              : idx === stepIdx
                                ? hasDispute
                                  ? c.stepSegDispute
                                  : stage === "new"
                                    ? c.stepSegNew
                                    : c.stepSegCur
                                : c.stepSeg;
                          return <div key={st.key} className={cls} />;
                        })}
                      </div>
                      <div className={c.stepperLabels}>
                        {OPEN_STEPS.map((st, idx) => (
                          <span key={st.key} className={idx < stepIdx ? c.stepLblDone : idx === stepIdx ? c.stepLblCur : undefined}>
                            {st.short}
                          </span>
                        ))}
                      </div>
                    </div>

                    {hasDispute && i.dispute && (
                      <div className={c.disputeBox}>
                        <p>
                          <strong>Открыт спор / пауза:</strong> {i.dispute.reason}
                        </p>
                        <form action={resolveDisputeAction} className={c.approve}>
                          <input type="hidden" name="inquiryId" value={i.id} />
                          <input
                            name="resolution"
                            className={c.niceInput}
                            placeholder="Решение совета (минимум 5 символов)"
                            maxLength={1000}
                            required
                            style={{ flex: "1 1 200px", borderColor: "rgba(138, 59, 46, 0.4)" }}
                          />
                          <button type="submit" className={c.saveBtnDanger}>
                            Закрыть спор
                          </button>
                        </form>
                      </div>
                    )}

                    <div className={c.partiesGrid}>
                      <PartyBox roleLabel={i.listingKind === "offer" ? "Покупатель" : "Продавец"} pseudonym={i.fromPseudonym} m={byId.get(i.fromId)} />
                      <PartyBox roleLabel={i.listingKind === "offer" ? "Продавец" : "Покупатель"} pseudonym={i.authorPseudonym} m={byId.get(i.authorId)} />
                    </div>

                    {i.message && (
                      <div className={c.dealComment}>
                        <span className={s.hint}>Сообщение стороны: </span>
                        {i.message}
                      </div>
                    )}

                    {/* Ключ по сохранённым значениям: после действия React сбрасывает форму, новая форма берёт свежие значения. */}
                    <form key={`${stage}|${i.rev ?? 0}|${i.note ?? ""}`} action={updateDealAction} className={c.stageBar}>
                      <input type="hidden" name="id" value={i.id} />
                      <input type="hidden" name="expectedStage" value={stage} />
                      <input type="hidden" name="rev" value={i.rev ?? 0} />
                      <select name="stage" className={c.niceSelect} defaultValue={stage} aria-label="Этап сделки">
                        {/* Только допустимые переходы: соседние этапы и отмена. */}
                        {allowedStages(stage).map((k) => (
                          <option key={k} value={k}>
                            {DEAL_STAGES[k]}
                          </option>
                        ))}
                      </select>
                      <input name="note" className={c.niceInput} defaultValue={i.note ?? ""} placeholder="Заметка куратора" maxLength={1000} />
                      <button type="submit" className={c.saveBtn}>
                        Сохранить
                      </button>
                    </form>

                    <details className={c.drawer} open={i.expertise?.status === "declined"}>
                      <summary>
                        <span>Экспертиза</span>
                        <span className={c.drawerMeta}>
                          {i.expertise ? `${i.expertise.expertName} · ${EXPERTISE_STATUSES[i.expertise.status]}` : "Не назначен"} ▾
                        </span>
                      </summary>
                      <div className={c.drawerBody}>
                        {i.expertise ? (
                          <div style={{ display: "grid", gap: 4 }}>
                            <p className={s.hint}>
                              Эксперт: {i.expertise.expertName} · {EXPERTISE_STATUSES[i.expertise.status]}
                            </p>
                            {i.expertise.declineReason && <p className={s.hint}>Причина отклонения: {i.expertise.declineReason}</p>}
                            {i.expertise.intakeNote && <p className={s.hint}>Приём вещи: {i.expertise.intakeNote}</p>}
                            {i.expertise.verdict && (
                              <p style={{ fontSize: 13 }}>
                                Вердикт: {EXPERTISE_VERDICTS[i.expertise.verdict]}
                                {i.expertise.summary ? `: ${i.expertise.summary}` : ""}
                              </p>
                            )}
                            {i.expertise.reportDoc && (
                              <p className={s.hint}>
                                <a href={fileUrl(i.expertise.reportDoc.key)} style={{ textDecoration: "underline" }}>
                                  Скачать заключение: {i.expertise.reportDoc.name}
                                </a>
                              </p>
                            )}
                          </div>
                        ) : (
                          <p className={s.hint}>Эксперт ещё не назначен.</p>
                        )}
                        <form action={assignExpertAction} className={c.approve}>
                          <input type="hidden" name="inquiryId" value={i.id} />
                          <select
                            name="expertMemberId"
                            className={c.niceSelect}
                            style={{ flex: "1 1 200px" }}
                            defaultValue={i.expertise?.expertMemberId ?? ""}
                            required
                            aria-label="Назначить эксперта"
                          >
                            <option value="" disabled>
                              Выберите эксперта
                            </option>
                            {active
                              .filter(
                                (x) =>
                                  !x.blockedAt &&
                                  (x.role === "expert" || x.role === "council") &&
                                  x.id !== i.authorId &&
                                  x.id !== i.fromId &&
                                  byId.get(i.authorId)?.invitedByMemberId !== x.id &&
                                  byId.get(i.fromId)?.invitedByMemberId !== x.id,
                              )
                              .map((x) => (
                                <option key={x.id} value={x.id}>
                                  {x.pseudonym} ({x.fullName}){x.role === "expert" ? " · эксперт" : " · совет"}
                                </option>
                              ))}
                          </select>
                          <button type="submit" className={c.saveBtn}>
                            {i.expertise ? "Переназначить" : "Назначить"}
                          </button>
                        </form>
                      </div>
                    </details>

                    <details className={c.drawer}>
                      <summary>
                        <span>Условия и документы</span>
                        <span className={c.drawerMeta}>
                          {i.terms?.agreedAmount ? formatAmount(i.terms.agreedAmount, i.terms.agreedCurrency ?? "RUB") : "Цена не зафиксирована"}
                          {i.docs?.length ? ` · документов: ${i.docs.length}` : ""} ▾
                        </span>
                      </summary>
                      <div className={c.drawerBody}>
                        <form key={`terms-${i.rev ?? 0}`} action={updateDealTermsAction} style={{ display: "grid", gap: 10 }}>
                          <input type="hidden" name="inquiryId" value={i.id} />
                          <div className={c.approve}>
                            <input
                              name="agreedAmount"
                              className={c.niceInput}
                              defaultValue={i.terms?.agreedAmount ?? ""}
                              placeholder="Согласованная цена (цифры)"
                              inputMode="numeric"
                            />
                            <select name="agreedCurrency" className={c.niceSelect} style={{ width: "auto" }} defaultValue={i.terms?.agreedCurrency ?? "RUB"} aria-label="Валюта">
                              {Object.entries(CURRENCIES).map(([k, sym]) => (
                                <option key={k} value={k}>
                                  {k} ({sym})
                                </option>
                              ))}
                            </select>
                            <select name="settlementMethod" className={c.niceSelect} style={{ flex: "1 1 180px" }} defaultValue={i.terms?.settlementMethod ?? ""} aria-label="Способ расчёта">
                              <option value="">Способ расчёта не выбран</option>
                              {Object.entries(SETTLEMENT_METHODS).map(([k, v]) => (
                                <option key={k} value={k}>
                                  {v}
                                </option>
                              ))}
                            </select>
                          </div>
                          <input
                            name="expertiseCostNote"
                            className={c.niceInput}
                            defaultValue={i.terms?.expertiseCostNote ?? ""}
                            placeholder="Оплата экспертизы до осмотра (кто платит и кто возмещает при провале)"
                            maxLength={500}
                          />
                          <input
                            name="settlementNote"
                            className={c.niceInput}
                            defaultValue={i.terms?.settlementNote ?? ""}
                            placeholder="Уточнение по банку / расчёту"
                            maxLength={300}
                          />
                          <div style={{ display: "flex", flexWrap: "wrap", gap: 14, alignItems: "center" }}>
                            <button type="submit" className={c.saveBtn}>
                              Сохранить условия
                            </button>
                            {i.terms && (
                              <span className={s.hint}>
                                Покупатель: {i.terms.buyerConfirmedTermsAt ? "подтвердил" : "ждём"} · Продавец:{" "}
                                {i.terms.sellerConfirmedTermsAt ? "подтвердил" : "ждём"}
                              </span>
                            )}
                          </div>
                        </form>
                        <DealDocsForm inquiryId={i.id} docs={i.docs} />
                      </div>
                    </details>

                    <div className={c.dealFoot}>
                      <span className={s.hint}>{i.stageAt ? `Этап обновлён ${fmtTime(i.stageAt)}` : `Отклик от ${fmtTime(i.createdAt)}`}</span>
                      <Link href={`/club/deals/${i.id}`} style={{ textDecoration: "underline", color: "var(--accent)" }}>
                        Карточка сделки →
                      </Link>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>

          <section className={c.section}>
            <h2 className={c.h2}>
              Активные тихие лоты <span className={c.count}>{activeQuiet.length}</span>
            </h2>
            {activeQuiet.length === 0 && <p className={s.hint}>Активных тихих лотов сейчас нет.</p>}
            <div className={c.cardList}>
              {activeQuiet.map((l) => {
                const author = byId.get(l.authorId);
                const qDeals = openByListing.get(l.id) ?? 0;
                const matches = matchQuietToRequests(l, activeRequests);
                return (
                  <article key={l.id} className={c.card}>
                    <div className={c.cardHead}>
                      <div>
                        <p className={c.name}>
                          <Link href={`/club/item/${l.id}`}>«{l.title}»</Link>
                        </p>
                        <p className={s.hint}>
                          {CATEGORIES[l.category]} · {l.onRequest ? "Цена по запросу" : formatAmount(l.amount, l.currency)} · {l.country}, {l.city} · откликов в работе: {qDeals}
                        </p>
                        <p className={s.hint}>
                          Автор: {author ? `${l.authorPseudonym} (${author.fullName}, ${author.phone})` : l.authorPseudonym}
                        </p>
                        {matches.length > 0 && (
                          <div style={{ marginTop: 10, paddingTop: 8, borderTop: "1px solid var(--line)", display: "grid", gap: 4 }}>
                            <p className={s.hint} style={{ color: "var(--accent)" }}>
                              Подходящие запросы «Ищут в клубе»:
                            </p>
                            {matches.map((m) => {
                              const reqAuthor = byId.get(m.request.authorId);
                              const existingDeal = openInquiries.find(
                                (x) => x.listingId === l.id && x.fromId === m.request.authorId,
                              );
                              return (
                                <div key={m.request.id} style={{ display: "flex", flexWrap: "wrap", gap: "6px 12px", alignItems: "center" }}>
                                  <p className={s.hint}>
                                    <Link href={`/club/item/${m.request.id}`} style={{ textDecoration: "underline", color: "var(--ink)" }}>
                                      «{m.request.title}»
                                    </Link>{" "}
                                    ({m.reasons.join(", ")})
                                    {reqAuthor ? ` · ${reqAuthor.fullName}, ${reqAuthor.phone}` : ""}
                                  </p>
                                  {existingDeal ? (
                                    <Link href={`/club/deals/${existingDeal.id}`} className={s.hint} style={{ color: "var(--accent)", textDecoration: "underline" }}>
                                      Сделка уже в работе →
                                    </Link>
                                  ) : l.authorId !== m.request.authorId ? (
                                    <form action={createQuietDealAction} style={{ display: "inline" }}>
                                      <input type="hidden" name="listingId" value={l.id} />
                                      <input type="hidden" name="requestId" value={m.request.id} />
                                      <button type="submit" className={c.saveBtn}>
                                        Создать сделку
                                      </button>
                                    </form>
                                  ) : null}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                      <ConfirmForm
                        action={withdrawListing}
                        fields={[{ name: "id", value: l.id }]}
                        label="Снять с каталога"
                        confirmText="Снять тихий лот?"
                        className={c.danger}
                      />
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        </>
      )}

      {tab === "people" && (
        <>
          <section className={c.section}>
            <h2 className={c.h2}>Пригласить</h2>
            <InviteForm members={active.map(({ id, pseudonym, fullName, role }) => ({ id, pseudonym, fullName, role }))} />
          </section>

          <section className={c.section}>
            <h2 className={c.h2}>
              Участники <span className={c.count}>{active.length}</span>
            </h2>
            <div className={c.memberList}>
              {active.map((m) => {
                const role = m.role ?? "member";
                const roleLabel = m.blockedAt
                  ? "Заблокирован"
                  : role === "council"
                    ? "Экспертный совет"
                    : role === "expert"
                      ? "Эксперт"
                      : "Участник";
                const badgeClass = m.blockedAt
                  ? c.pillDispute
                  : role === "council"
                    ? c.pillCouncil
                    : role === "expert"
                      ? c.pillExpert
                      : c.pill;
                const keysNum = keyCount.get(m.id) ?? 0;

                return (
                  <article key={m.id} className={[c.memberCard, m.blockedAt ? c.memberBlocked : ""].filter(Boolean).join(" ")}>
                    <div className={c.memberTop}>
                      <div>
                        <div className={c.memberPseudo}>{m.pseudonym}</div>
                        <div className={c.memberFull}>{m.fullName}</div>
                      </div>
                      <span className={badgeClass}>{roleLabel}</span>
                    </div>

                    <div className={c.memberSub}>
                      {m.blockedAt ? `Заблокирован ${fmt(m.blockedAt)}` : `В клубе с ${fmt(m.activatedAt ?? m.createdAt)}`}
                      {m.invitedByName ? ` · Рек.: ${m.invitedByName}` : ""}
                      {closedDealsByMember.has(m.id) ? " · закрытая сделка" : ""}
                      {m.totpEnabledAt ? " · 2FA включена" : ""}
                      {keysNum > 0 ? ` · ключей: ${keysNum}` : ""}
                    </div>

                    <div className={c.memberFoot}>
                      {/* key по роли: после сохранения список пересоздаётся с новым значением, иначе React 19 сбрасывает форму к старому. */}
                      <RoleSelect
                        key={`${m.id}-${role}`}
                        id={m.id}
                        role={role}
                        locked={role === "council" && active.filter((x) => x.role === "council").length <= 1}
                      />
                      {m.id !== me.id && (
                        <div className={c.memberActions}>
                          {(keysNum > 0 || Boolean(m.totpEnabledAt)) && (
                            <ConfirmForm
                              action={resetKeysAction}
                              fields={[{ name: "id", value: m.id }]}
                              label="Сбросить защиту"
                              confirmText="Сбросить ключи и 2FA-код участника?"
                              className={c.danger}
                              title="Если участник потерял телефон и коды: сбрасываются ключи и 2FA, он входит по паролю и настраивает заново"
                              inline
                            />
                          )}
                          <ConfirmForm
                            action={setBlockedAction}
                            fields={[
                              { name: "id", value: m.id },
                              { name: "block", value: m.blockedAt ? "0" : "1" },
                            ]}
                            label={m.blockedAt ? "Разблокировать" : "Заблокировать"}
                            confirmText={m.blockedAt ? "Восстановить доступ?" : "Закрыть доступ и снять лоты?"}
                            className={c.danger}
                            inline
                          />
                        </div>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          </section>

          <section className={c.section}>
            <h2 className={c.h2}>
              Без верификации <span className={c.count}>{waitingKyc.length}</span>
            </h2>
            <p className={s.hint} style={{ marginBottom: 14 }}>
              Зарегистрировались и смотрят витрину, но ещё не отправили верификацию. После неё они появятся в «На рассмотрении».
            </p>
            {waitingKyc.length === 0 && <p className={s.hint}>Таких регистраций сейчас нет.</p>}
            <div className={c.memberList}>
              {waitingKyc.map((m) => (
                <article key={m.id} className={c.memberCard}>
                  <div className={c.memberTop}>
                    <div>
                      <div className={c.memberPseudo}>{m.pseudonym}</div>
                      <div className={c.memberFull}>{m.fullName}</div>
                    </div>
                    <span className={c.pillMuted}>Ожидает верификацию</span>
                  </div>
                  <div className={c.memberSub}>
                    По приглашению «{m.invitedAs}» · {fmtTime(m.createdAt)}
                    {m.invitedByName ? ` · Рек.: ${m.invitedByName}` : ""}
                  </div>
                  <div className={c.memberFoot}>
                    <ConfirmForm
                      action={deleteUnfinishedAction}
                      fields={[{ name: "id", value: m.id }]}
                      label="Удалить регистрацию"
                      confirmText="Удалить анкету?"
                      className={c.danger}
                    />
                  </div>
                </article>
              ))}
            </div>
          </section>

          <section className={c.section}>
            <h2 className={c.h2}>Приглашения</h2>
            {invites.length === 0 && <p className={s.hint}>Приглашений пока нет.</p>}
            <div className={c.memberList}>
              {[...invites].reverse().map((i) => {
                const st = inviteStatus(i);
                return (
                  <article key={i.codeHash} className={c.memberCard}>
                    <div className={c.memberTop}>
                      <div>
                        <div className={c.memberFull}>{i.inviteeName}</div>
                        <div className={c.memberSub}>
                          {i.usedAt
                            ? `Использовано ${fmtTime(i.usedAt)}`
                            : i.revokedAt
                              ? `Отозвано ${fmtTime(i.revokedAt)}`
                              : `Создано ${fmtTime(i.createdAt)}, действует до ${fmt(i.expiresAt)}`}
                          {i.invitedByName ? ` · Рек.: ${i.invitedByName}` : ""}
                        </div>
                      </div>
                      <span className={invitePillClass(st)}>{st}</span>
                    </div>
                    {st === "ждёт" && (
                      <div className={c.memberFoot}>
                        <ConfirmForm
                          action={revokeInviteAction}
                          fields={[{ name: "codeHash", value: i.codeHash }]}
                          label="Отозвать"
                          confirmText="Отозвать ссылку?"
                          className={c.danger}
                        />
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          </section>
        </>
      )}

      {tab === "journal" && (
        <>
          <section className={c.section}>
            <h2 className={c.h2}>Журнал</h2>
            {events.length === 0 && <p className={s.hint}>Событий пока нет.</p>}
            <table className={c.table}>
              <tbody>
                {events.map((e) => (
                  <tr key={e.id}>
                    <td className={c.muted}>{fmtTime(e.at)}</td>
                    <td>{e.text}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <section className={c.section}>
            <h2 className={c.h2}>
              Тестовые лоты <span className={c.count}>{demoActive}</span>
            </h2>
            <p className={s.hint}>Шесть демонстрационных лотов с отметкой «Тестовый», чтобы посмотреть витрину.</p>
            <div style={{ display: "flex", gap: 28, marginTop: 14 }}>
              <form action={createDemoListingsAction}>
                <button type="submit" className={c.danger} style={{ color: "var(--accent)" }}>
                  Создать тестовые лоты
                </button>
              </form>
              {demoActive > 0 && (
                <ConfirmForm
                  action={withdrawDemoListingsAction}
                  fields={[]}
                  label="Снять тестовые"
                  confirmText="Снять все тестовые лоты?"
                  className={c.danger}
                />
              )}
            </div>
          </section>
        </>
      )}
    </>
  );
}
