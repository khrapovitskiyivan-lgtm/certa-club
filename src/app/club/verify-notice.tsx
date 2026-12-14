import Link from "next/link";
import type { Member } from "@/server/store";
import { CuratorContact } from "../curator-contact";
import c from "./club.module.css";

// Закрытый тизер до верификации; размещать и откликаться можно только после подтверждения участия.
export function VerifyNotice({ me, action, next }: { me: Member; action: string; next: string }) {
  if (me.status === "kyc_submitted") {
    return (
      <div className={c.verifyBanner}>
        <span className={c.verifyTitle}>Заявка на рассмотрении</span>
        <p>
          Чтобы {action}, дождитесь подтверждения участия (обычно 1–2 рабочих дня). Сейчас открыт предпросмотр каталога без цен, городов и описаний.
        </p>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "10px 18px", fontSize: 13 }}>
          <Link href={`/club/verify?next=${encodeURIComponent(next)}`} style={{ textDecoration: "underline", color: "var(--accent)" }}>
            Статус заявки →
          </Link>
          <span style={{ color: "var(--ink-2)" }}>
            <CuratorContact />
          </span>
        </div>
      </div>
    );
  }
  return (
    <div className={c.verifyBanner}>
      <span className={c.verifyTitle}>Участие не подтверждено</span>
      <p>
        Сейчас открыт предпросмотр каталога. Чтобы видеть цены, города, описания и {action}, подтвердите личность (один раз, без вопросов о доходах и активах).
      </p>
      <div style={{ display: "flex", flexWrap: "wrap", gap: "10px 18px", fontSize: 13 }}>
        <Link href={`/club/verify?next=${encodeURIComponent(next)}`} style={{ textDecoration: "underline", color: "var(--accent)" }}>
          Пройти верификацию →
        </Link>
        <span style={{ color: "var(--ink-2)" }}>
          <CuratorContact />
        </span>
      </div>
    </div>
  );
}
