import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { currentMember, freshMember, strongSession } from "@/server/auth";
import { store } from "@/server/store";
import { Enroll } from "../../passkey/enroll";
import { PasskeyLogin } from "../../login/forms";
import { BackLink } from "../../back-link";
import s from "../../invite/invite.module.css";

// Вход в кабинет совета только по ключу на устройстве: совет видит контакты всех участников.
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
  const keys = (await store.listCredentials(me.id)).length;
  const fresh = Boolean(await freshMember());

  return (
    <>
      <BackLink href="/club" label="Витрина" />
      <p className={s.mark}>Certa</p>
      <h1 className={s.title}>Подтвердите вход в кабинет совета</h1>
      <p className={s.lead}>
        В кабинете совета видны контакты всех участников, поэтому пароля или ссылки из письма для него мало. Нужен ключ входа на
        вашем устройстве: Face ID, отпечаток пальца или код-пароль телефона.
      </p>
      {keys > 0 ? (
        <>
          <PasskeyLogin />
          <p className={s.hint}>Если устройство с ключом потеряно, попросите другого члена совета сбросить ваши ключи во вкладке «Участники».</p>
        </>
      ) : fresh ? (
        <>
          <p className={s.hint}>Ключа входа у вас ещё нет. Создайте его сейчас, это займёт минуту. Лучше потом добавить второй ключ на другом устройстве.</p>
          <Enroll />
        </>
      ) : (
        <p className={s.hint}>
          Ключа входа у вас ещё нет. Создать его можно в течение 10 минут после входа: <Link href="/login">войдите заново</Link> по почте и
          паролю и вернитесь в кабинет совета.
        </p>
      )}
    </>
  );
}
