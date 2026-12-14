import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { checkInvite, hashCode, normalizeCode } from "@/core/invites";
import { clientIp, inviteGlobalLimiter, inviteLimiter } from "@/server/auth";
import { logEvent } from "@/server/events";
import { store } from "@/server/store";
import { Onboarding } from "./onboarding";
import s from "../invite.module.css";

// Карточка ссылки-приглашения в мессенджере. Имя приглашённого не показываем: превью видно всем в чате.
export const metadata: Metadata = {
  title: "Приглашение в Certa",
  description: null,
  openGraph: {
    title: "Приглашение в Certa",
    images: [{ url: "/og-v2.png", width: 1200, height: 630, alt: "Certa" }],
  },
};

export default function InvitePage({ params }: PageProps<"/invite/[code]">) {
  return (
    <Suspense fallback={<main className={s.page} />}>
      <InviteContent params={params} />
    </Suspense>
  );
}

// Состояние приглашения читается из хранилища на каждый запрос, не кэшируется.
async function InviteContent({ params }: { params: Promise<{ code: string }> }) {
  await connection();
  const ip = await clientIp();
  if (!(await inviteGlobalLimiter.hit("all")) || (ip && !(await inviteLimiter.hit(ip)))) {
    return (
      <main className={s.page}>
        <div className={s.narrow}>
          <p className={s.mark}>Certa</p>
          <h1 className={s.title}>Слишком много попыток</h1>
          <p className={s.lead}>Попробуйте открыть приглашение немного позже.</p>
          <Link href="/" className={s.back}>
            На главную
          </Link>
        </div>
      </main>
    );
  }
  const { code } = await params;
  const rawCode = decodeURIComponent(code);
  const norm = normalizeCode(rawCode);
  const inv = norm ? await store.getInvite(hashCode(norm)) : undefined;
  const check = checkInvite(inv ? [inv] : [], rawCode, new Date());

  if (!check.ok) {
    return (
      <main className={s.page}>
        <div className={s.narrow}>
          <p className={s.mark}>Certa</p>
          <h1 className={s.title}>Приглашение недействительно</h1>
          <p className={s.lead}>
            {check.reason === "used"
              ? "Вы уже зарегистрировались по этому приглашению. Для входа используйте почту и пароль."
              : check.reason === "expired"
                ? "Срок действия приглашения истёк. Если вы считаете, что это ошибка, обратитесь к тому, кто вас пригласил."
                : check.reason === "revoked"
                  ? "Приглашение отозвано. Если вы считаете, что это ошибка, обратитесь к тому, кто вас пригласил."
                  : "Мы не нашли такого приглашения. Проверьте код или обратитесь к тому, кто вас пригласил."}
          </p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 14, alignItems: "center" }}>
            {check.reason === "used" && (
              <Link href="/login" className={s.submit} style={{ display: "inline-flex", alignItems: "center" }}>
                Войти в клуб
              </Link>
            )}
            <Link href="/" className={s.back}>
              На главную
            </Link>
          </div>
        </div>
      </main>
    );
  }

  await logEvent("invite_opened", `Открыто приглашение «${check.invite.inviteeName}»`);
  return (
    <main className={s.page}>
      <div className={s.narrow}>
        <p className={s.mark}>Certa</p>
        <Onboarding name={check.invite.inviteeName} code={normalizeCode(decodeURIComponent(code))!} />
      </div>
    </main>
  );
}
