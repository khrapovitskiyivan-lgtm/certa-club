"use client";

import { useState } from "react";

export type ConfirmField = { name: string; value: string };

// Двухшаговое подтверждение опасного действия без системного окна браузера.
export function ConfirmForm({
  action,
  fields,
  label,
  confirmText,
  className,
  title,
  inline,
}: {
  action: (formData: FormData) => void | Promise<void>;
  fields: ConfirmField[];
  label: string;
  confirmText?: string;
  className?: string;
  title?: string;
  inline?: boolean;
}) {
  const [confirming, setConfirming] = useState(false);

  if (!confirming) {
    return (
      <button
        type="button"
        className={className}
        title={title}
        onClick={() => setConfirming(true)}
        style={inline ? { display: "inline-flex", alignItems: "center", minHeight: 36 } : undefined}
      >
        {label}
      </button>
    );
  }

  return (
    <form
      action={action}
      style={{
        display: inline ? "inline-flex" : "flex",
        flexWrap: "wrap",
        alignItems: "center",
        gap: 8,
        padding: "8px 10px",
        background: "var(--danger-soft)",
        border: "1px solid rgba(138, 59, 46, 0.42)",
      }}
    >
      {fields.map((f) => (
        <input key={f.name} type="hidden" name={f.name} value={f.value} />
      ))}
      {confirmText && <span style={{ fontSize: 12.5, color: "var(--danger)" }}>{confirmText}</span>}
      <button
        type="submit"
        style={{
          background: "var(--danger)",
          color: "var(--surface)",
          border: "1px solid var(--danger)",
          padding: "7px 12px",
          minHeight: 36,
          font: "inherit",
          fontSize: 11,
          letterSpacing: "0.12em",
          textTransform: "uppercase",
          cursor: "pointer",
        }}
      >
        Подтвердить
      </button>
      <button
        type="button"
        onClick={() => setConfirming(false)}
        style={{
          background: "var(--surface)",
          border: "1px solid var(--line)",
          padding: "7px 12px",
          minHeight: 36,
          font: "inherit",
          fontSize: 11,
          letterSpacing: "0.12em",
          textTransform: "uppercase",
          color: "var(--ink-2)",
          cursor: "pointer",
        }}
      >
        Отмена
      </button>
    </form>
  );
}
