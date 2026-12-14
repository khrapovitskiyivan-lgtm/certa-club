import { timingSafeEqual } from "node:crypto";
import { CURATOR_EMAIL } from "@/core/curator";
import { store } from "@/server/store";
import { copyTgMessage, copyTgMessageResult, createForumTopic, sendTgMessage } from "@/server/telegram";

type TgUser = {
  is_bot?: boolean;
  first_name?: string;
  last_name?: string;
  username?: string;
};

type TgMessage = {
  message_id: number;
  message_thread_id?: number;
  chat?: { id: number; type?: string };
  sender_chat?: { id: number };
  from?: TgUser;
  text?: string;
  caption?: string;
  forum_topic_created?: unknown;
  forum_topic_closed?: unknown;
  forum_topic_reopened?: unknown;
  new_chat_members?: unknown;
  left_chat_member?: unknown;
};

type TgUpdate = {
  message?: TgMessage;
  edited_message?: TgMessage;
};

const clientLocks = new Map<string, Promise<unknown>>();

function withClientLock<T>(clientChatId: string, fn: () => Promise<T>): Promise<T> {
  const prev = clientLocks.get(clientChatId) ?? Promise.resolve();
  const run = prev.catch(() => undefined).then(fn);
  const cleanup = run.finally(() => {
    if (clientLocks.get(clientChatId) === cleanup) clientLocks.delete(clientChatId);
  });
  clientLocks.set(clientChatId, cleanup);
  return run;
}

