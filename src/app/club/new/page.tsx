import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { currentMember } from "@/server/auth";
import { ClubHeader } from "../club-header";
import { ListingForm } from "./listing-form";
import { VerifyNotice } from "../verify-notice";
import s from "../../invite/invite.module.css";
import c from "../club.module.css";
import { BackLink } from "@/app/back-link";

export default function NewListingPage({ searchParams }: PageProps<"/club/new">) {
  return (
    <main className={s.page}>
      <div className={c.wide}>
        <Suspense fallback={null}>
          <Content searchParams={searchParams} />
        </Suspense>
      </div>
    </main>
  );
}

async function Content({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  const me = await currentMember();
  if (!me) redirect("/login");
  const kind = (await searchParams).kind === "request" ? "request" : "offer";

  return (
    <>
      <ClubHeader me={me} />
      <div className={c.formWrap}>
        <BackLink href={kind === "offer" ? "/club" : "/club?tab=requests"} label="Витрина" />
        <div className={c.modeTabs} role="tablist" aria-label="Формат размещения">
          <Link href="/club/new?kind=offer" className={kind === "offer" ? c.modeTabActive : c.modeTab}>
            Предложить вещь
          </Link>
          <Link href="/club/new?kind=request" className={kind === "request" ? c.modeTabActive : c.modeTab}>
            Ищу в клубе
          </Link>
        </div>
        <h1 className={s.title}>{kind === "offer" ? "Предложить вещь" : "Разместить запрос"}</h1>
        <p className={s.lead}>
          {kind === "offer"
            ? "Участники увидят вещь под вашим псевдонимом. Имя раскрывается только с вашего согласия, на этапе сделки."
            : "Запрос увидят участники клуба под вашим псевдонимом. У кого есть такая вещь, откликнется через куратора."}
        </p>
        {me.status === "active" ? <ListingForm kind={kind} /> : <VerifyNotice me={me} action="разместить" next={`/club/new?kind=${kind}`} />}
      </div>
    </>
  );
}
