import { Suspense } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { CATEGORIES, formatAmount, specRows, visibleTo } from "@/core/listing";
import { displayName, expertsForCategory, yearsText } from "@/core/expert";
import { isOpenStage, PARTY_STAGES, stageOf } from "@/core/deal";
import { currentMember, strongSession } from "@/server/auth";
import { store } from "@/server/store";
import { withdrawListing } from "../../actions";
import { ClubHeader } from "../../club-header";
import { InquiryForm } from "./inquiry-form";
import { Gallery } from "./gallery";
import { fileUrl } from "@/core/upload";
import { VerifyNotice } from "../../verify-notice";
import { ConfirmForm } from "@/app/confirm-submit";
import { CuratorContact } from "@/app/curator-contact";
import s from "../../../invite/invite.module.css";
import c from "../../club.module.css";
import { BackLink } from "@/app/back-link";

export default function ItemPage({ params }: PageProps<"/club/item/[id]">) {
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

const fmt = (iso: string) => new Date(iso).toLocaleDateString("ru-RU", { day: "numeric", month: "long", year: "numeric" });

async function Content({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const me = await currentMember();
  if (!me) redirect("/login");
  const { id } = await params;
  const l = await store.getListing(id);
  if (!l) notFound();
  const isCouncil = me.role === "council" && (await strongSession());
  const inquiries = await store.listInquiries();
  const assignedToMe =
    me.role === "expert" &&
    inquiries.some((x) => x.listingId === l.id && x.expertise?.expertMemberId === me.id);
  if (!visibleTo(l, me.id, isCouncil) && !assignedToMe) notFound();
  const mine = l.authorId === me.id;
  const canSeeDetails = me.status === "active" || mine || isCouncil || assignedToMe;
  const existing =
    me.status === "active" && !mine
      ? inquiries.find((x) => x.listingId === l.id && x.fromId === me.id && isOpenStage(stageOf(x)))
      : undefined;
  const experts = expertsForCategory(await store.listExperts(), l.category);
  const isOffer = l.kind === "offer";
  const priceText = isOffer
    ? l.onRequest
      ? "Цена по запросу"
      : formatAmount(l.amount, l.currency)
    : l.amount
      ? `Бюджет до ${formatAmount(l.amount, l.currency)}`
      : "Бюджет не указан";
  const specs = canSeeDetails ? specRows(l.category, l.specs) : [];

  return (
    <>
      <ClubHeader me={me} />
      <BackLink href={isOffer ? "/club" : "/club?tab=requests"} label={isOffer ? "Предложения клуба" : "Ищут в клубе"} />

      <div className={c.twoCol}>
        <div className={c.twoColMain}>
          {l.photos && l.photos.length > 0 && (
            <section className={c.surfaceCard} style={{ padding: 14 }}>
              <Gallery photos={l.photos} alt={l.title} />
            </section>
          )}

          {canSeeDetails && l.description && (
            <section className={c.surfaceCard}>
              <h2 className={c.cardCat}>Описание</h2>
              <p className={c.itemText}>{l.description}</p>
            </section>
          )}

          {canSeeDetails && (
            <section className={c.surfaceCard}>
              <h2 className={c.cardCat}>Детали и характеристики</h2>
              <dl className={c.dl} style={{ borderTop: 0, borderBottom: 0, padding: 0 }}>
                <dt>{isOffer ? "Где находится" : "Где удобно получить"}</dt>
                <dd>
                  {l.country}, {l.city}
                </dd>
                <dt>{isOffer ? "Продавец" : "Ищет"}</dt>
                <dd>{l.authorPseudonym}</dd>
                <dt>Размещено</dt>
                <dd>{fmt(l.createdAt)}</dd>
                {specs.map((row) => (
                  <div key={row.label} style={{ display: "contents" }}>
                    <dt>{row.label}</dt>
                    <dd>{row.value}</dd>
                  </div>
                ))}
              </dl>
            </section>
          )}

          {/* Кто проверит вещь: эксперты клуба по направлению категории, без контактов. */}
          <section className={c.surfaceCard}>
            <h2 className={c.cardCat}>Независимая экспертиза</h2>
            <p className={c.itemText}>
              Перед сделкой вещь осматривает независимый эксперт и даёт письменное заключение о подлинности и состоянии. Эксперта на сделку
              назначает куратор.
            </p>
            {experts.length > 0 ? (
              experts.slice(0, 3).map((e) => (
                <div key={e.id} className={c.expertMini}>
                  <span className={c.expertName}>{displayName(e)}</span>
                  <span className={c.cardMeta}>
                    {[e.specialization || e.credentials, e.experienceYears !== undefined ? `стаж ${yearsText(e.experienceYears)}` : ""]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </div>
              ))
            ) : (
              <p className={c.cardMeta}>Профильного специалиста под эту вещь подберёт куратор.</p>
            )}
            <Link href="/club/experts" className={c.cardMeta} style={{ textDecoration: "underline", color: "var(--accent)" }}>
              Все эксперты клуба →
            </Link>
          </section>

          {(mine || isCouncil || assignedToMe) && l.docs && l.docs.length > 0 && (
            <section className={c.surfaceCard}>
              <h2 className={c.cardCat}>Документы (видят автор, совет и назначенный эксперт)</h2>
              {l.docs.map((d) => (
                <div key={d.key} className={c.docRow}>
                  <a href={fileUrl(d.key)} style={{ textDecoration: "underline", color: "var(--accent)" }}>
                    {d.name}
                  </a>
                </div>
              ))}
            </section>
          )}
        </div>

        <aside className={c.twoColSide}>
          <section className={c.surfaceCard}>
            <div className={c.pillRow}>
              <span className={c.pillAccent}>{isOffer ? "Предложение" : "Ищут в клубе"}</span>
              <span className={c.pillMuted}>{CATEGORIES[l.category]}</span>
              {l.quiet && <span className={c.pillAmber}>Тихий лот</span>}
              {l.demo && <span className={c.pillMuted}>Тестовый</span>}
              {l.status === "withdrawn" && <span className={c.pillMuted}>Снято</span>}
            </div>

            <h1 className={c.itemTitle} style={{ fontSize: "clamp(26px, 3.2vw, 34px)" }}>
              {l.title}
            </h1>

            {canSeeDetails ? (
              <>
                <div className={c.itemPrice}>{priceText}</div>
                <p className={c.cardMeta}>
                  {l.country}, {l.city} · {isOffer ? "Продавец" : "Ищет"}: {l.authorPseudonym}
                </p>
              </>
            ) : (
              <p className={c.teaserNote}>Цена, город, описание и детали вещи откроются после подтверждения участия.</p>
            )}

            {l.quiet && <p className={s.hint}>Закрытый каталог: лот виден только вам, совету и назначенному эксперту.</p>}
            {l.status === "pending" && (
              <p className={s.hint}>На проверке у экспертного совета. Лот появится на витрине после решения, обычно в течение суток.</p>
            )}
            {l.status === "rejected" && (
              <div className={c.dangerBox}>
                <span className={c.cardCat} style={{ color: "var(--danger)" }}>
                  Совет вернул лот на доработку
                </span>
                <p className={c.itemText}>{l.rejectReason}</p>
              </div>
            )}

            {assignedToMe && (
              <div className={c.verifyBanner} style={{ marginBottom: 0 }}>
                <span className={c.verifyTitle}>Вы назначены экспертом по этому лоту</span>
                <Link href="/expert" style={{ textDecoration: "underline", color: "var(--accent)", fontSize: 13 }}>
                  Открыть кабинет эксперта →
                </Link>
              </div>
            )}

            {l.status === "active" &&
              !mine &&
              !assignedToMe &&
              (l.demo ? (
                <p className={c.teaserNote}>Демонстрационный лот для примера оформления витрины. Отклик по нему отправить нельзя.</p>
              ) : me.status !== "active" ? (
                <VerifyNotice me={me} action="откликнуться" next={`/club/item/${l.id}`} />
              ) : existing ? (
                <div className={c.verifyBanner} style={{ marginBottom: 0 }}>
                  <span className={c.verifyTitle}>Вы уже отправили отклик по этому лоту</span>
                  <p>Текущий этап: {PARTY_STAGES[stageOf(existing)].title}.</p>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: "10px 18px", fontSize: 13 }}>
                    <Link href={`/club/deals/${existing.id}`} style={{ textDecoration: "underline", color: "var(--accent)" }}>
                      Открыть вашу сделку →
                    </Link>
                    <span style={{ color: "var(--ink-2)" }}>
                      <CuratorContact />
                    </span>
                  </div>
                </div>
              ) : (
                <InquiryForm id={l.id} kind={l.kind} onRequest={l.onRequest} />
              ))}

            {(mine || isCouncil) && l.status !== "withdrawn" && (
              <div className={c.myLotActions} style={{ paddingTop: 8, borderTop: "1px solid var(--line)" }}>
                {mine && me.status === "active" && (
                  <Link href={`/club/item/${l.id}/edit`} className={l.status === "rejected" ? c.actionBtnPrimary : c.actionBtn}>
                    {l.status === "rejected" ? "Исправить и отправить снова" : "Исправить"}
                  </Link>
                )}
                <ConfirmForm
                  action={withdrawListing}
                  fields={[{ name: "id", value: l.id }]}
                  label={mine ? (l.status === "active" ? "Снять с витрины" : "Отозвать лот") : "Снять (совет)"}
                  confirmText="Лот уйдёт с витрины."
                  className={c.actionBtnDanger}
                  inline
                />
              </div>
            )}
          </section>
        </aside>
      </div>
    </>
  );
}
