"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import h from "./app-header.module.css";

function TabIcon({ kind }: { kind: "club" | "lots" | "new" | "deals" | "profile" }) {
  const common = { width: 18, height: 18, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.5 };
  if (kind === "club") {
    return (
      <svg {...common} aria-hidden>
        <rect x="3" y="4" width="7" height="7" />
        <rect x="14" y="4" width="7" height="7" />
        <rect x="3" y="14" width="7" height="7" />
        <rect x="14" y="14" width="7" height="7" />
      </svg>
    );
  }
  if (kind === "lots") {
    return (
      <svg {...common} aria-hidden>
        <rect x="4" y="5" width="16" height="14" />
        <line x1="8" y1="10" x2="16" y2="10" />
        <line x1="8" y1="14" x2="13" y2="14" />
      </svg>
    );
  }
  if (kind === "new") {
    return (
      <svg {...common} aria-hidden>
        <circle cx="12" cy="12" r="9" />
        <line x1="12" y1="8" x2="12" y2="16" />
        <line x1="8" y1="12" x2="16" y2="12" />
      </svg>
    );
  }
  if (kind === "deals") {
    return (
      <svg {...common} aria-hidden>
        <polyline points="17 2 21 6 17 10" />
        <line x1="3" y1="6" x2="21" y2="6" />
        <polyline points="7 22 3 18 7 14" />
        <line x1="21" y1="18" x2="3" y2="18" />
      </svg>
    );
  }
  return (
    <svg {...common} aria-hidden>
      <circle cx="12" cy="8" r="4" />
      <path d="M5 20c1.5-3.5 4.2-5 7-5s5.5 1.5 7 5" />
    </svg>
  );
}

