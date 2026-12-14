"use client";

import { useActionState, useState } from "react";
import { EXPERTISE_VERDICTS, type ExpertiseRecord } from "@/core/deal";
import { fileUrl } from "@/core/upload";
import {
  acceptExpertiseAction,
  declineExpertiseAction,
  recordIntakeAction,
  submitReportAction,
  type ExpertActionState,
} from "./actions";
import s from "../invite/invite.module.css";
import c from "../club/club.module.css";
import cc from "../council/council.module.css";

async function compressPhoto(file: File): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, 2000 / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bmp.width * k);
  canvas.height = Math.round(bmp.height * k);
  canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close();
  return new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error("Не удалось обработать фото"))), "image/jpeg", 0.86));
}

async function uploadFile(body: Blob, name: string, kind: "photo" | "doc"): Promise<string> {
  const fd = new FormData();
  fd.append("file", new File([body], name, { type: body.type }));
  fd.append("kind", kind);
  const r = await fetch("/api/upload", { method: "POST", body: fd });
  const j = (await r.json().catch(() => ({}))) as { key?: string; error?: string };
  if (!r.ok || !j.key) throw new Error(j.error ?? "Не удалось загрузить файл");
  return j.key;
}

export function ExpertCase({ inquiryId, expertise }: { inquiryId: string; expertise: ExpertiseRecord }) {
  const [declineState, declineAction, declinePending] = useActionState<ExpertActionState, FormData>(declineExpertiseAction, {});
  const [intakeState, intakeAction, intakePending] = useActionState<ExpertActionState, FormData>(recordIntakeAction, {});
  const [reportState, reportAction, reportPending] = useActionState<ExpertActionState, FormData>(submitReportAction, {});

  const [showDecline, setShowDecline] = useState(false);
  const [photos, setPhotos] = useState<{ key: string; preview: string }[]>([]);
  const [doc, setDoc] = useState<{ key: string; name: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [uploadError, setUploadError] = useState("");

  async function onAddPhotos(files: FileList | null) {
    if (!files?.length) return;
    setUploadError("");
    setBusy(true);
    const room = 6 - photos.length;
    for (const f of Array.from(files).slice(0, room)) {
      try {
        const blob = await compressPhoto(f);
        const key = await uploadFile(blob, "intake.jpg", "photo");
        setPhotos((prev) => [...prev, { key, preview: URL.createObjectURL(blob) }]);
      } catch (e) {
        setUploadError(e instanceof Error ? e.message : "Не удалось загрузить фото");
      }
    }
    setBusy(false);
  }

  async function onAddDoc(files: FileList | null) {
    const f = files?.[0];
    if (!f) return;
    setUploadError("");
    setBusy(true);
    try {
      const key = await uploadFile(f, f.name, "doc");
      setDoc({ key, name: f.name });
    } catch (e) {
      setUploadError(e instanceof Error ? e.message : "Не удалось загрузить документ");
    }
    setBusy(false);
  }

  if (expertise.status === "assigned") {
    return (
      <div style={{ display: "grid", gap: 14, marginTop: 14 }}>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "center" }}>
          <form action={acceptExpertiseAction}>
            <input type="hidden" name="inquiryId" value={inquiryId} />
            <button type="submit" className={s.submit}>
              Принять заявку
            </button>
          </form>
          {!showDecline && (
            <button type="button" className={cc.danger} onClick={() => setShowDecline(true)}>
              Отклонить
            </button>
          )}
        </div>
        {showDecline && (
          <form action={declineAction} className={cc.rejectForm}>
            <input type="hidden" name="inquiryId" value={inquiryId} />
            <input
              key={declineState.values?.declineReason ?? "decline-empty"}
              name="declineReason"
              defaultValue={declineState.values?.declineReason ?? ""}
              className={s.input}
              placeholder="Причина (конфликт интересов, сроки, не ваш профиль)"
              maxLength={500}
              required
            />
            {declineState.error && <p className={s.fieldError}>{declineState.error}</p>}
            <div style={{ display: "flex", gap: 14 }}>
              <button type="submit" className={cc.danger} disabled={declinePending}>
                {declinePending ? "Отправляем" : "Отклонить заявку"}
              </button>
              <button type="button" className={cc.danger} style={{ color: "var(--ink-2)" }} onClick={() => setShowDecline(false)}>
                Отмена
              </button>
            </div>
          </form>
        )}
      </div>
    );
  }

  if (expertise.status === "accepted") {
    return (
      <form action={intakeAction} style={{ display: "grid", gap: 14, marginTop: 16 }}>
        <input type="hidden" name="inquiryId" value={inquiryId} />
        <p className={c.cardCat}>Шаг 1 · Фиксация приёма вещи на осмотр</p>
        <div className={s.field}>
          <label htmlFor={`intake-${inquiryId}`} className={s.label}>
            Серийный номер, состояние при приёме и комплектность
          </label>
          <textarea
            key={intakeState.values?.intakeNote ?? "intake-empty"}
            id={`intake-${inquiryId}`}
            name="intakeNote"
            defaultValue={intakeState.values?.intakeNote ?? ""}
            rows={3}
            maxLength={2000}
            className={s.input}
            placeholder="Например: корпус без сколов, серийный номер сверен, в комплекте коробка и гарантийная карта"
            required
          />
        </div>
        {photos.length > 0 && (
          <div className={c.thumbs}>
            {photos.map((p, i) => (
              <div key={p.key} className={c.thumb}>
                {/* eslint-disable-next-line @next/next/no-img-element -- превью из памяти браузера */}
                <img src={p.preview} alt="" />
                <button type="button" className={c.thumbDel} onClick={() => setPhotos((prev) => prev.filter((_, j) => j !== i))} aria-label="Убрать фото">
                  ×
                </button>
                <input type="hidden" name="photo" value={p.key} />
              </div>
            ))}
          </div>
        )}
        {photos.length < 6 && (
          <label className={c.fileBtn}>
            {busy ? "Загружаем фото" : "Добавить фото приёма (до 6)"}
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp,image/heic"
              multiple
              hidden
              disabled={busy}
              onChange={(e) => {
                void onAddPhotos(e.target.files);
                e.target.value = "";
              }}
            />
          </label>
        )}
        {uploadError && <p className={s.fieldError}>{uploadError}</p>}
        {intakeState.error && <p className={s.fieldError}>{intakeState.error}</p>}
        <button type="submit" className={s.submit} disabled={busy || intakePending}>
          {intakePending ? "Сохраняем" : "Зафиксировать приём"}
        </button>
      </form>
    );
  }

  if (expertise.status === "received") {
    return (
      <form action={reportAction} style={{ display: "grid", gap: 14, marginTop: 16 }}>
        <input type="hidden" name="inquiryId" value={inquiryId} />
        <p className={c.cardCat}>Шаг 2 · Итоговое заключение</p>
        {expertise.intakeNote && (
          <p className={s.hint}>Приём зафиксирован: {expertise.intakeNote}</p>
        )}
        {expertise.intakePhotos && expertise.intakePhotos.length > 0 && (
          <div className={c.thumbs}>
            {expertise.intakePhotos.map((src) => (
              <div key={src} className={c.thumb}>
                {/* eslint-disable-next-line @next/next/no-img-element -- приватный файл */}
                <img src={src} alt="" />
              </div>
            ))}
          </div>
        )}
        <div className={s.field}>
          <label htmlFor={`verdict-${inquiryId}`} className={s.label}>
            Вердикт
          </label>
          <select
            key={reportState.values?.verdict ?? "verdict-empty"}
            id={`verdict-${inquiryId}`}
            name="verdict"
            className={s.select}
            defaultValue={reportState.values?.verdict ?? ""}
            required
          >
            <option value="" disabled>
              Выберите вердикт
            </option>
            {Object.entries(EXPERTISE_VERDICTS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </div>
        <div className={s.field}>
          <label htmlFor={`summary-${inquiryId}`} className={s.label}>
            Вывод и использованные методы проверки
          </label>
          <textarea
            key={reportState.values?.summary ?? "summary-empty"}
            id={`summary-${inquiryId}`}
            name="summary"
            defaultValue={reportState.values?.summary ?? ""}
            rows={4}
            maxLength={2000}
            className={s.input}
            placeholder="Кратко: метод осмотра, подтверждение подлинности, замечания по состоянию"
            required
          />
        </div>
        {doc ? (
          <div className={c.docRow}>
            <span>{doc.name}</span>
            <button type="button" className={c.thumbBtn} onClick={() => setDoc(null)}>
              Убрать
            </button>
            <input type="hidden" name="doc" value={`${doc.key}|${doc.name}`} />
          </div>
        ) : (
          <label className={c.fileBtn}>
            {busy ? "Загружаем документ" : "Прикрепить PDF или скан заключения"}
            <input
              type="file"
              accept="application/pdf,image/jpeg,image/png"
              hidden
              disabled={busy}
              onChange={(e) => {
                void onAddDoc(e.target.files);
                e.target.value = "";
              }}
            />
          </label>
        )}
        {uploadError && <p className={s.fieldError}>{uploadError}</p>}
        {reportState.error && <p className={s.fieldError}>{reportState.error}</p>}
        <button type="submit" className={s.submit} disabled={busy || reportPending}>
          {reportPending ? "Отправляем" : "Отправить заключение"}
        </button>
      </form>
    );
  }

  return (
    <div style={{ display: "grid", gap: 8, marginTop: 14 }}>
      {expertise.declineReason && <p className={s.hint}>Причина отклонения: {expertise.declineReason}</p>}
      {expertise.verdict && (
        <p style={{ fontSize: 14 }}>
          Вердикт: <strong>{EXPERTISE_VERDICTS[expertise.verdict]}</strong>
        </p>
      )}
      {expertise.summary && <p className={c.itemText}>{expertise.summary}</p>}
      {expertise.reportDoc && (
        <p style={{ fontSize: 13 }}>
          <a href={fileUrl(expertise.reportDoc.key)} style={{ textDecoration: "underline" }}>
            Скачать заключение: {expertise.reportDoc.name}
          </a>
        </p>
      )}
    </div>
  );
}
