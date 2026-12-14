// Контракт формы регистрации по приглашению: единый источник правды для клиента и сервера.
import { z } from "zod";
import { formatPhone, isCompletePhone } from "./phone";

const RESERVED_PSEUDONYMS = [
  "куратор",
  "совет",
  "админ",
  "admin",
  "certa",
  "серта",
  "эксперт",
  "модератор",
  "поддержка",
  "support",
  "демо",
  "demo",
  "клуб",
  "club",
];

export function pseudonymError(value: string): string | null {
  const v = value.trim();
  if ((v.match(/\d/g) ?? []).length >= 5) return "Не используйте номера телефонов или наборы цифр в псевдониме";
  if (/@|t\.me|wa\.me|whatsapp|telegram|http|\.ru\b|\.com\b/i.test(v)) return "Не используйте контакты и ссылки в псевдониме";
  const lower = v.toLowerCase();
  if (RESERVED_PSEUDONYMS.some((w) => lower.includes(w))) return "Это служебное имя, выберите другой псевдоним";
  return null;
}

export const registrationSchema = z
  .object({
    fullName: z.string().trim().min(2, "Укажите имя и фамилию").max(120),
    pseudonym: z
      .string()
      .trim()
      .min(3, "Не короче трёх символов")
      .max(32, "Не длиннее 32 символов")
      .regex(/^[\p{L}\p{N} ._-]+$/u, "Только буквы, цифры, пробел, точка, дефис"),
    email: z.string().trim().toLowerCase().email("Проверьте адрес почты"),
    phone: z
      .string()
      .trim()
      .refine(isCompletePhone, "Проверьте номер телефона")
      .transform(formatPhone),
    city: z.string().trim().min(2, "Укажите город").max(80),
    occupation: z.string().trim().min(2, "Расскажите в одной строке").max(160),
    about: z.string().trim().max(500, "Не больше 500 знаков").optional().default(""),
    password: z.string().min(8, "Не короче 8 символов").max(128),
    passwordConfirm: z.string(),
    agreeRules: z.literal("on", { message: "Нужно согласие с правилами клуба" }),
  })
  .superRefine((d, ctx) => {
    const err = pseudonymError(d.pseudonym);
    if (err) ctx.addIssue({ code: "custom", path: ["pseudonym"], message: err });
  });

export type RegistrationInput = z.infer<typeof registrationSchema>;

export type FieldErrors = Partial<Record<keyof RegistrationInput, string>>;

export function validateRegistration(raw: Record<string, unknown>):
  | { ok: true; data: RegistrationInput }
  | { ok: false; errors: FieldErrors } {
  const r = registrationSchema.safeParse(raw);
  if (r.success && r.data.password === r.data.passwordConfirm) return { ok: true, data: r.data };
  if (r.success) return { ok: false, errors: { passwordConfirm: "Пароли не совпадают" } };
  const errors: FieldErrors = {};
  for (const issue of r.error.issues) {
    const key = issue.path[0] as keyof RegistrationInput;
    if (key && !errors[key]) errors[key] = issue.message;
  }
  // Несовпадение паролей показываем вместе с остальными ошибками.
  if (!errors.passwordConfirm && raw.password !== raw.passwordConfirm) errors.passwordConfirm = "Пароли не совпадают";
  return { ok: false, errors };
}
