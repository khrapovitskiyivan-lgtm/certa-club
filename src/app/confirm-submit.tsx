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
        style={inline ? { display: "inline" } : undefined}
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
        gap: "10px",
      }}
    >
      {fields.map((f) => (
        <input key={f.name} type="hidden" name={f.name} value={f.value} />
      ))}
      {confirmText && (
        <span style={{ fontSize: 12, color: "var(--danger)" }}>{confirmText}</span>
      )}
      <button type="submit" className={className} style={{ textDecoration: "underline" }}>
        Подтвердить
      </button>
      <button
        type="button"
        onClick={() => setConfirming(false)}
        style={{
          background: "none",
          border: 0,
          padding: 0,
          font: "inherit",
          fontSize: 11,
          letterSpacing: "0.14em",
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
