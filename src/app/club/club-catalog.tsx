"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { CATEGORIES, type Category } from "@/core/listing";
import c from "./club.module.css";

export type CatalogItem = {
  id: string;
  kind: "offer" | "request";
  category: Category;
  title: string;
  photo?: string;
  demo?: boolean;
  createdAt: string;
  priceText?: string;
  sortAmount?: number;
  country?: string;
  city?: string;
  authorPseudonym?: string;
  searchText: string;
};

type SortMode = "new" | "asc" | "desc";

export function ClubCatalog({
  offers,
  requests,
  initialTab,
  initialCategory,
  initialCountry,
  isVerified,
}: {
  offers: CatalogItem[];
  requests: CatalogItem[];
  initialTab: "offer" | "request";
  initialCategory: Category | "";
  initialCountry: string;
  isVerified: boolean;
}) {
  const [tab, setTab] = useState<"offer" | "request">(initialTab);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<Category | "">(initialCategory);
  const [country, setCountry] = useState(initialCountry);
  const [sort, setSort] = useState<SortMode>("new");

  const activeList = tab === "offer" ? offers : requests;

  const countries = useMemo(
    () =>
      isVerified
        ? Array.from(new Set(activeList.map((item) => item.country).filter((x): x is string => Boolean(x)))).sort((a, b) =>
            a.localeCompare(b, "ru"),
          )
        : [],
    [activeList, isVerified],
  );

  const categoryCounts = useMemo(() => {
    const map = new Map<Category, number>();
    for (const item of activeList) {
      map.set(item.category, (map.get(item.category) ?? 0) + 1);
    }
    return map;
  }, [activeList]);

  const effectiveCountry = countries.some((cn) => cn.toLowerCase() === country.toLowerCase()) ? country : "";

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const cnLower = effectiveCountry.trim().toLowerCase();
    const list = activeList.filter((item) => {
      if (category && item.category !== category) return false;
      if (cnLower && (item.country ?? "").toLowerCase() !== cnLower) return false;
      if (q && !item.searchText.includes(q)) return false;
      return true;
    });
    if (!isVerified || sort === "new") return list;
    return [...list].sort((a, b) => {
      const av = a.sortAmount;
      const bv = b.sortAmount;
      if (av === undefined && bv === undefined) return 0;
      if (av === undefined) return 1;
      if (bv === undefined) return -1;
      return sort === "asc" ? av - bv : bv - av;
    });
  }, [activeList, category, effectiveCountry, isVerified, query, sort]);

  const hasFilters = Boolean(query.trim() || category || effectiveCountry || (isVerified && sort !== "new"));

  function resetFilters() {
    setQuery("");
    setCategory("");
    setCountry("");
    setSort("new");
  }

  return (
    <>
      <div className={c.tabs} role="tablist" aria-label="Раздел витрины">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "offer"}
          className={tab === "offer" ? c.tabActive : c.tab}
          style={{ background: "none", borderTop: 0, borderLeft: 0, borderRight: 0, cursor: "pointer" }}
          onClick={() => setTab("offer")}
        >
          Предложения клуба
          <span className={c.tabCount}>{offers.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "request"}
          className={tab === "request" ? c.tabActive : c.tab}
          style={{ background: "none", borderTop: 0, borderLeft: 0, borderRight: 0, cursor: "pointer" }}
          onClick={() => setTab("request")}
        >
          Ищут в клубе
          <span className={c.tabCount}>{requests.length}</span>
        </button>
      </div>

      <div className={c.searchRow}>
        <input
          type="search"
          className={c.searchInput}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={isVerified ? "Поиск по названию, городу, описанию..." : "Поиск по названию или категории..."}
          aria-label="Поиск по витрине"
        />
        {isVerified && countries.length > 0 && (
          <select
            className={c.filterSelect}
            value={effectiveCountry}
            onChange={(e) => setCountry(e.target.value)}
            aria-label="Страна"
          >
            <option value="">Все страны</option>
            {countries.map((cn) => (
              <option key={cn} value={cn}>
                {cn}
              </option>
            ))}
          </select>
        )}
        {isVerified && (
          <select className={c.filterSelect} value={sort} onChange={(e) => setSort(e.target.value as SortMode)} aria-label="Сортировка">
            <option value="new">Сначала новые</option>
            <option value="asc">Сначала дешевле</option>
            <option value="desc">Сначала дороже</option>
          </select>
        )}
      </div>

      <div className={c.chipBar} role="group" aria-label="Категории">
        <button type="button" className={category === "" ? c.chipActive : c.chip} onClick={() => setCategory("")}>
          Все ({activeList.length})
        </button>
        {(Object.entries(CATEGORIES) as [Category, string][]).map(([key, label]) => {
          const count = categoryCounts.get(key) ?? 0;
          return (
            <button
              key={key}
              type="button"
              className={category === key ? c.chipActive : c.chip}
              onClick={() => setCategory(category === key ? "" : key)}
            >
              {label}
              {count > 0 ? ` (${count})` : ""}
            </button>
          );
        })}
      </div>

      {hasFilters && (
        <div className={c.catalogMeta}>
          <span>
            Показано {filtered.length} из {activeList.length}
          </span>
          <button type="button" className={c.filterReset} style={{ background: "none", border: 0, cursor: "pointer" }} onClick={resetFilters}>
            Сбросить фильтры
          </button>
        </div>
      )}

      {filtered.length === 0 ? (
        <div className={c.empty}>
          <p>
            {activeList.length === 0
              ? tab === "offer"
                ? "Предложений в клубе пока нет."
                : "Запросов в клубе пока нет."
              : "По выбранным условиям ничего не нашлось."}
          </p>
          <div className={c.emptyActions}>
            {hasFilters && (
              <button
                type="button"
                onClick={resetFilters}
                style={{ background: "none", border: 0, padding: 0, cursor: "pointer", textDecoration: "underline", color: "var(--accent)", font: "inherit" }}
              >
                Сбросить фильтры
              </button>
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
          {filtered.map((item) => (
            <Link key={item.id} href={`/club/item/${item.id}`} className={c.catalogCard}>
              <div className={c.catalogMedia}>
                {item.photo ? (
                  // eslint-disable-next-line @next/next/no-img-element -- статичные SVG или приватные фото через /api/file
                  <img src={item.photo} alt="" loading="lazy" />
                ) : (
                  <div className={c.catalogPlaceholder}>{CATEGORIES[item.category]}</div>
                )}
              </div>
              <div className={c.catalogBody}>
                <div className={c.catalogTop}>
                  <span className={c.cardCat}>{CATEGORIES[item.category]}</span>
                  {isVerified && item.city && <span className={c.cardMeta}>{item.city}</span>}
                </div>
                <span className={c.cardTitle}>{item.title}</span>
                {isVerified ? (
                  <>
                    <span className={c.catalogPrice}>{item.priceText}</span>
                    <span className={c.cardMeta}>
                      {[item.country, item.authorPseudonym].filter(Boolean).join(" · ")}
                    </span>
                  </>
                ) : (
                  <span className={c.teaserNote}>Цена, город и детали доступны после подтверждения участия</span>
                )}
                {item.demo && <span className={c.badge}>Тестовый</span>}
              </div>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
