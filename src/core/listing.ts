// Контракт витрины: предложения (продажа) и запросы (поиск). Единый источник правды для форм и сервера.
import { z } from "zod";

export const CATEGORIES = {
  watches: "Часы",
  jewelry: "Ювелирные изделия",
  art: "Искусство",
  collectibles: "Коллекционные предметы",
} as const;
export type Category = keyof typeof CATEGORIES;

export const CURRENCIES = { RUB: "₽", USD: "$", EUR: "€" } as const;
export type Currency = keyof typeof CURRENCIES;

const categoryKeys = Object.keys(CATEGORIES) as [Category, ...Category[]];
const currencyKeys = Object.keys(CURRENCIES) as [Currency, ...Currency[]];

const place = {
  country: z.string().trim().min(2, "Укажите страну").max(60),
  city: z.string().trim().min(2, "Укажите город").max(80),
};

// Сумма из формы: пробелы и запятые допустимы, «1 500 000» тоже.
const amount = z
  .string()
  .trim()
  .transform((s) => s.replace(/[\s,]/g, ""))
  .refine((s) => s === "" || /^\d{1,12}$/.test(s), "Только цифры")
  .transform((s) => (s === "" ? undefined : Number(s)));

export const offerSchema = z
  .object({
    category: z.enum(categoryKeys, { message: "Выберите категорию" }),
    title: z.string().trim().min(3, "Коротко назовите вещь").max(120),
    description: z.string().trim().min(10, "Опишите вещь подробнее").max(3000),
    priceOnRequest: z.literal("on").optional(),
    price: amount,
    currency: z.enum(currencyKeys).default("RUB"),
    quiet: z.literal("on").optional(),
    ...place,
  })
  .superRefine((d, ctx) => {
    if (!d.priceOnRequest && d.price === undefined) {
      ctx.addIssue({ code: "custom", path: ["price"], message: "Укажите цену или отметьте «по запросу»" });
    }
  });

export const requestSchema = z.object({
  category: z.enum(categoryKeys, { message: "Выберите категорию" }),
  title: z.string().trim().min(3, "Коротко: что ищете").max(120),
  description: z.string().trim().max(3000).optional().default(""),
  budget: amount,
  currency: z.enum(currencyKeys).default("RUB"),
  ...place,
});

export type OfferInput = z.infer<typeof offerSchema>;
export type RequestInput = z.infer<typeof requestSchema>;

export type Listing = {
  id: string;
  kind: "offer" | "request";
  authorId: string;
  // Псевдоним автора на момент публикации: имя не показываем.
  authorPseudonym: string;
  category: Category;
  title: string;
  description: string;
  // offer: цена или «по запросу»; request: бюджет (необязателен).
  amount?: number;
  currency: Currency;
  onRequest?: boolean;
  // Тихий лот: виден только автору и совету, куратор предлагает его лично.
  quiet?: boolean;
  specs?: ListingSpecs;
  country: string;
  city: string;
  // Адреса фото: /api/file/... (загруженные) или /demo/... (тестовые). Первое фото: обложка.
  photos?: string[];
  // Документы о происхождении: видят только автор и совет.
  docs?: { key: string; name: string }[];
  // Тестовый лот, созданный советом для демонстрации витрины.
  demo?: boolean;
  // pending: на проверке у совета; rejected: отклонён с причиной; active: на витрине.
  status: "pending" | "active" | "rejected" | "withdrawn";
  createdAt: string;
  withdrawnAt?: string;
  // Модерация: причина отказа видна автору; кто решил, только в журнале и данных.
  // Версия лота: растёт при каждой правке; решение совета действует только для той версии, что он видел.
  rev?: number;
  rejectReason?: string | null;
  reviewedAt?: string | null;
  reviewedBy?: string | null;
};

export type FieldErrors = Record<string, string>;

function collect(issues: z.core.$ZodIssue[]): FieldErrors {
  const errors: FieldErrors = {};
  for (const i of issues) {
    const key = String(i.path[0] ?? "form");
    if (!errors[key]) errors[key] = i.message;
  }
  return errors;
}

export function validateOffer(raw: Record<string, unknown>) {
  const r = offerSchema.safeParse(raw);
  return r.success ? ({ ok: true, data: r.data } as const) : ({ ok: false, errors: collect(r.error.issues) } as const);
}

export function validateRequest(raw: Record<string, unknown>) {
  const r = requestSchema.safeParse(raw);
  return r.success ? ({ ok: true, data: r.data } as const) : ({ ok: false, errors: collect(r.error.issues) } as const);
}

// Кто видит объявление в ленте: активные и не тихие; тихие только автору и совету.
export function visibleTo(l: Listing, viewerId: string, isCouncil: boolean): boolean {
  if (l.status !== "active") return isCouncil || l.authorId === viewerId;
  if (l.quiet) return isCouncil || l.authorId === viewerId;
  return true;
}

// Причины отказа в публикации: совет выбирает из списка, «другое» требует текста.
export const REJECT_REASONS = {
  photos: "Нужны фото лучше: чётко, при дневном свете, со всех сторон",
  docs: "Не хватает документов о происхождении",
  notClub: "Вещь не подходит для клуба",
  contacts: "В описании контакты или ссылки: общение идёт через куратора",
  other: "Другое",
} as const;
export type RejectReason = keyof typeof REJECT_REASONS;

export function rejectText(reason: string, note: string): string | null {
  if (!(reason in REJECT_REASONS)) return null;
  const t = note.trim().slice(0, 500);
  const n = t.charAt(0).toUpperCase() + t.slice(1);
  if (reason === "other") return n.length >= 3 ? n : null;
  return n ? `${REJECT_REASONS[reason as RejectReason]}. ${n}` : REJECT_REASONS[reason as RejectReason];
}