function validSecret(req: Request): boolean {
  const expected = process.env.TELEGRAM_WEBHOOK_SECRET?.trim();
  const actual = req.headers.get("x-telegram-bot-api-secret-token")?.trim();
  if (!expected || !actual) return false;
  const a = Buffer.from(actual);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

function clientLabel(msg: TgMessage, clientChatId: string): string {
  const full = [msg.from?.first_name, msg.from?.last_name].filter(Boolean).join(" ").trim();
  const handle = msg.from?.username ? `@${msg.from.username}` : "";
  if (full && handle) return `${full} (${handle})`;
  return full || handle || `Клиент ${clientChatId}`;
}

function isOtherBot(msg: TgMessage): boolean {
  if (!msg.from?.is_bot) return false;
  // Анонимный администратор супергруппы приходит от GroupAnonymousBot или sender_chat === chat.
  if (msg.from.username === "GroupAnonymousBot") return false;
  if (msg.sender_chat?.id && msg.chat?.id && msg.sender_chat.id === msg.chat.id) return false;
  return true;
}

function isServiceMessage(msg: TgMessage): boolean {
  return Boolean(
    msg.forum_topic_created ||
      msg.forum_topic_closed ||
      msg.forum_topic_reopened ||
      msg.new_chat_members ||
      msg.left_chat_member,
  );
}

export async function POST(req: Request) {
  if (!validSecret(req)) return Response.json({ error: "Запрещено" }, { status: 403 });

  const update = (await req.json().catch(() => null)) as TgUpdate | null;
  const curatorChatId = process.env.TELEGRAM_CURATOR_CHAT_ID?.trim();
  if (!curatorChatId) return Response.json({ ok: true });

  // Обработка отредактированных сообщений.
  const edited = update?.edited_message;
  if (edited && !isOtherBot(edited)) {
    const editedBody = (edited.text ?? edited.caption ?? "").trim();
    if (!editedBody) return Response.json({ ok: true });

    if (edited.chat?.type === "private") {
      const clientChatId = String(edited.chat.id);
      const thread = await store.getTgThreadByClient(clientChatId);
      const label = clientLabel(edited, clientChatId);
      if (thread) {
        await sendTgMessage(curatorChatId, `Отредактировано клиентом:\n${editedBody}`, thread.topicId);
      } else {
        await sendTgMessage(curatorChatId, `Отредактировано (${label}):\n${editedBody}`);
      }
      return Response.json({ ok: true });
    }

    if (String(edited.chat?.id) === curatorChatId && typeof edited.message_thread_id === "number" && !editedBody.startsWith("#")) {
      const thread = await store.getTgThreadByTopic(edited.message_thread_id);
      if (!thread) {
        await sendTgMessage(curatorChatId, "Не удалось найти привязку к клиенту для этой ветки.", edited.message_thread_id);
        return Response.json({ ok: true });
      }
      const ok = await sendTgMessage(thread.clientChatId, `Исправление от куратора:\n${editedBody}`);
      if (!ok) {
        await sendTgMessage(
          curatorChatId,
          "Не удалось доставить исправление клиенту (возможно, он заблокировал бота).",
          edited.message_thread_id,
        );
      }
    }
    return Response.json({ ok: true });
  }

  const msg = update?.message;
  if (!msg || isOtherBot(msg)) return Response.json({ ok: true });

  // Ветка 1: личное обращение клиента в бота -> пересылка в отдельную тему группы кураторов.
  if (msg.chat?.type === "private") {
    const clientChatId = String(msg.chat.id);
    if (msg.text?.trim().startsWith("/start")) {
      await sendTgMessage(
        clientChatId,
        `Здравствуйте. Это официальный канал кураторов клуба Certa.\n\nНапишите ваш вопрос сюда, куратор ответит в этом чате. Также работает почта ${CURATOR_EMAIL}.`,
      );
      return Response.json({ ok: true });
    }

    await withClientLock(clientChatId, async () => {
      const label = clientLabel(msg, clientChatId);
      let thread = await store.getTgThreadByClient(clientChatId);
      if (!thread) {
        const topicId = await createForumTopic(curatorChatId, label.slice(0, 120));
        if (topicId !== null) {
          thread = { clientChatId, topicId, clientLabel: label, createdAt: new Date().toISOString() };
          await store.putTgThread(thread);
          await sendTgMessage(
            curatorChatId,
            `Новый диалог: ${label}\nОтвечайте в этой ветке, сообщение уйдёт клиенту от имени куратора Certa. Заметки для себя начинайте с # — они клиенту не отправляются.`,
            topicId,
          );
        }
      }

      if (thread) {
        const res = await copyTgMessageResult(curatorChatId, clientChatId, msg.message_id, thread.topicId);
        if (!res.ok && res.threadMissing) {
          const freshTopic = await createForumTopic(curatorChatId, label.slice(0, 120));
          if (freshTopic !== null) {
            thread = { clientChatId, topicId: freshTopic, clientLabel: label, createdAt: new Date().toISOString() };
            await store.putTgThread(thread);
            await sendTgMessage(curatorChatId, `Продолжение диалога: ${label}`, freshTopic);
            await copyTgMessage(curatorChatId, clientChatId, msg.message_id, freshTopic);
          } else {
            await sendTgMessage(curatorChatId, `Сообщение от ${label}:`);
            await copyTgMessage(curatorChatId, clientChatId, msg.message_id);
          }
        }
      } else {
        await sendTgMessage(curatorChatId, `Сообщение от ${label}:`);
        await copyTgMessage(curatorChatId, clientChatId, msg.message_id);
      }
    });
    return Response.json({ ok: true });
  }

  // Ветка 2: ответ куратора в теме группы -> отправка клиенту от имени бота.
  if (String(msg.chat?.id) === curatorChatId && typeof msg.message_thread_id === "number") {
    if (isServiceMessage(msg)) return Response.json({ ok: true });
    const bodyText = (msg.text ?? msg.caption ?? "").trimStart();
    if (bodyText.startsWith("#")) return Response.json({ ok: true });

    const thread = await store.getTgThreadByTopic(msg.message_thread_id);
    if (!thread) {
      await sendTgMessage(curatorChatId, "Не удалось найти привязку к клиенту для этой ветки.", msg.message_thread_id);
      return Response.json({ ok: true });
    }
    const ok = await copyTgMessage(thread.clientChatId, curatorChatId, msg.message_id);
    if (!ok) {
      await sendTgMessage(
        curatorChatId,
        "Не удалось доставить ответ клиенту (возможно, он заблокировал бота или произошёл сбой Telegram).",
        msg.message_thread_id,
      );
    }
  }

  return Response.json({ ok: true });
}
