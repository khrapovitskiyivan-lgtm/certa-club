import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { CATEGORIES, formatAmount, visibleTo, type Category, type Listing } from "@/core/listing";
import { currentMember, strongSession } from "@/server/auth";
import { store } from "@/server/store";
import { PasskeyOffer } from "../passkey/offer";
import { SetPassword } from "../passkey/set-password";
import { ClubHeader } from "./club-header";
import s from "../invite/invite.module.css";
import { VerifyNotice } from "./verify-notice";
import c from "./club.module.css";

export default function ClubPage({ searchParams }: PageProps<"/club">) {
  return (
    <main className={s.page}>
      <div className={c.wide}>
        <Suspense fallback={null}>
          <ClubContent searchParams={searchParams} />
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

async function ClubContent({ searchParams }: { searchParams: Params }) {
  await connection();
  const m = await currentMember();
  if (!m) redirect("/login");
  const isVerified = m.status === "active";
  const hasKey = isVerified ? (await store.listCredentials(m.id)).length > 0 : true;
  const banners = (
    <>
      {!m.passwordHash && <SetPassword email={m.email} />}
      {!hasKey && <PasskeyOffer />}
      {!isVerified && <VerifyNotice me={m} action="размещать и откликаться" next="/club" />}
    </>
  );

  const sp = await searchParams;
  const tab = one(sp.tab) === "requests" ? "request" : "offer";
  const category = one(sp.category) as Category | "";
  const countryRaw = isVerified ? one(sp.country).trim() : "";
  const country = countryRaw.toLowerCase();
  const isCouncil = (m.role === "council" && (await strongSession()));

  const listings = await store.listListings();
  const all = listings.filter((l) => l.kind === tab && l.status === "active" && visibleTo(l, m.id, isCouncil));
  const countries = Array.from(new Set(all.map((l) => l.country).filter(Boolean))).sort((a, b) => a.localeCompare(b, "ru"));
  // Свои лоты, которые ещё не на витрине: на проверке или возвращены на доработку.
  const mineInReview = listings.filter((l) => l.authorId === m.id && (l.status === "pending" || l.status === "rejected"));
  const items = all.filter(
    (l) => (!category || l.category === category) && (!country || l.country.toLowerCase() === country),
  );
  const hasFilters = Boolean(category || countryRaw);

  return (
    <>
      <ClubHeader me={m} />
      {banners}

      {mineInReview.length > 0 && (
        <div className={c.review}>
          <p className={c.cardCat}>
            Ваши лоты вне витрины · <Link href="/club/lots">все мои лоты</Link>
          </p>
          {mineInReview.map((l) => (
            <Link key={l.id} href={`/club/item/${l.id}`} className={c.docRow}>
              <span>{l.title}</span>
              <span className={c.cardMeta}>{l.status === "pending" ? "На проверке у совета" : "Вернули на доработку"}</span>
            </Link>
          ))}
        </div>
      )}

      <div className={c.tabs}>
        <Link href="/club" className={tab === "offer" ? c.tabActive : c.tab}>
          Предложения клуба
        </Link>
        <Link href="/club?tab=requests" className={tab === "request" ? c.tabActive : c.tab}>
          Ищут в клубе
        </Link>
      </div>

      <form className={c.filters} method="get">
        {tab === "request" && <input type="hidden" name="tab" value="requests" />}
        <select name="category" defaultValue={category} aria-label="Категория">
          <option value="">Все категории</option>
          {Object.entries(CATEGORIES).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        {isVerified && (
          <select name="country" defaultValue={countryRaw} aria-label="Страна">
            <option value="">Все страны</option>
            {countries.map((cn) => (
              <option key={cn} value={cn}>
                {cn}
              </option>
            ))}
          </select>
        )}
        <button type="submit" className={c.filterBtn}>
          Применить
        </button>
        {hasFilters && (
          <Link href={tab === "request" ? "/club?tab=requests" : "/club"} className={c.filterReset}>
            Сбросить
          </Link>
        )}
      </form>

      {items.length === 0 ? (
        <div className={c.empty}>
          <p>
            {all.length === 0
              ? tab === "offer"
                ? "Предложений в клубе пока нет."
                : "Запросов в клубе пока нет."
              : "По выбранным условиям ничего не нашлось."}
          </p>
          <div className={c.emptyActions}>
            {hasFilters && (
              <Link href={tab === "request" ? "/club?tab=requests" : "/club"} style={{ textDecoration: "underline", color: "var(--accent)" }}>
                Сбросить фильтр
              </Link>
            )}
            {isVerified && (
              <Link
                href={tab === "offer" ? "/club/new?kind=offer" : "/club/new?kind=request"}
                style={{ textDecoration: "underline", color: "var(--ink)" }}
              >
                {tab === "offer" ? "Разместить вещь →" : "Создать запрос →"}
              </Link>
            )}
          </div>
        </div>
      ) : (
        <div className={c.grid}>
          {items.map((l) => (
            <Link key={l.id} href={`/club/item/${l.id}`} className={c.card}>
              {l.photos?.[0] && (
                // eslint-disable-next-line @next/next/no-img-element -- статичные SVG, оптимизация не нужна
                <img src={l.photos[0]} alt="" className={c.photo} />
              )}
              <span className={c.cardCat}>{CATEGORIES[l.category]}</span>
              <span className={c.cardTitle}>{l.title}</span>
              {isVerified ? (
                <>
                  <span className={c.price}>{price(l)}</span>
                  <span className={c.cardMeta}>
                    {l.country}, {l.city} · {l.authorPseudonym}
                  </span>
                </>
              ) : (
                <span className={c.teaserNote}>Цена, город и детали доступны после подтверждения участия</span>
              )}
              {l.quiet && <span className={c.badge}>Тихий лот</span>}
              {l.demo && <span className={c.badge}>Тестовый</span>}
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