export function AppHeaderNav({
  area,
  pseudonym,
  isCouncil,
  isExpert,
  isActive,
  openDealsCount,
  logoutAction,
}: {
  area: "club" | "council" | "expert";
  pseudonym: string;
  isCouncil: boolean;
  isExpert: boolean;
  isActive: boolean;
  openDealsCount: number;
  logoutAction: () => Promise<void>;
}) {
  const pathname = usePathname();
  const profileRef = useRef<HTMLDetailsElement>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const hasRoles = isCouncil || isExpert;

  useEffect(() => {
    if (!sheetOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSheetOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sheetOpen]);

  const closeMenus = () => {
    profileRef.current?.removeAttribute("open");
    setSheetOpen(false);
  };

  const isClubRoot = pathname === "/club";
  const isLots = pathname.startsWith("/club/lots");
  const isDeals = pathname.startsWith("/club/deals");
  const isExperts = pathname.startsWith("/club/experts");
  const isNew = pathname.startsWith("/club/new");
  const isProfileArea =
    pathname.startsWith("/club/password") ||
    pathname.startsWith("/club/verify") ||
    pathname.startsWith("/club/recommend") ||
    pathname.startsWith("/council") ||
    pathname.startsWith("/expert");

  return (
    <header className={h.header}>
      <div className={h.bar}>
        <div className={h.brandGroup}>
          <Link href={area === "council" ? "/council" : area === "expert" ? "/expert" : "/club"} className={h.logo}>
            Certa
          </Link>
          {hasRoles && (
            <div className={h.roleSwitch} aria-label="Режим работы">
              <Link href="/club" className={area === "club" ? h.roleTabActive : h.roleTab}>
                Клуб
              </Link>
              {(isExpert || isCouncil) && (
                <Link href="/expert" className={area === "expert" ? h.roleTabActive : h.roleTab}>
                  Эксперт
                </Link>
              )}
              {isCouncil && (
                <Link href="/council" className={area === "council" ? h.roleTabActive : h.roleTab}>
                  Совет
                </Link>
              )}
            </div>
          )}
        </div>

        <nav className={h.inline} aria-label="Меню">
          <Link href="/club" className={isClubRoot ? h.activeLink : undefined} aria-current={isClubRoot ? "page" : undefined}>
            Витрина
          </Link>
          <Link href="/club/lots" className={isLots ? h.activeLink : undefined} aria-current={isLots ? "page" : undefined}>
            Мои лоты
          </Link>
          <Link href="/club/deals" className={isDeals ? h.activeLink : undefined} aria-current={isDeals ? "page" : undefined}>
            Мои сделки{openDealsCount > 0 ? ` (${openDealsCount})` : ""}
          </Link>
          <Link href="/club/experts" className={isExperts ? h.activeLink : undefined} aria-current={isExperts ? "page" : undefined}>
            Эксперты
          </Link>
          {!isActive && (
            <Link
              href="/club/verify"
              className={pathname.startsWith("/club/verify") ? h.activeLink : undefined}
              aria-current={pathname.startsWith("/club/verify") ? "page" : undefined}
            >
              Верификация
            </Link>
          )}
          {isActive && !isNew && (
            <Link href="/club/new?kind=offer" className={h.addPill}>
              + Разместить
            </Link>
          )}

          <details ref={profileRef} className={h.profileMenu}>
            <summary className={h.profileSummary}>
              <span className={h.who}>{pseudonym}</span>
              <span aria-hidden>▾</span>
            </summary>
            <div className={h.profileDrop}>
              {hasRoles && <span className={h.profileRole}>{isCouncil ? "Участник · совет" : "Участник · эксперт"}</span>}
              {isActive && (
                <Link href="/club/recommend" onClick={closeMenus}>
                  Рекомендовать
                </Link>
              )}
              <Link href="/club/password" onClick={closeMenus}>
                Пароль и вход
              </Link>
              <form action={logoutAction}>
                <button type="submit" className={h.linkBtn}>
                  Выйти
                </button>
              </form>
            </div>
          </details>
        </nav>

        <div className={h.mobileTop}>
          {isActive && !isNew && (
            <Link href="/club/new?kind=offer" className={h.addPill}>
              + Разместить
            </Link>
          )}
          <button
            type="button"
            className={h.mobileMenuBtn}
            onClick={() => setSheetOpen((v) => !v)}
            aria-expanded={sheetOpen}
            aria-label="Открыть профиль и кабинеты"
          >
            Профиль
          </button>
        </div>
      </div>

      {(isClubRoot || isLots) && isActive && (
        <div className={h.actions}>
          <Link href="/club/new?kind=offer" className={h.action}>
            Разместить вещь
          </Link>
          <Link href="/club/new?kind=request" className={h.action}>
            Оставить запрос
          </Link>
        </div>
      )}

      {area === "council" && (
        <div className={h.subBar}>
          <span>Экспертный совет</span>
          {!pathname.startsWith("/council/experts") && (
            <Link href="/council/experts" className={h.subLink}>
              Реестр экспертов
            </Link>
          )}
        </div>
      )}

      {sheetOpen && (
        <>
          <div className={h.backdrop} onClick={() => setSheetOpen(false)} aria-hidden />
          <div className={h.sheet} role="dialog" aria-label="Меню аккаунта">
            <div className={h.sheetHead}>
              <span className={h.who} style={{ maxWidth: "none" }}>
                {pseudonym}
                {isCouncil ? " · совет" : isExpert ? " · эксперт" : ""}
              </span>
              <button type="button" className={h.mobileMenuBtn} onClick={() => setSheetOpen(false)}>
                Закрыть
              </button>
            </div>

            {hasRoles && (
              <div className={h.sheetRoles}>
                <Link href="/club" className={area === "club" ? h.roleTabActive : h.roleTab} style={{ textAlign: "center" }} onClick={closeMenus}>
                  Клуб
                </Link>
                {(isExpert || isCouncil) && (
                  <Link href="/expert" className={area === "expert" ? h.roleTabActive : h.roleTab} style={{ textAlign: "center" }} onClick={closeMenus}>
                    Эксперт
                  </Link>
                )}
                {isCouncil && (
                  <Link href="/council" className={area === "council" ? h.roleTabActive : h.roleTab} style={{ textAlign: "center" }} onClick={closeMenus}>
                    Совет
                  </Link>
                )}
              </div>
            )}

            <div className={h.sheetLinks}>
              <Link href="/club/experts" className={h.sheetLink} onClick={closeMenus}>
                Эксперты клуба
              </Link>
              {isCouncil && (
                <Link href="/council/experts" className={h.sheetLink} onClick={closeMenus}>
                  Реестр экспертов совета
                </Link>
              )}
              {!isActive && (
                <Link href="/club/verify" className={h.sheetLink} onClick={closeMenus}>
                  Верификация
                </Link>
              )}
              {isActive && (
                <Link href="/club/recommend" className={h.sheetLink} onClick={closeMenus}>
                  Рекомендовать знакомого
                </Link>
              )}
              <Link href="/club/password" className={h.sheetLink} onClick={closeMenus}>
                Пароль и вход
              </Link>
              <form action={logoutAction}>
                <button type="submit" className={h.sheetLink} style={{ background: "none", border: 0, width: "100%", color: "var(--danger)", cursor: "pointer" }}>
                  Выйти
                </button>
              </form>
            </div>
          </div>
        </>
      )}

      <nav className={h.bottomBar} aria-label="Нижняя навигация">
        <Link href="/club" className={isClubRoot ? h.tabItemActive : h.tabItem} onClick={closeMenus}>
          <TabIcon kind="club" />
          <span>Витрина</span>
        </Link>
        <Link href="/club/lots" className={isLots ? h.tabItemActive : h.tabItem} onClick={closeMenus}>
          <TabIcon kind="lots" />
          <span>Мои лоты</span>
        </Link>
        <Link href={isActive ? "/club/new?kind=offer" : "/club/verify"} className={isNew ? h.tabItemActive : h.tabItem} onClick={closeMenus}>
          <TabIcon kind="new" />
          <span>{isActive ? "Разместить" : "Статус"}</span>
        </Link>
        <Link href="/club/deals" className={isDeals ? h.tabItemActive : h.tabItem} onClick={closeMenus}>
          {openDealsCount > 0 && <span className={h.tabDot} aria-hidden />}
          <TabIcon kind="deals" />
          <span>Сделки</span>
        </Link>
        <button type="button" className={isProfileArea || sheetOpen ? h.tabItemActive : h.tabItem} onClick={() => setSheetOpen((v) => !v)}>
          <TabIcon kind="profile" />
          <span>Профиль</span>
        </button>
      </nav>
    </header>
  );
}
