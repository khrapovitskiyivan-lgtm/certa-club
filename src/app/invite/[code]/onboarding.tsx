"use client";

import { useState, useSyncExternalStore } from "react";
import { Steps } from "../steps";
import { RegisterForm } from "./register-form";
import { CuratorContact } from "@/app/curator-contact";
import s from "../invite.module.css";

const subscribe = () => () => {};
const isInAppBrowser = () => /Telegram|FBAN|FBAV|Instagram|WhatsApp|Line\/|VKClient|YaApp/i.test(navigator.userAgent);

const ABOUT = [
  {
    title: "Что такое Certa",
    text: "Закрытый круг людей, которые продают, ищут и приобретают ценные вещи: часы, ювелирные изделия, искусство, предметы коллекционирования. Каждый участник вступает по приглашению и проходит проверку личности.",
  },
  {
    title: "Как это устроено",
    text: "Участники выставляют предложения и запросы внутри клуба. Перед сделкой предмет осматривает профильный эксперт и даёт письменное заключение. Куратор сопровождает сделку от согласования до передачи, а расчёты проходят напрямую через банк.",
  },
  {
    title: "Конфиденциальность",
    text: "Другие участники видят вас под псевдонимом. Имя раскрывается только по ходу сделки с вашего согласия. Сканы паспортов клуб не хранит.",
  },
  {
    title: "Что дальше",
    text: "После короткой анкеты откроется предпросмотр каталога. Чтобы видеть цены, города, размещать вещи и откликаться на лоты, нужно один раз подтвердить личность: лично с куратором или через вашего представителя. О составе активов клуб не спрашивает.",
  },
];

export function Onboarding({ name, code }: { name: string; code: string }) {
  const [step, setStep] = useState<0 | 1>(0);
  const inApp = useSyncExternalStore(subscribe, isInAppBrowser, () => false);

  return (
    <>
      <Steps current={step} />
      <section hidden={step !== 0} aria-hidden={step !== 0}>
        <h1 className={s.title}>{name}, вас пригласили в Certa</h1>
        <p className={s.lead}>
          <span className={s.latin}>certa</span>, с латинского: надёжная, достоверная.
        </p>
        {inApp && (
          <p className={s.hint} style={{ padding: "12px 14px", border: "1px solid var(--line)", marginBottom: 22, color: "var(--ink)" }}>
            Вы открыли ссылку во встроенном браузере мессенджера. Чтобы позже было удобно входить по Face ID или отпечатку, откройте страницу в Safari или Chrome.
          </p>
        )}
        <div className={s.about}>
          {ABOUT.map((b) => (
            <div key={b.title} className={s.aboutItem}>
              <h2 className={s.aboutTitle}>{b.title}</h2>
              <p className={s.aboutText}>{b.text}</p>
            </div>
          ))}
        </div>
        <p className={s.hint} style={{ marginBottom: 22 }}>
          <CuratorContact prefix="Вопросы по вступлению: " />
        </p>
        <button
          type="button"
          className={s.submit}
          onClick={() => {
            setStep(1);
            window.scrollTo({ top: 0 });
          }}
        >
          Продолжить
        </button>
      </section>

      <section hidden={step !== 1} aria-hidden={step !== 1}>
        <h1 className={s.title}>Несколько строк о себе</h1>
        <p className={s.lead}>Эти сведения видит только экспертный совет клуба.</p>
        <RegisterForm code={code} />
        <p className={s.hint} style={{ marginTop: 18 }}>
          <CuratorContact prefix="Вопросы по вступлению: " />
        </p>
        <button type="button" className={s.backBtn} onClick={() => setStep(0)}>
          Назад к описанию клуба
        </button>
      </section>
    </>
  );
}
