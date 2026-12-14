import type { Member } from "@/server/store";
import { logout } from "./auth-actions";
import { AppHeaderNav } from "./app-header-nav";

// Общая шапка клуба, кабинета эксперта и кабинета совета: слева название, справа разделы и профиль.
export function AppHeader({ me, area }: { me: Member; area: "club" | "council" | "expert" }) {
  return (
    <AppHeaderNav
      area={area}
      pseudonym={me.pseudonym}
      isCouncil={me.role === "council"}
      isExpert={me.role === "expert"}
      isActive={me.status === "active"}
      logoutAction={logout}
    />
  );
}
