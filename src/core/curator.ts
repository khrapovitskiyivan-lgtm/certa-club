// Контакты куратора клуба для сайта и писем.
export const CURATOR_EMAIL = "info@certa-club.ru";

export function curatorTgUrl(): string | null {
  const raw = process.env.NEXT_PUBLIC_CURATOR_TG_URL?.trim();
  if (!raw) return null;
  return raw.startsWith("https://t.me/") ? raw : null;
}

export function curatorSignatureText(): string {
  const tg = curatorTgUrl();
  const lines = ["С уважением,", "куратор клуба Certa"];
  if (tg) lines.push(`Telegram: ${tg}`);
  lines.push(`Почта: ${CURATOR_EMAIL}`);
  return lines.join("\n");
}
