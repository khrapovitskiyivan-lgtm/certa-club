"use server";

import { redirect } from "next/navigation";
import { hashToken } from "@/core/entry";
import { logEvent } from "@/server/events";
import { hashPassword, MAX_PASSWORD_LEN, verifyPassword } from "@/server/password";
import { currentMember, passwordChangeLimiter, revokeSessions, startMemberSession, strongSession } from "@/server/auth";
import { endSession, clearPending, linkedMemberId, startLinked } from "@/server/session";
import { store } from "@/server/store";

export type AuthState = { error?: string };

// Переход по ссылке из письма («Забыли пароль?»): гасим ссылку и входим.
export async function redeemLoginLink(token: string): Promise<AuthState> {
  const link = await store.consumeLoginLink(hashToken(token), new Date());
  if (!link) return { error: "Ссылка недействительна или устарела. Запросите новую на главной" };
  const m = await store.getMember(link.memberId);
  if (!m) return { error: "Участник не найден" };
  if (!(await startMemberSession(m.id))) return { error: "Доступ закрыт. Свяжитесь с куратором клуба" };
  await startLinked(m.id);
  await logEvent("login", `Вход по ссылке из письма: ${m.pseudonym}`, m.id);
  redirect("/club/password?reset=1");
}

export async function logout(): Promise<void> {
  await endSession();
  redirect("/");
}

export type SetPasswordState = { error?: string; done?: boolean };

// Задать или сменить пароль. Доступно только уже вошедшему участнику.
export async function setPasswordAction(_prev: SetPasswordState, formData: FormData): Promise<SetPasswordState> {
  const m = await currentMember();
  if (!m) return { error: "Войдите заново" };
  if (!(await passwordChangeLimiter.hit(m.id))) return { error: "Слишком много попыток. Попробуйте через 15 минут" };
  const currentPassword = String(formData.get("currentPassword") ?? "");
  if (currentPassword.length > MAX_PASSWORD_LEN) return { error: "Неверный текущий пароль" };
  const canResetWithoutOld = (await linkedMemberId()) === m.id;
  // Смена существующего пароля только с текущим или в течение 10 минут после входа по одноразовой ссылке из письма.
  if (m.passwordHash && !canResetWithoutOld && !(await verifyPassword(currentPassword, m.passwordHash))) {
    return { error: "Неверный текущий пароль" };
  }
  const password = String(formData.get("password") ?? "");
  if (password.length < 8) return { error: "Не короче 8 символов" };
  if (password.length > MAX_PASSWORD_LEN) return { error: "Пароль слишком длинный" };
  if (password !== String(formData.get("passwordConfirm") ?? "")) return { error: "Пароли не совпадают" };
  const wasStrong = await strongSession();
  await store.updateMember(m.id, { passwordHash: await hashPassword(password) });
  await clearPending();
  // Смена пароля гасит сессии на всех других устройствах; это устройство остаётся в клубе.
  await revokeSessions(m);
  await startMemberSession(m.id, wasStrong);
  await logEvent("password_set", `${m.passwordHash ? "Сменён" : "Задан"} пароль, другие сессии закрыты: ${m.pseudonym}`, m.id);
  return { done: true };
}

// «Выйти на всех устройствах»: гасит все сессии участника, включая эту.
export async function logoutEverywhere(): Promise<void> {
  const m = await currentMember();
  if (m) {
    await revokeSessions(m);
    await logEvent("logout_all", `Выход на всех устройствах: ${m.pseudonym}`, m.id);
  }
  await endSession();
  redirect("/");
}
