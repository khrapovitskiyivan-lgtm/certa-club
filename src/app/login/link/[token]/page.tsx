import type { Metadata } from "next";
import { Suspense } from "react";
import { LinkForm } from "../../forms";
import s from "../../../invite/invite.module.css";

// Ссылку гасим только по нажатию кнопки: почтовые сканеры, открывающие ссылки заранее, её не потратят.
export const metadata: Metadata = {
  title: "Вход в Certa",
  description: null,
  openGraph: {
    title: "Вход в Certa",
    images: [{ url: "/og-v2.png", width: 1200, height: 630, alt: "Certa" }],
  },
};

export default function LinkPage() {
  return (
    <main className={s.page}>
      <div className={s.narrow}>
        <p className={s.mark}>Certa</p>
        <h1 className={s.title}>Вход в клуб</h1>
        <p className={s.lead}>
          Нажмите кнопку ниже, чтобы войти в клуб. Если вы сбрасывали пароль, новый можно задать в разделе «Пароль и вход».
        </p>
        <Suspense fallback={null}>
          <LinkForm />
        </Suspense>
      </div>
    </main>
  );
}
