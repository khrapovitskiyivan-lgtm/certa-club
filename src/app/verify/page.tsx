import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { registrationMemberId } from "@/server/session";
import { currentMember } from "@/server/auth";
import { store } from "@/server/store";
import { VerifyForm } from "./verify-form";
import { CuratorContact } from "../curator-contact";
import s from "../invite/invite.module.css";

export default function VerifyPage() {
  return (
    <main className={s.page}>
      <div className={s.narrow}>
        <p className={s.mark}>Certa</p>
        <Suspense fallback={null}>
          <VerifyContent />
        </Suspense>
      </div>
    </main>
  );
}

async function VerifyContent() {
  // Сессия и статус участника читаются только во время запроса.
  await connection();
  const id = (await registrationMemberId()) ?? (await currentMember())?.id;
  const member = id ? await store.getMember(id) : undefined;
  if (!member) {
    return (
      <>
        <h1 className={s.title}>Сессия истекла</h1>
        <p className={s.lead}>Войдите снова, чтобы продолжить подтверждение участия.</p>
        <p style={{ marginBottom: 18 }}>
          <Link href="/login" className={s.submit} style={{ display: "inline-block" }}>
            Войти
          </Link>
        </p>
        <p className={s.hint}>
          <CuratorContact />
        </p>
      </>
    );
  }
  if (await currentMember()) redirect("/club/verify");
  if (member.status !== "awaiting_kyc") redirect("/welcome");

  return (
    <>
      <h1 className={s.title}>Верификация</h1>
      <p className={s.lead}>
        Для участия в сделках необходимо подтвердить личность. О составе активов и доходах клуб не спрашивает; выберите удобный способ проверки.
      </p>
      <VerifyForm next="/club" />
    </>
  );
}
