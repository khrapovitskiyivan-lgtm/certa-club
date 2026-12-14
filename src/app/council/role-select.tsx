"use client";

import { useState } from "react";
import { setRoleAction } from "./actions";
import c from "./council.module.css";

// Выбор роли участника с явным подтверждением, чтобы случайный клик не выдал права совета.
export function RoleSelect({ id, role, locked }: { id: string; role: string; locked: boolean }) {
  const [selected, setSelected] = useState(role);
  const changed = selected !== role;

  return (
    <form action={setRoleAction} style={{ display: "inline-flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
      <input type="hidden" name="id" value={id} />
      <select
        name="role"
        value={selected}
        className={c.roleSelect}
        disabled={locked}
        title={locked ? "Единственного члена совета нельзя снять с роли" : undefined}
        onChange={(e) => setSelected(e.target.value)}
        aria-label="Роль"
      >
        <option value="member">Участник</option>
        <option value="expert">Эксперт</option>
        <option value="council">Экспертный совет</option>
      </select>
      {changed && !locked && (
        <>
          <button type="submit" className={c.danger} style={{ color: "var(--accent)", textDecoration: "underline" }}>
            Сохранить
          </button>
          <button
            type="button"
            className={c.danger}
            style={{ color: "var(--ink-2)" }}
            onClick={() => setSelected(role)}
          >
            Отмена
          </button>
        </>
      )}
    </form>
  );
}
