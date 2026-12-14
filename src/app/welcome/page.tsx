import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { currentMember } from "@/server/auth";
import s from "../invite/invite.module.css";

export default function Welcome() {
  return (
    <main className={s.page}>
      <div className={s.narrow}>
        <Suspense fallback={null}>
          <WelcomeContent />
        </Suspense>
      </div>
    </main>
  );
}

async function WelcomeContent() {
  await connection();
  const m = await currentMember();
  if (!m) redirect("/");
  return (
    <>
      <p className={s.mark}>Certa</p>
      <h1 className={s.title}>Верификация на рассмотрении</h1>
      <p className={s.lead}>
        Спасибо. Куратор клуба свяжется с вами лично или с вашим агентом, если вы выбрали этот способ. Витрина
        открыта уже сейчас; размещать и откликаться можно будет после подтверждения экспертным советом.
      </p>
      <Link href="/club" className={s.submit} style={{ display: "inline-block", textAlign: "center" }}>
        Перейти на витрину
      </Link>
      <p className={s.hint}>
        Как входить в клуб: на главной странице нажмите «Вход по приглашению», введите почту и пароль. В обычном
        браузере клуб предложит включить вход по Face ID.
      </p>
    </>
  );
}
