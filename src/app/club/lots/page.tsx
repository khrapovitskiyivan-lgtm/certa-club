import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { lotStatus } from "@/core/deal";
import { CATEGORIES, formatAmount, type Listing } from "@/core/listing";
import { currentMember } from "@/server/auth";
import { store } from "@/server/store";
import { AppHeader } from "../../app-header";
import { ConfirmForm } from "../../confirm-submit";
import { withdrawListing } from "../actions";
import s from "../../invite/invite.module.css";
import c from "../club.module.css";

export default function LotsPage({ searchParams }: PageProps<"/club/lots">) {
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

function price(l: Listing): string {
  if (l.kind === "offer") return l.onRequest ? "Цена по запросу" : formatAmount(l.amount, l.currency);
  return l.amount ? `Бюджет до ${formatAmount(l.amount, l.currency)}` : "Бюджет не указан";
}

function lotBadge(l: Listing): { label: string; cls: string } {
  if (l.status === "rejected") return { label: "Нужна доработка", cls: c.pillDanger };
  if (l.status === "pending") return { label: "На проверке", cls: c.pillMuted };
  if (l.status === "withdrawn") return { label: "Снят", cls: c.pillMuted };
  if (l.quiet) return { label: "Тихий лот", cls: c.pillAmber };
  return { label: "На витрине", cls: c.pillAccent };
}

// Все лоты и запросы автора с их статусом, превью, откликами и быстрыми действиями.
async function Content({ searchParams }: { searchParams: Params }) {
  await connection();
  const me = await currentMember();
  if (!me) redirect("/login");
  const sp = await searchParams;

  const [listings, inquiries] = await Promise.all([store.listListings(), store.listInquiries()]);
  // Свежие первыми: порядок хранилищ (файл и Postgres) не одинаков, поэтому сортируем явно.
  const mine = listings.filter((l) => l.authorId === me.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const counts = {
    all: mine.length,
    active: mine.filter((l) => l.status === "active" && !l.quiet).length,
    quiet: mine.filter((l) => l.status !== "withdrawn" && Boolean(l.quiet)).length,
    attention: mine.filter((l) => l.status === "pending" || l.status === "rejected").length,
    withdrawn: mine.filter((l) => l.status === "withdrawn").length,
  };

  const filterRaw = one(sp.filter);
  const filter =
    filterRaw === "active" || filterRaw === "quiet" || filterRaw === "attention" || filterRaw === "withdrawn" || filterRaw === "all"
      ? filterRaw
      : "all";

  const visible = mine.filter((l) => {
    if (filter === "active") return l.status === "active" && !l.quiet;
    if (filter === "quiet") return l.status !== "withdrawn" && Boolean(l.quiet);
    if (filter === "attention") return l.status === "pending" || l.status === "rejected";
    if (filter === "withdrawn") return l.status === "withdrawn";
    return true;
  });

  return (
    <>
      <AppHeader me={me} area="club" />
      <div className={c.pageHead}>
        <div>
          <h1 className={s.title}>Мои лоты</h1>
          <p className={s.lead} style={{ marginBottom: 0 }}>
            Ваши вещи и запросы: статус проверки, тихие лоты и отклики. Ход сделок смотрите в{" "}
            <Link href="/club/deals" style={{ textDecoration: "underline", color: "var(--accent)" }}>
              «Моих сделках»
            </Link>
            .
          </p>
        </div>
        {me.status === "active" && (
          <Link href="/club/new" className={c.actionBtnPrimary}>
            + Разместить лот
          </Link>
        )}
      </div>

      {mine.length > 0 && (
        <div className={c.chipBar} role="group" aria-label="Фильтр лотов">
          <Link href="/club/lots" className={filter === "all" ? c.chipActive : c.chip}>
            Все ({counts.all})
          </Link>
          {counts.active > 0 && (
            <Link href="/club/lots?filter=active" className={filter === "active" ? c.chipActive : c.chip}>
              На витрине ({counts.active})
            </Link>
          )}
          {counts.quiet > 0 && (
            <Link href="/club/lots?filter=quiet" className={filter === "quiet" ? c.chipActive : c.chip}>
              Тихие ({counts.quiet})
            </Link>
          )}
          {counts.attention > 0 && (
            <Link href="/club/lots?filter=attention" className={filter === "attention" ? c.chipActive : c.chip}>
              На проверке ({counts.attention})
            </Link>
          )}
          {counts.withdrawn > 0 && (
            <Link href="/club/lots?filter=withdrawn" className={filter === "withdrawn" ? c.chipActive : c.chip}>
              Снятые ({counts.withdrawn})
            </Link>
          )}
        </div>
      )}

      {mine.length === 0 ? (
        <div className={c.surfaceCard}>
          <p className={c.cardMeta}>У вас пока нет размещённых вещей или запросов.</p>
          <div className={c.myLotActions}>
            <Link href="/club/new?kind=offer" className={c.actionBtnPrimary}>
              Разместить вещь
            </Link>
            <Link href="/club/new?kind=request" className={c.actionBtn}>
              Оставить запрос
            </Link>
          </div>
        </div>
      ) : visible.length === 0 ? (
        <div className={c.surfaceCard}>
          <p className={c.cardMeta}>Лотов с таким статусом сейчас нет.</p>
          <div>
            <Link href="/club/lots" className={c.actionBtn}>
              Показать все лоты
            </Link>
          </div>
        </div>
      ) : (
        <div className={c.cardStack}>
          {visible.map((l) => {
            const st = lotStatus(l, inquiries.filter((i) => i.listingId === l.id));
            const badge = lotBadge(l);
            const cardCls = [
              c.surfaceCard,
              l.status === "rejected" ? c.surfaceCardDanger : l.status === "pending" ? c.surfaceCardAction : "",
            ]
              .filter(Boolean)
              .join(" ");

            return (
              <article key={l.id} className={cardCls}>
                <div className={c.myLotGrid}>
                  <Link href={`/club/item/${l.id}`} className={c.myLotThumb}>
                    {l.photos?.[0] ? (
                      // eslint-disable-next-line @next/next/no-img-element -- статичные или приватные фото
                      <img src={l.photos[0]} alt="" loading="lazy" />
                    ) : (
                      <span>{CATEGORIES[l.category]}</span>
                    )}
                  </Link>
                  <div style={{ display: "grid", gap: 8, minWidth: 0 }}>
                    <div className={c.cardHead}>
                      <div className={c.pillRow}>
                        <span className={badge.cls}>{badge.label}</span>
                        {l.quiet && l.status !== "active" && l.status !== "withdrawn" && <span className={c.pillAmber}>Тихий лот</span>}
                      </div>
                      <span className={c.cardCat}>
                        {l.kind === "offer" ? "Предложение" : "Ищу"} · {CATEGORIES[l.category]}
                      </span>
                    </div>

                    <h2 className={c.itemTitle} style={{ fontSize: "clamp(20px, 2.8vw, 25px)" }}>
                      <Link href={`/club/item/${l.id}`}>{l.title}</Link>
                    </h2>

                    <p style={{ fontSize: 15, fontWeight: 600 }}>{price(l)}</p>

                    {l.status === "rejected" && l.rejectReason ? (
                      <div className={c.dangerBox}>
                        <span className={c.cardCat} style={{ color: "var(--danger)" }}>
                          Замечание совета
                        </span>
                        <p className={c.itemText}>{l.rejectReason}</p>
                      </div>
                    ) : (
                      <p className={c.cardMeta}>{st.hint}</p>
                    )}

                    <p className={c.cardMeta}>{st.deals}</p>

                    <div className={c.myLotActions}>
                      <Link href={`/club/item/${l.id}`} className={c.actionBtn}>
                        Открыть
                      </Link>
                      {l.status !== "withdrawn" && me.status === "active" && (
                        <Link
                          href={`/club/item/${l.id}/edit`}
                          className={l.status === "rejected" ? c.actionBtnPrimary : c.actionBtn}
                        >
                          {l.status === "rejected" ? "Исправить и отправить" : "Исправить"}
                        </Link>
                      )}
                      {l.status !== "withdrawn" && (
                        <ConfirmForm
                          action={withdrawListing}
                          fields={[{ name: "id", value: l.id }]}
                          label="Снять"
                          confirmText="Снять лот?"
                          className={c.actionBtnDanger}
                          inline
                        />
                      )}
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </>
  );
}
