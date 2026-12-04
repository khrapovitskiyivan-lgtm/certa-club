import { Suspense } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { CATEGORIES, formatAmount, visibleTo } from "@/core/listing";
import { displayName, expertsForCategory, yearsText } from "@/core/expert";
import { currentMember, strongSession } from "@/server/auth";
import { store } from "@/server/store";
import { withdrawListing } from "../../actions";
import { ClubHeader } from "../../club-header";
import { InquiryForm } from "./inquiry-form";
import { Gallery } from "./gallery";
import { fileUrl } from "@/core/upload";
import { VerifyNotice } from "../../verify-notice";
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
  const isCouncil = me.role === "council" && (await strongSession());
  if (!l || !visibleTo(l, me.id, isCouncil)) notFound();
  const mine = l.authorId === me.id;
  const experts = expertsForCategory(await store.listExperts(), l.category);
  const isOffer = l.kind === "offer";

  return (
    <>
      <ClubHeader me={me} />
      <BackLink href={isOffer ? "/club" : "/club?tab=requests"} label={isOffer ? "Предложения клуба" : "Ищут в клубе"} />
      <article className={c.item}>
        <span className={c.cardCat}>
          {isOffer ? "Предложение" : "Ищут в клубе"} · {CATEGORIES[l.category]}
        </span>
        <h1 className={c.itemTitle}>{l.title}</h1>
        {l.photos && l.photos.length > 0 && <Gallery photos={l.photos} alt={l.title} />}
        {l.demo && <span className={c.badge}>Тестовый лот</span>}
        {l.quiet && <span className={c.badge}>Тихий лот: виден только вам и совету</span>}
        {l.status === "withdrawn" && <span className={c.badge}>Снято</span>}
        {l.status === "pending" && (
          <p className={s.hint}>На проверке у экспертного совета. Лот появится на витрине после решения, обычно в течение суток.</p>
        )}
        {l.status === "rejected" && <p className={s.formError}>Совет вернул лот на доработку: {l.rejectReason}</p>}
        {mine && l.status !== "withdrawn" && me.status === "active" && (
          <Link href={`/club/item/${l.id}/edit`} className={s.backBtn}>
            {l.status === "rejected" ? "Исправить и отправить снова" : "Исправить"}
          </Link>
        )}
        {l.description && <p className={c.itemText}>{l.description}</p>}

        <dl className={c.dl}>
          <dt>{isOffer ? "Цена" : "Бюджет"}</dt>
          <dd>
            {isOffer
              ? l.onRequest
                ? "По запросу"
                : formatAmount(l.amount, l.currency)
              : l.amount
                ? `до ${formatAmount(l.amount, l.currency)}`
                : "Не указан"}
          </dd>
          <dt>{isOffer ? "Где находится" : "Где удобно получить"}</dt>
          <dd>
            {l.country}, {l.city}
          </dd>
          <dt>{isOffer ? "Продавец" : "Ищет"}</dt>
          <dd>{l.authorPseudonym}</dd>
          <dt>Размещено</dt>
          <dd>{fmt(l.createdAt)}</dd>
        </dl>

        {/* Кто проверит вещь: эксперты клуба по направлению категории, без контактов. */}
        <section className={c.expertNote}>
          <p className={c.cardCat}>Экспертиза</p>
          <p className={c.itemText}>
            Перед сделкой вещь осматривает независимый эксперт и даёт письменное заключение о подлинности и состоянии. Эксперта на сделку назначает
            куратор.
          </p>
          {experts.length > 0 ? (
            experts.slice(0, 3).map((e) => (
              <div key={e.id} className={c.expertMini}>
                <span className={c.expertName}>{displayName(e)}</span>
                <span className={c.cardMeta}>
                  {[e.specialization || e.credentials, e.experienceYears !== undefined ? `стаж ${yearsText(e.experienceYears)}` : ""].filter(Boolean).join(" · ")}
                </span>
              </div>
            ))
          ) : (
            <p className={c.cardMeta}>Профильного специалиста под эту вещь подберёт куратор.</p>
          )}
          <Link href="/club/experts" className={c.cardMeta} style={{ textDecoration: "underline" }}>
            Все эксперты клуба
          </Link>
        </section>

        {(mine || isCouncil) && l.docs && l.docs.length > 0 && (
          <div>
            <p className={c.cardCat}>Документы (видят автор и совет)</p>
            {l.docs.map((d) => (
              <div key={d.key} className={c.docRow}>
                <a href={fileUrl(d.key)} style={{ textDecoration: "underline" }}>
                  {d.name}
                </a>
              </div>
            ))}
          </div>
        )}

        {l.status === "active" && !mine && (me.status === "active" ? <InquiryForm id={l.id} kind={l.kind} /> : <VerifyNotice me={me} action="откликнуться" next={`/club/item/${l.id}`} />)}

        {l.status !== "withdrawn" && (mine || isCouncil) && (
          <form action={withdrawListing}>
            <input type="hidden" name="id" value={l.id} />
            <button type="submit" className={s.backBtn}>
              {mine ? (l.status === "active" ? "Снять с витрины" : "Отозвать лот") : "Снять (совет)"}
            </button>
          </form>
        )}
      </article>
    </>
  );
}
