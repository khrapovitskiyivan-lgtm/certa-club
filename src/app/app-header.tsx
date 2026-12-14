import { dealRole, isOpenStage, stageOf } from "@/core/deal";
import { store, type Member } from "@/server/store";
import { logout } from "./auth-actions";
import { AppHeaderNav } from "./app-header-nav";

// Общая шапка клуба, кабинета эксперта и кабинета совета: единая навигация и нижний таб-бар на телефоне.
export async function AppHeader({ me, area }: { me: Member; area: "club" | "council" | "expert" }) {
  const openDealsCount = (await store.listInquiries()).filter(
    (i) => dealRole(i, me.id) !== null && isOpenStage(stageOf(i)),
  ).length;

  return (
    <AppHeaderNav
      area={area}
      pseudonym={me.pseudonym}
      isCouncil={me.role === "council"}
      isExpert={me.role === "expert"}
      isActive={me.status === "active"}
      openDealsCount={openDealsCount}
      logoutAction={logout}
    />
  );
}
