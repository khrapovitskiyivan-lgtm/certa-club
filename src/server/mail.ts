// Отправка писем. Основной провайдер Unisender Go (серверы в России): UNISENDER_API_KEY и MAIL_FROM.
// Запасной: Resend (RESEND_API_KEY и MAIL_FROM), при сбое основного или пока Unisender не настроен.
// Иначе: локально письма пишутся в .data/outbox.log, на сервере только в журнал при CERTA_MAIL_LOG=1.
import { randomUUID } from "node:crypto";
import { appendFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { store } from "./store";

const DATA_DIR = process.env.CERTA_DATA_DIR ?? path.join(process.cwd(), ".data");

type SendResult = { ok: boolean; retryable: boolean; reason?: string };

// Запрос к Unisender Go, метод email/send. Хост зависит от дата-центра аккаунта (goapi, go1 или go2).
export function unisenderRequest(to: string, subject: string, text: string, env: Record<string, string | undefined>) {
  return {
    url: `https://${env.UNISENDER_HOST ?? "goapi.unisender.ru"}/ru/transactional/api/v1/email/send.json`,
    headers: { "X-API-KEY": env.UNISENDER_API_KEY ?? "", "Content-Type": "application/json", Accept: "application/json" },
    body: {
      message: {
        recipients: [{ email: to }],
        body: { plaintext: text },
        subject,
        from_email: env.MAIL_FROM ?? "",
        ...(env.MAIL_FROM_NAME ? { from_name: env.MAIL_FROM_NAME } : {}),
        ...(env.MAIL_REPLY_TO ? { reply_to: env.MAIL_REPLY_TO } : {}),
      },
    },
  };
}

async function sendViaUnisender(to: string, subject: string, text: string): Promise<SendResult> {
  try {
    const r = unisenderRequest(to, subject, text, process.env);
    const res = await fetch(r.url, { method: "POST", headers: r.headers, body: JSON.stringify(r.body), signal: AbortSignal.timeout(8000) });
    if (!res.ok) {
      console.error(`[почта] не отправлено: ${res.status}`);
      return { ok: false, retryable: res.status === 429 || res.status >= 500, reason: `HTTP ${res.status}` };
    }
    // Адрес может быть отклонён и при ответе 200: причина приходит в failed_emails.
    const data = (await res.json().catch(() => null)) as { failed_emails?: Record<string, string> } | null;
    const failed = Object.values(data?.failed_emails ?? {});
    if (failed.length) {
      const reason = failed.join(", ");
      console.error(`[почта] адрес отклонён: ${reason}`);
      return { ok: false, retryable: false, reason };
    }
    return { ok: true, retryable: false };
  } catch (e) {
    const reason = e instanceof Error ? e.name : "ошибка";
    console.error(`[почта] не отправлено: ${reason}`);
    return { ok: false, retryable: true, reason };
  }
}

async function sendViaProvider(to: string, subject: string, text: string): Promise<SendResult> {
  // Ошибки не пробрасываем и пишем без содержимого письма: в нём может быть ссылка входа.
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: process.env.MAIL_FROM,
        to: [to],
        subject,
        text,
        // Ответ участника уходит в живой ящик клуба (MAIL_REPLY_TO), а не на адрес отправки.
        ...(process.env.MAIL_REPLY_TO ? { reply_to: process.env.MAIL_REPLY_TO } : {}),
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      console.error(`[почта] не отправлено: ${res.status}`);
      return { ok: false, retryable: res.status === 429 || res.status >= 500, reason: `HTTP ${res.status}` };
    }
    return { ok: true, retryable: false };
  } catch (e) {
    const reason = e instanceof Error ? e.name : "ошибка";
    console.error(`[почта] не отправлено: ${reason}`);
    return { ok: false, retryable: true, reason };
  }
}

async function withRetry(fn: () => Promise<SendResult>): Promise<SendResult> {
  const first = await fn();
  if (first.ok || !first.retryable) return first;
  await new Promise((r) => setTimeout(r, 600));
  return fn();
}

function maskEmail(email: string): string {
  const [u, d] = email.trim().split("@");
  return d ? `${u.slice(0, 2)}***@${d}` : "***";
}

export async function sendMail(to: string, subject: string, text: string): Promise<void> {
  const hasFrom = Boolean(process.env.MAIL_FROM);
  const hasUnisender = Boolean(process.env.UNISENDER_API_KEY && hasFrom);
  const hasResend = Boolean(process.env.RESEND_API_KEY && hasFrom);

  if (hasUnisender || hasResend) {
    let res: SendResult = { ok: false, retryable: false, reason: "не настроен" };
    if (hasUnisender) res = await withRetry(() => sendViaUnisender(to, subject, text));
    if (!res.ok && hasResend) res = await withRetry(() => sendViaProvider(to, subject, text));
    if (!res.ok) {
      try {
        await store.addEvent({
          id: randomUUID(),
          at: new Date().toISOString(),
          type: "mail_failed",
          text: `Сбой отправки письма (${maskEmail(to)}): «${subject.slice(0, 80)}» (${res.reason ?? "ошибка"})`,
        });
      } catch {
        // Не ломаем основной поток при недоступности журнала.
      }
    }
    return;
  }

  const entry = `--- ${new Date().toISOString()}\nКому: ${to}\nТема: ${subject}\n\n${text}\n\n`;
  if (process.env.NODE_ENV === "production") {
    if (process.env.CERTA_MAIL_LOG === "1") console.log(`[почта]\n${entry}`);
    return;
  }
  await mkdir(DATA_DIR, { recursive: true });
  await appendFile(path.join(DATA_DIR, "outbox.log"), entry, "utf8");
  console.log(`[почта] ${to}: ${subject}`);
}
