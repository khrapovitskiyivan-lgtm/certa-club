"use server";

import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { createLoginLink, classifyEntry, LINK_TTL_MIN } from "@/core/entry";
import { checkInvite, hashCode, normalizeCode } from "@/core/invites";
import { validateRegistration, type FieldErrors } from "@/core/registration";
import { validateVerification, type VerificationErrors } from "@/core/verification";
import {
  clientIp,
  currentMember,
  emailLinkGlobalLimiter,
  emailLinkLimiter,
  inviteGlobalLimiter,
  inviteLimiter,
  loginEmailGlobalLimiter,
  loginIpLimiter,
  loginLimiter,
  startMemberSession,
} from "@/server/auth";
import { logEvent } from "@/server/events";
import { DUMMY_HASH, hashPassword, MAX_PASSWORD_LEN, verifyPassword } from "@/server/password";
import { safeNext } from "@/core/next-path";
import { curatorSignatureText } from "@/core/curator";
import { sendMail } from "@/server/mail";
import { notifyCurators } from "@/server/telegram";
import { store } from "@/server/store";
import { baseUrl } from "@/server/base-url";

export type CodeState = { error?: string; notice?: string; email?: string };

const LINK_SENT = "Если вы участник клуба, ссылка для входа отправлена на вашу почту";
// Минимальное время ответа на ввод почты: по задержке нельзя понять, есть ли такой участник.
const EMAIL_MIN_MS = 900;

// Вход по приглашению или почте с паролем.
export async function enterCode(_prev: CodeState, formData: FormData): Promise<CodeState> {
  const raw = String(formData.get("code") ?? "");
  const source = String(formData.get("source") ?? "");
  if (!raw.trim()) {
    return {
      error:
        source === "login"
          ? "Введите почту, указанную при регистрации"
          : source === "invite"
            ? "Введите код приглашения"
            : "Введите код приглашения или почту",
    };
  }
  const entry = classifyEntry(raw);
  const now = Date.now();
  const ip = await clientIp();
  if (source === "login" && entry.kind !== "email") {
    return { error: "Проверьте адрес почты", email: raw.trim() };
  }
  if (source === "invite" && entry.kind !== "code") {
    return { error: "Проверьте код приглашения" };
  }
  if (entry.kind === "invalid") return { error: "Проверьте код приглашения или почту" };

  // Общий потолок только на коды приглашения: перебор кодов не должен закрывать вход по паролю.
  if (entry.kind === "code") {
    if (!(await inviteGlobalLimiter.hit("all")) || (ip && !(await inviteLimiter.hit(ip)))) {
      return { error: "Слишком много попыток. Попробуйте позже" };
    }
    const inv = await store.getInvite(hashCode(entry.code));
    const r = checkInvite(inv ? [inv] : [], entry.code, new Date());
    if (!r.ok) return { error: "Приглашение не найдено или уже недействительно" };
    redirect(`/invite/${entry.code}`);
  }

  // Почта и пароль: обычный вход. Ошибка одна и та же, есть такой участник или нет.
  if (formData.get("intent") !== "link") {
    const email = entry.email;
    const password = String(formData.get("password") ?? "");
    if (!password) return { error: "Введите пароль", email };
    if (password.length > MAX_PASSWORD_LEN) return { error: "Неверная почта или пароль", email };
    const emailKey = ip ? `${email}:${ip}` : email;
    if (!(await loginLimiter.hit(emailKey)) || !(await loginEmailGlobalLimiter.hit(email)) || (ip && !(await loginIpLimiter.hit(ip)))) {
      return { error: "Слишком много попыток. Попробуйте через 15 минут", email };
    }
    const m = await store.findByEmail(email);
    // Хеш проверяем всегда, чтобы время ответа не выдавало, существует ли почта.
    const ok = await verifyPassword(password, m?.passwordHash ?? DUMMY_HASH);
    // Заблокированному отвечаем так же, как на неверный пароль.
    if (!m || !ok || m.blockedAt) return { error: "Неверная почта или пароль", email };
    await loginLimiter.reset(emailKey);
    await logEvent("login", `Вход по паролю: ${m.pseudonym}`, m.id);
    await startMemberSession(m.id);
    redirect(m.role === "council" ? "/council" : "/club");
  }

  // «Забыли пароль?»: ответ одинаковый всегда, письмо уходит только настоящему участнику.
  // Поиск участника и отправка письма идут после ответа (after): время ответа не зависит
  // от того, есть ли такая почта в клубе и как быстро отвечает почтовый сервис.
  const linkKey = ip ? `${entry.email}:${ip}` : entry.email;
  if ((await emailLinkLimiter.hit(linkKey)) && (await emailLinkGlobalLimiter.hit(entry.email))) {
    const email = entry.email;
    after(async () => {
      const m = await store.findByEmail(email);
      if (!m) return;
      await logEvent("login_link", `Запрошена ссылка входа: ${m.pseudonym}`, m.id);
      const { token, link } = createLoginLink(m.id, new Date());
      await store.addLoginLink(link);
      const base = baseUrl();
      await sendMail(
        m.email,
        "Вход в Certa",
        `Здравствуйте.

Ссылка для входа в клуб: ${base}/login/link/${token}
` +
          `Она действует ${LINK_TTL_MIN} минут и только один раз.

` +
          "Вход в Certa всегда начинается с главной страницы и вашей почты. Других ссылок на вход клуб не присылает.",
      );
    });
  }
  const left = EMAIL_MIN_MS - (Date.now() - now);
  if (left > 0) await new Promise((r) => setTimeout(r, left));
  return { notice: LINK_SENT, email: entry.email };
}

