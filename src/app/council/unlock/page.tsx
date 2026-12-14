import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { formatTotpSecret, otpauthUri } from "@/core/totp";
import { currentMember, freshMember, strongSession } from "@/server/auth";
import { store } from "@/server/store";
import { decryptTotpSecret, renderQrSvg } from "@/server/totp-crypto";
import { logout } from "../../auth-actions";
import { BackLink } from "../../back-link";
import { TotpSetupClient, TotpVerifyClient } from "./unlock-client";
import type { InitTotpState } from "./actions";
import s from "../../invite/invite.module.css";

// Вход в кабинет совета: контакты всех участников и тихие лоты защищены вторым фактором на 30 дней.
export default function UnlockPage() {
  return (
    <main className={s.page}>
      <div className={s.narrow}>
        <Suspense fallback={null}>
          <Content />
        </Suspense>
      </div>
    </main>
  );
}

async function Content() {
  await connection();
  const me = await currentMember();
  if (!me) redirect("/login");
  if (me.role !== "council") redirect("/club");
  if (await strongSession()) redirect("/council");

  const hasTotp = Boolean(me.totpSecretEnc);
  const fresh = Boolean(await freshMember());
  const keys = (await store.listCredentials(me.id)).length;

  let initialSetup: InitTotpState | undefined;
  if (!hasTotp && fresh && me.totpPendingEnc) {
    try {
      const secret = decryptTotpSecret(me.totpPendingEnc);
      const uri = otpauthUri(secret, me.email);
      initialSetup = {
        secretFormatted: formatTotpSecret(secret),
        uri,
        qrSvg: await renderQrSvg(uri),
      };
    } catch {
      initialSetup = undefined;
    }
  }

  return (
    <>
      <BackLink href="/club" label="Витрина" />
      <p className={s.mark}>Certa</p>
      <h1 className={s.title}>Подтвердите вход в кабинет совета</h1>
      <p className={s.lead}>
        В кабинете совета видны контакты участников и тихие лоты. Чтобы открыть доступ, введите 6-значный код из
        приложения. Подтверждение действует 30 дней на этом устройстве.
      </p>

      {hasTotp ? (
        <TotpVerifyClient hasPasskey={keys > 0} />
      ) : fresh ? (
        <TotpSetupClient initialSetup={initialSetup} />
      ) : (
        <p className={s.hint} style={{ marginTop: 20 }}>
          Код подтверждения ещё не настроен. Подключить его можно в течение 10 минут после входа по паролю:{" "}
          <Link href="/login">войдите заново</Link> и сразу откройте кабинет совета.
        </p>
      )}

      <div style={{ marginTop: 32, paddingTop: 18, borderTop: "1px solid var(--line)", display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
        <span className={s.hint} style={{ margin: 0 }}>
          Вы вошли как {me.pseudonym} ({me.email})
        </span>
        <form action={logout}>
          <button type="submit" className={s.backBtn}>
            Сменить аккаунт
          </button>
        </form>
      </div>
    </>
  );
}
