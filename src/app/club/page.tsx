import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { CATEGORIES, formatAmount, specRows, type Category, type Listing } from "@/core/listing";
import { currentMember } from "@/server/auth";
import { store } from "@/server/store";
import { PasskeyOffer } from "../passkey/offer";
import { SetPassword } from "../passkey/set-password";
import { ClubCatalog, type CatalogItem } from "./club-catalog";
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

function toCatalogItem(l: Listing, isVerified: boolean): CatalogItem {
  if (!isVerified) {
    return {
      id: l.id,
      kind: l.kind,
      category: l.category,
      title: l.title,
      photo: l.photos?.[0],
      demo: l.demo,
      createdAt: l.createdAt,
      searchText: `${l.title} ${CATEGORIES[l.category]}`.toLowerCase(),
    };
  }
  const specText = specRows(l.category, l.specs)
    .map((r) => `${r.label} ${r.value}`)
    .join(" ");
  return {
    id: l.id,
    kind: l.kind,
    category: l.category,
    title: l.title,
    photo: l.photos?.[0],
    demo: l.demo,
    createdAt: l.createdAt,
    priceText: price(l),
    sortAmount: !l.onRequest && l.amount !== undefined ? l.amount : undefined,
    country: l.country,
    city: l.city,
    authorPseudonym: l.authorPseudonym,
    searchText: [l.title, CATEGORIES[l.category], l.country, l.city, l.description, specText, l.authorPseudonym]
      .filter(Boolean)
      .join(" ")
      .toLowerCase(),
  };
}

async function ClubContent({ searchParams }: { searchParams: Params }) {
  await connection();
  const m = await currentMember();
  if (!m) redirect("/login");
  const isVerified = m.status === "active";
  const hasKey = isVerified ? (await store.listCredentials(m.id)).length > 0 : true;
  const banner = !isVerified ? (
    <VerifyNotice me={m} action="размещать и откликаться" next="/club" />
  ) : !m.passwordHash ? (
    <SetPassword email={m.email} />
  ) : !hasKey ? (
    <PasskeyOffer />
  ) : null;

  const sp = await searchParams;
  const tab = one(sp.tab) === "requests" ? "request" : "offer";
  const categoryRaw = one(sp.category);
  const category = categoryRaw in CATEGORIES ? (categoryRaw as Category) : "";
  const countryRaw = isVerified ? one(sp.country).trim() : "";

  const listings = await store.listListings();
  const activePublic = listings
    .filter((l) => l.status === "active" && !l.quiet)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const offers = activePublic.filter((l) => l.kind === "offer").map((l) => toCatalogItem(l, isVerified));
  const requests = activePublic.filter((l) => l.kind === "request").map((l) => toCatalogItem(l, isVerified));

  // Свои лоты, которые ещё не на витрине: на проверке или возвращены на доработку.
  const mineInReview = listings.filter((l) => l.authorId === m.id && (l.status === "pending" || l.status === "rejected"));

  return (
    <>
      <ClubHeader me={m} />
      {banner}

      {mineInReview.length > 0 && (
        <div className={`${c.surfaceCard} ${c.surfaceCardAction}`} style={{ marginBottom: 24 }}>
          <div className={c.cardHead}>
            <span className={c.cardCat}>Ваши лоты вне витрины</span>
            <Link href="/club/lots" className={c.cardMeta} style={{ textDecoration: "underline", color: "var(--accent)" }}>
              Все мои лоты →
            </Link>
          </div>
          {mineInReview.map((l) => (
            <Link key={l.id} href={`/club/item/${l.id}`} className={c.docRow}>
              <span>{l.title}</span>
              <span className={l.status === "rejected" ? c.pillDanger : c.pillMuted}>
                {l.status === "pending" ? "На проверке у совета" : "Вернули на доработку"}
              </span>
            </Link>
          ))}
        </div>
      )}

      <ClubCatalog
        offers={offers}
        requests={requests}
        initialTab={tab}
        initialCategory={category}
        initialCountry={countryRaw}
        isVerified={isVerified}
      />
    </>
  );
}
