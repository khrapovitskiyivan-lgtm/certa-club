import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { currentMember } from "@/server/auth";

export default function Welcome() {
  return (
    <Suspense fallback={null}>
      <WelcomeRedirect />
    </Suspense>
  );
}

async function WelcomeRedirect() {
  await connection();
  const m = await currentMember();
  if (!m) redirect("/");
  redirect(m.status === "active" ? "/club" : "/club/verify");
  return null;
}
