import { describe, expect, it } from "vitest";
import { pseudonymError, validateRegistration } from "./registration";

const validReg = {
  fullName: "Алексей Волков",
  pseudonym: "Волков-Екб",
  email: "volkov@example.ru",
  phone: "+79120001122",
  city: "Екатеринбург",
  occupation: "Коллекционер",
  about: "",
  password: "password123",
  passwordConfirm: "password123",
  agreeRules: "on",
};

describe("антифрод псевдонимов при регистрации", () => {
  it("запрещает служебные слова и контакты", () => {
    expect(pseudonymError("Куратор")).not.toBeNull();
    expect(pseudonymError("Certa_Official")).not.toBeNull();
    expect(pseudonymError("Иван 8912000")).not.toBeNull();
    expect(pseudonymError("t.me_ivan")).not.toBeNull();
    expect(pseudonymError("Хронос-1")).toBeNull();
  });

  it("валидирует форму регистрации с учётом псевдонима", () => {
    expect(validateRegistration(validReg).ok).toBe(true);
    const bad = validateRegistration({ ...validReg, pseudonym: "Совет клуба" });
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.errors.pseudonym).toBeDefined();
  });
});
