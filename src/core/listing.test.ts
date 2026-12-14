import { describe, expect, it } from "vitest";
import { detectContacts, formatAmount, matchQuietToRequests, parseSpecs, rejectText, specRows, validateOffer, validateRequest, visibleTo, type Listing } from "./listing";

const offer = {
  category: "watches",
  title: "Patek Philippe Nautilus 5711",
  description: "Полный комплект, сервис 2024 года.",
  price: "12 500 000",
  currency: "RUB",
  country: "Россия",
  city: "Москва",
};

describe("предложение", () => {
  it("принимает цену с пробелами", () => {
    const r = validateOffer(offer);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.data.price).toBe(12500000);
  });

  it("цена или «по запросу» обязательны", () => {
    const r = validateOffer({ ...offer, price: "" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.price).toBeDefined();
    expect(validateOffer({ ...offer, price: "", priceOnRequest: "on" }).ok).toBe(true);
  });

  it("страна и город обязательны", () => {
    const r = validateOffer({ ...offer, country: "", city: "" });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.errors.country).toBeDefined();
      expect(r.errors.city).toBeDefined();
    }
  });

  it("неизвестная категория", () => {
    const r = validateOffer({ ...offer, category: "cars" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.category).toBe("Выберите категорию");
  });
});

describe("запрос", () => {
  it("бюджет необязателен", () => {
    const r = validateRequest({ category: "art", title: "Работа Айвазовского", budget: "", country: "ОАЭ", city: "Дубай" });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.data.budget).toBeUndefined();
  });
});

describe("видимость", () => {
  const base: Listing = {
    id: "1",
    kind: "offer",
    authorId: "a",
    authorPseudonym: "A",
    category: "watches",
    title: "t",
    description: "d",
    currency: "RUB",
    country: "Россия",
    city: "Москва",
    status: "active",
    createdAt: "",
  };

  it("обычный лот видят все участники", () => {
    expect(visibleTo(base, "b", false)).toBe(true);
  });

  it("тихий лот видят только автор и совет", () => {
    const q = { ...base, quiet: true };
    expect(visibleTo(q, "b", false)).toBe(false);
    expect(visibleTo(q, "a", false)).toBe(true);
    expect(visibleTo(q, "b", true)).toBe(true);
  });

  it("снятый лот пропадает из общей ленты", () => {
    const w = { ...base, status: "withdrawn" as const };
    expect(visibleTo(w, "b", false)).toBe(false);
  });
});

it("формат суммы", () => {
  expect(formatAmount(12500000, "RUB").replace(/\s/g, " ")).toBe("12 500 000 ₽");
  expect(formatAmount(undefined, "USD")).toBe("");
});

describe("причина отказа", () => {
  it("из списка, с уточнением, другое требует текста", () => {
    expect(rejectText("docs", "")).toBe("Не хватает документов о происхождении");
    expect(rejectText("docs", "нужен паспорт часов")).toBe("Не хватает документов о происхождении. Нужен паспорт часов");
    expect(rejectText("other", "")).toBeNull();
    expect(rejectText("other", "Дубликат лота")).toBe("Дубликат лота");
    expect(rejectText("bogus", "x")).toBeNull();
  });
});

describe("обнаружение контактов в тексте лота", () => {
  it("находит телефон, почту, Telegram и ссылки", () => {
    expect(detectContacts("Звоните +7 912 345-67-89")).toContain("телефон");
    expect(detectContacts("Пишите на test@example.ru или @my_nick")).toEqual(["почта", "Telegram", "ссылка"]);
    expect(detectContacts("Часы 2024 года, цена 12 500 000, выпуск 1910-1920")).toEqual([]);
  });
});

describe("характеристики лота и подбор тихих лотов", () => {
  it("разбирает и форматирует характеристики по категории", () => {
    const specs = parseSpecs({ spec_reference: " 5711/1A ", spec_year: "2022", spec_kit: "  " });
    expect(specs).toEqual({ reference: "5711/1A", year: "2022" });
    expect(specRows("watches", specs)).toEqual([
      { label: "Референс / модель", value: "5711/1A" },
      { label: "Год / период", value: "2022" },
    ]);
  });

  it("подбирает подходящие запросы под тихий лот", () => {
    const quietLot: Listing = {
      id: "q1",
      kind: "offer",
      authorId: "seller1",
      authorPseudonym: "S1",
      category: "watches",
      title: "Patek Philippe Nautilus 5711",
      description: "Сталь, полный комплект",
      amount: 11_000_000,
      currency: "RUB",
      quiet: true,
      specs: { reference: "5711/1A" },
      country: "Россия",
      city: "Екатеринбург",
      status: "active",
      createdAt: "",
    };
    const requests: Listing[] = [
      {
        ...quietLot,
        id: "r-match",
        kind: "request",
        authorId: "buyer1",
        authorPseudonym: "B1",
        title: "Ищу Patek Philippe 5711",
        amount: 12_000_000,
        quiet: false,
      },
      {
        ...quietLot,
        id: "r-other-cat",
        kind: "request",
        authorId: "buyer2",
        authorPseudonym: "B2",
        category: "art",
        title: "Картина",
        quiet: false,
      },
    ];
    const matches = matchQuietToRequests(quietLot, requests);
    expect(matches).toHaveLength(1);
    expect(matches[0].request.id).toBe("r-match");
    expect(matches[0].reasons.length).toBeGreaterThan(1);
  });
});