export function formatAmount(amount: number | undefined, currency: Currency): string {
  if (amount === undefined) return "";
  return `${amount.toLocaleString("ru-RU")} ${CURRENCIES[currency]}`;
}

export type ListingSpecs = {
  reference?: string;
  year?: string;
  caliber?: string;
  kit?: string;
  metal?: string;
  stone?: string;
  certificate?: string;
  author?: string;
  technique?: string;
  dimensions?: string;
  provenance?: string;
};

export const SPEC_LABELS: Record<keyof ListingSpecs, string> = {
  reference: "Референс / модель",
  year: "Год / период",
  caliber: "Механизм / калибр",
  kit: "Комплектность (коробка, документы)",
  metal: "Металл / проба",
  stone: "Камень и характеристики",
  certificate: "Сертификат / грейд",
  author: "Автор / мастерская",
  technique: "Техника и материал",
  dimensions: "Размеры",
  provenance: "Провенанс / происхождение",
};

export const CATEGORY_SPEC_KEYS: Record<Category, (keyof ListingSpecs)[]> = {
  watches: ["reference", "year", "caliber", "kit"],
  jewelry: ["metal", "stone", "certificate", "kit"],
  art: ["author", "year", "technique", "dimensions", "provenance"],
  collectibles: ["year", "metal", "certificate", "provenance"],
};

export function parseSpecs(raw: Record<string, unknown>): ListingSpecs | undefined {
  const out: ListingSpecs = {};
  for (const k of Object.keys(SPEC_LABELS) as (keyof ListingSpecs)[]) {
    const rawVal = raw[`spec_${k}`];
    if (typeof rawVal !== "string") continue;
    const v = rawVal.trim().slice(0, 160);
    if (v) out[k] = v;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

export function specRows(category: Category, specs?: ListingSpecs): { label: string; value: string }[] {
  if (!specs) return [];
  const ordered = CATEGORY_SPEC_KEYS[category] ?? (Object.keys(SPEC_LABELS) as (keyof ListingSpecs)[]);
  const keys = [...ordered, ...(Object.keys(SPEC_LABELS) as (keyof ListingSpecs)[]).filter((k) => !ordered.includes(k))];
  const rows: { label: string; value: string }[] = [];
  for (const k of keys) {
    const v = specs[k];
    if (v) rows.push({ label: SPEC_LABELS[k], value: v });
  }
  return rows;
}

export function specsText(specs?: ListingSpecs): string {
  if (!specs) return "";
  return Object.values(specs).filter(Boolean).join(" ");
}

export function detectContacts(text: string): string[] {
  const found: string[] = [];
  if (/(?:\+7|8\s*\(?\d{3}|\+\d{1,3}[\s-]?\(?\d{2,4}|\b\d{3}[\s-]\d{3}[\s-]\d{2}[\s-]\d{2}\b|\b\d{10,11}\b)/.test(text)) {
    found.push("телефон");
  }
  if (/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.test(text)) found.push("почта");
  if (/(?:^|[\s(,])@[a-zA-Z0-9_]{4,}\b|t\.me\/|telegram|телеграм/i.test(text)) found.push("Telegram");
  if (/wa\.me\/|whatsapp|ватсап|viber/i.test(text)) found.push("мессенджер");
  if (/https?:\/\/|\b[\w-]+\.(?:ru|com|org|net|me|io)\b/i.test(text)) found.push("ссылка");
  return found;
}

function wordsOf(s: string): Set<string> {
  return new Set(
    s
      .toLowerCase()
      .split(/[^\p{L}\p{N}]+/u)
      .filter((w) => w.length >= 3),
  );
}

// Подбор подходящих открытых запросов «Ищут в клубе» под тихий лот.
export function matchQuietToRequests(
  quietLot: Listing,
  requests: readonly Listing[],
): { request: Listing; score: number; reasons: string[] }[] {
  const lotWords = wordsOf(`${quietLot.title} ${quietLot.specs?.reference ?? ""} ${quietLot.specs?.author ?? ""}`);
  const out: { request: Listing; score: number; reasons: string[] }[] = [];

  for (const r of requests) {
    if (r.kind !== "request" || r.status !== "active" || r.authorId === quietLot.authorId) continue;
    if (r.category !== quietLot.category) continue;

    let score = 1;
    const reasons: string[] = [CATEGORIES[r.category]];

    const reqWords = wordsOf(`${r.title} ${r.specs?.reference ?? ""} ${r.specs?.author ?? ""}`);
    const overlap = [...lotWords].filter((w) => reqWords.has(w));
    if (overlap.length > 0) {
      score += Math.min(6, overlap.length * 2);
      reasons.push(`совпадения: ${overlap.slice(0, 3).join(", ")}`);
    }

    if (r.city.trim().toLowerCase() === quietLot.city.trim().toLowerCase()) {
      score += 2;
      reasons.push(`город ${r.city}`);
    } else if (r.country.trim().toLowerCase() === quietLot.country.trim().toLowerCase()) {
      score += 1;
      reasons.push(`страна ${r.country}`);
    }

    if (quietLot.onRequest || r.amount === undefined) {
      score += 1;
    } else if (quietLot.amount !== undefined && r.currency === quietLot.currency && quietLot.amount <= r.amount) {
      score += 2;
      reasons.push("в рамках бюджета");
    }

    out.push({ request: r, score, reasons });
  }

  return out.sort((a, b) => b.score - a.score).slice(0, 3);
}
