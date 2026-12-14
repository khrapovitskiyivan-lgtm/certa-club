import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { EXPERT_FIELDS, displayName, yearsText, type ExpertField } from "@/core/expert";
import { currentMember } from "@/server/auth";
import { store } from "@/server/store";
import { AppHeader } from "../../app-header";
import s from "../../invite/invite.module.css";
import c from "../club.module.css";

export default function ExpertsPage({ searchParams }: PageProps<"/club/experts">) {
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

// Эксперты клуба для участников: только опубликованные с согласия профили, без контактов.
async function Content({ searchParams }: { searchParams: Params }) {
  await connection();
  const me = await currentMember();
  if (!me) redirect("/login");
  const sp = await searchParams;
  const experts = (await store.listExperts()).filter((e) => e.published && e.consentAt);
  const fields = (Object.keys(EXPERT_FIELDS) as ExpertField[]).filter((f) => experts.some((e) => e.field === f));
  const fieldRaw = one(sp.field);
  const activeField = fieldRaw in EXPERT_FIELDS ? (fieldRaw as ExpertField) : "all";
  const visible = activeField === "all" ? experts : experts.filter((e) => e.field === activeField);

  return (
    <>
      <AppHeader me={me} area="club" />

      <section className={c.surfaceCard} style={{ marginBottom: 20 }}>
        <div className={c.cardHead}>
          <h1 className={s.title} style={{ margin: 0 }}>
            Эксперты клуба
          </h1>
          <span className={c.pillAccent}>Связь через куратора</span>
        </div>
        <p className={s.lead} style={{ marginBottom: 0 }}>
          Перед сделкой вещь осматривает независимый эксперт и даёт письменное заключение о подлинности и состоянии. Оплата
          эксперта не зависит ни от вывода, ни от того, состоится ли сделка.
        </p>
        <p className={s.hint}>
          Если для вашей вещи в круге ещё нет профильного специалиста, куратор подберёт эксперта под конкретную сделку.
        </p>
      </section>

      {fields.length > 0 && (
        <div className={c.chipBar} role="group" aria-label="Направления экспертизы">
          <Link href="/club/experts" className={activeField === "all" ? c.chipActive : c.chip}>
            Все ({experts.length})
          </Link>
          {fields.map((f) => {
            const cnt = experts.filter((e) => e.field === f).length;
            return (
              <Link key={f} href={`/club/experts?field=${f}`} className={activeField === f ? c.chipActive : c.chip}>
                {EXPERT_FIELDS[f]} ({cnt})
              </Link>
            );
          })}
        </div>
      )}

      {visible.length === 0 ? (
        <div className={c.surfaceCard}>
          <p className={c.cardMeta}>Круг экспертов формируется. Профили появятся здесь с согласия специалистов.</p>
        </div>
      ) : (
        <div className={c.expertsGrid}>
          {visible.map((e) => (
            <article key={e.id} className={c.surfaceCard}>
              <div className={c.cardHead}>
                <span className={c.pillAccent}>{EXPERT_FIELDS[e.field]}</span>
              </div>
              <h2 className={c.itemTitle} style={{ fontSize: 24 }}>
                {displayName(e)}
              </h2>
              {e.specialization && (
                <p className={c.dealNow} style={{ fontSize: 16, margin: 0 }}>
                  {e.specialization}
                </p>
              )}
              <p className={c.itemText}>{e.credentials}</p>
              <p className={c.cardMeta}>
                {[e.experienceYears !== undefined ? `Стаж ${yearsText(e.experienceYears)}` : "", e.city].filter(Boolean).join(" · ")}
              </p>
            </article>
          ))}
        </div>
      )}
    </>
  );
}
