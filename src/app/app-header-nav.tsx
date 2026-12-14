"use client";

import { useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import h from "./app-header.module.css";

export function AppHeaderNav({
  area,
  pseudonym,
  isCouncil,
  isExpert,
  isActive,
  logoutAction,
}: {
  area: "club" | "council" | "expert";
  pseudonym: string;
  isCouncil: boolean;
  isExpert: boolean;
  isActive: boolean;
  logoutAction: () => Promise<void>;
}) {
  const pathname = usePathname();
  const profileRef = useRef<HTMLDetailsElement>(null);
  const mobileRef = useRef<HTMLDetailsElement>(null);

  const closeMenus = () => {
    profileRef.current?.removeAttribute("open");
    mobileRef.current?.removeAttribute("open");
  };

  const navLinks =
    area === "club" ? (
      <>
        <Link href="/club" className={pathname === "/club" ? h.activeLink : undefined} aria-current={pathname === "/club" ? "page" : undefined} onClick={closeMenus}>
          Витрина
        </Link>
        <Link
          href="/club/lots"
          className={pathname.startsWith("/club/lots") ? h.activeLink : undefined}
          aria-current={pathname.startsWith("/club/lots") ? "page" : undefined}
          onClick={closeMenus}
        >
          Мои лоты
        </Link>
        <Link
          href="/club/deals"
          className={pathname.startsWith("/club/deals") ? h.activeLink : undefined}
          aria-current={pathname.startsWith("/club/deals") ? "page" : undefined}
          onClick={closeMenus}
        >
          Мои сделки
        </Link>
        <Link
          href="/club/experts"
          className={pathname.startsWith("/club/experts") ? h.activeLink : undefined}
          aria-current={pathname.startsWith("/club/experts") ? "page" : undefined}
          onClick={closeMenus}
        >
          Эксперты
        </Link>
        {!isActive && (
          <Link
            href="/club/verify"
            className={pathname.startsWith("/club/verify") ? h.activeLink : undefined}
            aria-current={pathname.startsWith("/club/verify") ? "page" : undefined}
            onClick={closeMenus}
          >
            Верификация
          </Link>
        )}
        {isExpert && (
          <Link href="/expert" onClick={closeMenus}>
            Кабинет эксперта
          </Link>
        )}
        {isCouncil && (
          <Link href="/council" onClick={closeMenus}>
            Кабинет совета
          </Link>
        )}
      </>
    ) : area === "expert" ? (
      <>
        <Link href="/expert" className={pathname === "/expert" ? h.activeLink : undefined} aria-current={pathname === "/expert" ? "page" : undefined} onClick={closeMenus}>
          Кабинет эксперта
        </Link>
        <Link href="/club" onClick={closeMenus}>
          Витрина
        </Link>
        <Link href="/club/deals" onClick={closeMenus}>
          Мои сделки
        </Link>
        <Link href="/club/experts" onClick={closeMenus}>
          Эксперты
        </Link>
        {isCouncil && (
          <Link href="/council" onClick={closeMenus}>
            Кабинет совета
          </Link>
        )}
      </>
    ) : (
      <>
        <Link href="/council" className={pathname === "/council" ? h.activeLink : undefined} aria-current={pathname === "/council" ? "page" : undefined} onClick={closeMenus}>
          Кабинет совета
        </Link>
        <Link href="/club" onClick={closeMenus}>
          Витрина
        </Link>
        <Link
          href="/council/experts"
          className={pathname.startsWith("/council/experts") ? h.activeLink : undefined}
          aria-current={pathname.startsWith("/council/experts") ? "page" : undefined}
          onClick={closeMenus}
        >
          Эксперты
        </Link>
      </>
    );

  return (
    <header className={h.header}>
      <div className={h.bar}>
        <Link href={area === "council" ? "/council" : area === "expert" ? "/expert" : "/club"} className={h.logo}>
          Certa
        </Link>

        <nav className={h.inline} aria-label="Меню">
          {navLinks}
          <details ref={profileRef} className={h.profileMenu}>
            <summary className={h.profileSummary}>
              <span className={h.who}>{pseudonym}</span>
              <span aria-hidden>▾</span>
            </summary>
            <div className={h.profileDrop}>
              {(isCouncil || isExpert) && <span className={h.profileRole}>{isCouncil ? "Участник · совет" : "Участник · эксперт"}</span>}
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

        <details ref={mobileRef} className={h.mobile}>
          <summary>Меню</summary>
          <nav className={h.panel} aria-label="Меню">
            <span className={h.who}>
              {pseudonym}
              {isCouncil ? " · совет" : isExpert ? " · эксперт" : ""}
            </span>
            {navLinks}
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
          </nav>
        </details>
      </div>

      {area === "club" && isActive && pathname === "/club" && (
        <div className={h.actions}>
          <Link href="/club/new?kind=offer" className={h.action}>
            Предложить
          </Link>
          <Link href="/club/new?kind=request" className={h.action}>
            Ищу
          </Link>
        </div>
      )}
      {area === "council" && <p className={h.section}>Экспертный совет</p>}
      {area === "expert" && <p className={h.section}>Кабинет эксперта</p>}
    </header>
  );
}
