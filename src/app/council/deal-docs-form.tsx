"use client";

import { useState } from "react";
import { DEAL_DOC_KINDS, type DealDocument } from "@/core/deal";
import { fileUrl } from "@/core/upload";
import { addDealDocAction } from "./actions";
import s from "../invite/invite.module.css";
import c from "../club/club.module.css";
import cc from "./council.module.css";

async function uploadDealDoc(file: File): Promise<string> {
  const fd = new FormData();
  fd.append("file", file);
  fd.append("kind", "doc");
  const r = await fetch("/api/upload", { method: "POST", body: fd });
  const j = (await r.json().catch(() => ({}))) as { key?: string; error?: string };
  if (!r.ok || !j.key) throw new Error(j.error ?? "Не удалось загрузить документ");
  return j.key;
}

export function DealDocsForm({ inquiryId, docs = [] }: { inquiryId: string; docs?: DealDocument[] }) {
  const [doc, setDoc] = useState<{ key: string; name: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function onPick(files: FileList | null) {
    const f = files?.[0];
    if (!f) return;
    setError("");
    setBusy(true);
    try {
      const key = await uploadDealDoc(f);
      setDoc({ key, name: f.name });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось загрузить документ");
    }
    setBusy(false);
  }

  return (
    <div style={{ display: "grid", gap: 10, marginTop: 12 }}>
      {docs.length > 0 && (
        <div style={{ display: "grid", gap: 4 }}>
          {docs.map((d) => (
            <p key={d.id} className={s.hint}>
              {DEAL_DOC_KINDS[d.kind]}:{" "}
              <a href={fileUrl(d.key)} style={{ textDecoration: "underline", color: "var(--ink)" }}>
                {d.name}
              </a>
            </p>
          ))}
        </div>
      )}
      <form
        action={async (fd) => {
          await addDealDocAction(fd);
          setDoc(null);
        }}
        className={cc.approve}
      >
        <input type="hidden" name="inquiryId" value={inquiryId} />
        <select name="kind" className={s.select} defaultValue="expertise_terms" aria-label="Тип документа">
          {Object.entries(DEAL_DOC_KINDS).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        {doc ? (
          <>
            <span className={s.hint}>{doc.name}</span>
            <input type="hidden" name="doc" value={`${doc.key}|${doc.name}`} />
            <button type="submit" className={cc.danger} style={{ color: "var(--accent)" }}>
              Прикрепить
            </button>
            <button type="button" className={cc.danger} style={{ color: "var(--ink-2)" }} onClick={() => setDoc(null)}>
              Отмена
            </button>
          </>
        ) : (
          <label className={c.fileBtn} style={{ padding: "6px 12px" }}>
            {busy ? "Загружаем" : "Загрузить PDF/скан"}
            <input
              type="file"
              accept="application/pdf,image/jpeg,image/png"
              hidden
              disabled={busy}
              onChange={(e) => {
                void onPick(e.target.files);
                e.target.value = "";
              }}
            />
          </label>
        )}
      </form>
      {error && <p className={s.fieldError}>{error}</p>}
    </div>
  );
}