export type RegisterState = { errors?: FieldErrors; formError?: string; values?: Record<string, string> };

export async function register(code: string, _prev: RegisterState, formData: FormData): Promise<RegisterState> {
  const raw = Object.fromEntries(formData) as Record<string, string>;
  // Пароли не возвращаем в форму.
  const values = { ...raw };
  delete values.password;
  delete values.passwordConfirm;

  const ip = await clientIp();
  if (!(await inviteGlobalLimiter.hit("all")) || (ip && !(await inviteLimiter.hit(ip)))) {
    return { formError: "Слишком много попыток. Попробуйте позже", values };
  }

  const now = new Date();
  const norm = normalizeCode(code);
  const inv = norm ? await store.getInvite(hashCode(norm)) : undefined;
  const check = checkInvite(inv ? [inv] : [], code, now);
  if (!check.ok) return { formError: "Приглашение недействительно", values };

  const v = validateRegistration(raw);
  if (!v.ok) return { errors: v.errors, values };

  const d = v.data;
  const memberId = randomUUID();
  const result = await store.redeem(
    hashCode(normalizeCode(code)!),
    {
      id: memberId,
      fullName: d.fullName,
      pseudonym: d.pseudonym,
      email: d.email,
      phone: d.phone,
      city: d.city,
      occupation: d.occupation,
      about: d.about,
      passwordHash: await hashPassword(d.password),
      invitedAs: check.invite.inviteeName,
      invitedByMemberId: check.invite.invitedByMemberId,
      invitedByName: check.invite.invitedByName,
      // Первый член совета входит сразу; проверку остальных проводит уже совет.
      status: check.invite.council ? "active" : "awaiting_kyc",
      ...(check.invite.council ? { role: "council" as const, activatedAt: now.toISOString() } : {}),
      createdAt: now.toISOString(),
    },
    now,
  );
  if (result === "unavailable") return { formError: "Приглашение уже использовано", values };
  if (result === "email_taken") return { errors: { email: "Этот адрес уже зарегистрирован" }, values };
  if (result === "pseudonym_taken") return { errors: { pseudonym: "Этот псевдоним уже занят" }, values };
  // Следующий шаг: ключ входа (Face ID). Полная сессия появится только после него.
  await logEvent("registered", `Регистрация: ${d.pseudonym} по приглашению «${check.invite.inviteeName}»`, memberId);
  // Пароль задан: это полноценный вход. Face ID предложим позже, в обычном браузере.
  await startMemberSession(memberId);
  redirect(check.invite.council ? "/council" : "/club");
}

export type VerifyState = { errors?: VerificationErrors; formError?: string; values?: Record<string, string> };

export async function submitVerification(_prev: VerifyState, formData: FormData): Promise<VerifyState> {
  const values = Object.fromEntries(formData) as Record<string, string>;
  const id = (await currentMember())?.id;
  if (!id) return { formError: "Сессия истекла. Обратитесь к куратору клуба.", values };

  const v = validateVerification(values);
  if (!v.ok) return { errors: v.errors, values };

  const submittedAt = new Date().toISOString();
  const ok = await store.submitVerification(
    id,
    v.data.method === "self"
      ? { method: "self", submittedAt }
      : { ...v.data, submittedAt },
  );
  if (!ok) return { formError: "Не удалось сохранить. Обратитесь к куратору клуба.", values };
  const methodText = v.data.method === "self" ? "лично" : "через агента";
  await logEvent("verification", `Отправлена верификация: ${methodText}`, id);
  after(async () => {
    const base = baseUrl();
    const member = await store.getMember(id);
    const label = member?.pseudonym ?? "участник";
    const council = await store.listCouncilMembers();
    for (const c of council) {
      await sendMail(
        c.email,
        "Новая заявка на верификацию",
        `Здравствуйте.\n\nПоступила заявка на подтверждение участия: ${label} (${methodText}).\n\nКабинет совета: ${base}/council\n\n${curatorSignatureText()}`,
      );
    }
    await notifyCurators(`Новая заявка на верификацию: ${label} (${methodText}).\nКабинет совета: ${base}/council`);
  });
  redirect(`/club/verify?next=${encodeURIComponent(safeNext(values.next))}`);
}
