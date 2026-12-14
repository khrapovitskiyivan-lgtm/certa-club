import { headers } from "next/headers";
import { sessionToken, startSession } from "./session";
import { store, type Member } from "./store";

// Лимиты попыток хранятся в базе: на Vercel много экземпляров, счётчик в памяти обнулялся бы.
function limiter(name: string, max: number, windowMs: number) {
  return {
    hit: (key: string) => store.hitLimit(`${name}:${key}`, max, windowMs, Date.now()),
    reset: (key: string) => store.resetLimit(`${name}:${key}`),
  };
}

export const inviteLimiter = limiter("invite", 10, 15 * 60 * 1000);
// Вход по паролю: по связке почта+IP (чужой адрес не блокирует владельца), общий по почте и по IP.
export const loginLimiter = limiter("login", 5, 15 * 60 * 1000);
export const loginEmailGlobalLimiter = limiter("login_email", 30, 15 * 60 * 1000);
export const loginIpLimiter = limiter("login_ip", 30, 15 * 60 * 1000);
// Общий потолок на ввод кодов приглашения со всех адресов вместе.
// Письма со ссылкой входа: по связке почта+IP и общий лимит на почту.
export const emailLinkLimiter = limiter("email_link", 3, 15 * 60 * 1000);
export const emailLinkGlobalLimiter = limiter("email_link_all", 10, 15 * 60 * 1000);
export const inviteGlobalLimiter = limiter("invite_all", 200, 15 * 60 * 1000);
// Смена пароля: не больше 5 попыток на участника за 15 минут.
export const passwordChangeLimiter = limiter("pw_change", 5, 15 * 60 * 1000);
// Загрузка файлов: не больше 60 на участника за 15 минут.
export const uploadLimiter = limiter("upload", 60, 15 * 60 * 1000);
// Отклики: не больше 20 на участника в час, чтобы не засыпать совет и авторов письмами.
export const inquiryLimiter = limiter("inquiry", 20, 60 * 60 * 1000);
// Рекомендации знакомых: не больше 5 в час на участника.
export const recommendLimiter = limiter("recommend", 5, 60 * 60 * 1000);
// Подтверждение 6-значного кода TOTP или резервного кода: не больше 8 попыток за 15 минут.
export const totpLimiter = limiter("totp", 8, 15 * 60 * 1000);

// X-Forwarded-For задаёт клиент. Доверяем только последней записи, которую добавил наш прокси,
// и только если прокси явно включён (CERTA_TRUST_PROXY=1). Иначе адрес неизвестен (null),
// и лимит по адресу пропускается; лимиты по почте, участнику и общий действуют всегда.
export async function clientIp(): Promise<string | null> {
  if (process.env.CERTA_TRUST_PROXY !== "1") return null;
  const xff = (await headers()).get("x-forwarded-for");
  return xff?.split(",").map((x) => x.trim()).filter(Boolean).pop() ?? null;
}

// Сессия действительна, только если её версия совпадает с текущей и участник не заблокирован.
export async function currentMember(): Promise<Member | null> {
  const t = await sessionToken();
  if (!t) return null;
  const m = await store.getMember(t.id);
  if (!m || m.blockedAt || (m.sessionVersion ?? 0) !== t.ver) return null;
  return m;
}

// Сессия выдана недавно: для действий, которые дают постоянный доступ (новый ключ входа).
export async function freshMember(maxAgeSec = 10 * 60): Promise<Member | null> {
  const t = await sessionToken();
  const m = await currentMember();
  if (!t || !m || Date.now() / 1000 - t.issuedAt > maxAgeSec) return null;
  return m;
}

// Выдать сессию с текущей версией участника. Заблокированному сессия не выдаётся.
// strong: вход подтверждён ключом на устройстве (Face ID, отпечаток), а не паролем или ссылкой из письма.
export async function startMemberSession(memberId: string, strong = false): Promise<boolean> {
  const m = await store.getMember(memberId);
  if (!m || m.blockedAt) return false;
  await startSession(m.id, m.sessionVersion ?? 0, strong);
  return true;
}

// Погасить все сессии участника на всех устройствах.
export async function revokeSessions(m: Member): Promise<number> {
  const ver = (m.sessionVersion ?? 0) + 1;
  await store.updateMember(m.id, { sessionVersion: ver });
  return ver;
}

// Сессия подтверждена ключом на устройстве.
export async function strongSession(): Promise<boolean> {
  return (await sessionToken())?.strong === true;
}

// Проверка прав совета: вызывать в каждом действии и странице совета.
// Совет видит контакты всех участников, поэтому пароля или ссылки из письма мало: нужен вход по ключу.
export async function currentCouncil(): Promise<Member | null> {
  const m = await currentMember();
  return m?.role === "council" && (await strongSession()) ? m : null;
}

// Для страниц совета: куда отправить, если доступа нет. Член совета без входа по ключу идёт на подтверждение.
export async function councilRedirect(): Promise<string> {
  const m = await currentMember();
  if (!m) return "/login";
  return m.role === "council" ? "/council/unlock" : "/club";
}
