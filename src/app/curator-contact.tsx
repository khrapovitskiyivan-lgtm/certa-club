import { CURATOR_EMAIL, curatorTgUrl } from "@/core/curator";

export function CuratorContact({ prefix = "Связь с куратором: " }: { prefix?: string }) {
  const tg = curatorTgUrl();
  return (
    <span>
      {prefix}
      {tg && (
        <>
          <a href={tg} target="_blank" rel="noreferrer" style={{ textDecoration: "underline", color: "var(--ink)" }}>
            Telegram-бот кураторов
          </a>
          {" · "}
        </>
      )}
      <a href={`mailto:${CURATOR_EMAIL}`} style={{ textDecoration: "underline", color: "var(--ink)" }}>
        {CURATOR_EMAIL}
      </a>
    </span>
  );
}
