// Клиент Telegram Bot API: уведомления в группу кураторов и пересылка сообщений в темы.

type TgResponse<T> = { ok: boolean; result?: T; description?: string };
type TgCallResult<T> = { ok: true; result: T } | { ok: false; status: number; description?: string };

async function tgCall<T>(method: string, body: Record<string, unknown>): Promise<TgCallResult<T>> {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!token) return { ok: false, status: 0, description: "missing_token" };
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(8000),
    });
    const data = (await res.json().catch(() => null)) as TgResponse<T> | null;
    if (!res.ok || !data?.ok || data.result === undefined) {
      const desc = data?.description;
      console.error(`[telegram] ${method}: ${res.status}${desc ? ` (${desc})` : ""}`);
      return { ok: false, status: res.status, description: desc };
    }
    return { ok: true, result: data.result };
  } catch (e) {
    console.error(`[telegram] ${method}: ${e instanceof Error ? e.name : "ошибка"}`);
    return { ok: false, status: 0, description: e instanceof Error ? e.message : "network_error" };
  }
}

export async function sendTgMessage(chatId: string | number, text: string, threadId?: number): Promise<boolean> {
  const safeText = text.length > 4096 ? `${text.slice(0, 4090)}…` : text;
  const body: Record<string, unknown> = { chat_id: chatId, text: safeText };
  if (threadId !== undefined) body.message_thread_id = threadId;
  return (await tgCall<unknown>("sendMessage", body)).ok;
}

export async function createForumTopic(chatId: string | number, name: string): Promise<number | null> {
  const res = await tgCall<{ message_thread_id?: number }>("createForumTopic", {
    chat_id: chatId,
    name: name.slice(0, 128),
  });
  if (!res.ok) return null;
  return typeof res.result?.message_thread_id === "number" ? res.result.message_thread_id : null;
}

export async function copyTgMessageResult(
  toChatId: string | number,
  fromChatId: string | number,
  messageId: number,
  threadId?: number,
): Promise<{ ok: boolean; threadMissing: boolean }> {
  const body: Record<string, unknown> = {
    chat_id: toChatId,
    from_chat_id: fromChatId,
    message_id: messageId,
  };
  if (threadId !== undefined) body.message_thread_id = threadId;
  const r = await tgCall<unknown>("copyMessage", body);
  if (r.ok) return { ok: true, threadMissing: false };
  const threadMissing = r.status === 400 && /thread|topic/i.test(r.description ?? "");
  return { ok: false, threadMissing };
}

export async function copyTgMessage(
  toChatId: string | number,
  fromChatId: string | number,
  messageId: number,
  threadId?: number,
): Promise<boolean> {
  return (await copyTgMessageResult(toChatId, fromChatId, messageId, threadId)).ok;
}

export async function notifyCurators(text: string): Promise<void> {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  const chatId = process.env.TELEGRAM_CURATOR_CHAT_ID?.trim();
  if (!token || !chatId) {
    if (process.env.NODE_ENV !== "production") console.log(`[telegram]\n${text}`);
    return;
  }
  const rawThread = process.env.TELEGRAM_CURATOR_NOTIFY_THREAD_ID?.trim();
  const threadNum = rawThread ? Number(rawThread) : NaN;
  const threadId = Number.isInteger(threadNum) && threadNum > 0 ? threadNum : undefined;
  await sendTgMessage(chatId, text, threadId);
}
