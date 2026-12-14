import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { EXPERTISE_STATUSES } from "@/core/deal";
import { CATEGORIES, specRows } from "@/core/listing";
import { fileUrl } from "@/core/upload";
import { currentMember, strongSession } from "@/server/auth";
import { store } from "@/server/store";
import { AppHeader } from "../app-header";
import { Gallery } from "../club/item/[id]/gallery";
import { CuratorContact } from "../curator-contact";
import { ExpertCase } from "./expert-case";
import s from "../invite/invite.module.css";
import c from "../club/club.module.css";
import cc from "../council/council.module.css";

export default function ExpertPage() {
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
  iso ? new Date(iso).toLocaleString("ru-RU", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Moscow" }) : "";

async function Content() {
  await connection();
  const me = await currentMember();
  if (!me) redirect("/login");
  const isExpert = me.status === "active" && (me.role === "expert" || (me.role === "council" && (await strongSession())));
  if (!isExpert) redirect("/club");

  const assigned = (await store.listInquiries()).filter((i) => i.expertise?.expertMemberId === me.id);
  const listings = await Promise.all(assigned.map((i) => store.getListing(i.listingId)));
  const listingById = new Map(listings.flatMap((l) => (l ? [[l.id, l] as const] : [])));

  const activeCases = assigned.filter((i) => i.expertise && i.expertise.status !== "completed" && i.expertise.status !== "declined");
  const historyCases = assigned.filter((i) => i.expertise && (i.expertise.status === "completed" || i.expertise.status === "declined"));

  return (
    <>
      <AppHeader me={me} area="expert" />
      <h1 className={s.title}>Кабинет эксперта</h1>
      <p className={s.lead}>
        Заявки на экспертизу и фиксация осмотра. Контакты сторон скрыты; по вопросам логистики и согласования пишите куратору.
      </p>

      <section className={cc.section}>
        <h2 className={cc.h2}>
          Заявки в работе <span className={cc.count}>{activeCases.length}</span>
        </h2>
        {activeCases.length === 0 && <p className={s.hint}>Новых назначений сейчас нет.</p>}
        <div className={cc.cardList}>
          {activeCases.map((i) => {
            const ex = i.expertise!;
            const l = listingById.get(i.listingId);
            const specs = l ? specRows(l.category, l.specs) : [];
            const stepLabel = ex.status === "assigned" ? "Шаг 1/3" : ex.status === "accepted" ? "Шаг 2/3" : "Шаг 3/3";
            const pillClass = ex.status === "assigned" ? cc.pillNew : cc.pillStage;
            return (
              <article key={i.id} className={cc.dealCard}>
                <div className={cc.dealHead}>
                  <div className={cc.dealBadges}>
                    <span className={pillClass}>
                      {stepLabel} · {EXPERTISE_STATUSES[ex.status]}
                    </span>
                    {l && <span className={cc.pillMuted}>{CATEGORIES[l.category]}</span>}
                  </div>
                  <span className={s.hint}>назначено {fmt(ex.assignedAt)}</span>
                </div>
                <h3 className={c.itemTitle} style={{ fontSize: 26, marginTop: 4 }}>
                  {i.listingTitle}
                </h3>
                {i.terms?.expertiseCostNote && (
                  <p className={s.hint} style={{ marginTop: 4 }}>
                    Условия оплаты экспертизы: {i.terms.expertiseCostNote}
                  </p>
                )}
                {l && (
                  <>
                    <p className={s.hint} style={{ marginTop: 4 }}>
                      {l.country}, {l.city}
                    </p>
                    {l.photos && l.photos.length > 0 && (
                      <div style={{ marginTop: 12 }}>
                        <Gallery photos={l.photos} alt={i.listingTitle} />
                      </div>
                    )}
                    {l.description && (
                      <p className={c.itemText} style={{ marginTop: 10 }}>
                        {l.description}
                      </p>
                    )}
                    {specs.length > 0 && (
                      <dl className={c.dl} style={{ marginTop: 10 }}>
                        {specs.map((row) => (
                          <div key={row.label} style={{ display: "contents" }}>
                            <dt>{row.label}</dt>
                            <dd>{row.value}</dd>
                          </div>
                        ))}
                      </dl>
                    )}
                    {l.docs && l.docs.length > 0 && (
                      <div style={{ marginTop: 10 }}>
                        <p className={s.hint}>Документы о происхождении:</p>
                        {l.docs.map((d) => (
                          <p key={d.key} className={s.hint}>
                            <a href={fileUrl(d.key)} style={{ textDecoration: "underline", color: "var(--ink)" }}>
                              {d.name}
                            </a>
                          </p>
                        ))}
                      </div>
                    )}
                  </>
                )}
                <ExpertCase inquiryId={i.id} expertise={ex} />
              </article>
            );
          })}
        </div>
      </section>

      {historyCases.length > 0 && (
        <section className={cc.section}>
          <h2 className={cc.h2}>
            История экспертиз <span className={cc.count}>{historyCases.length}</span>
          </h2>
          <div className={cc.cardList}>
            {historyCases.map((i) => {
              const ex = i.expertise!;
              return (
                <article key={i.id} className={cc.card}>
                  <p className={c.cardCat}>
                    {EXPERTISE_STATUSES[ex.status]} · {fmt(ex.completedAt ?? ex.respondedAt ?? ex.assignedAt)}
                  </p>
                  <p className={cc.name}>{i.listingTitle}</p>
                  <ExpertCase inquiryId={i.id} expertise={ex} />
                </article>
              );
            })}
          </div>
        </section>
      )}

      <p className={s.hint}>
        <CuratorContact />
      </p>
    </>
  );
}
