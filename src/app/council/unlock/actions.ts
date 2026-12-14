"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import {
  formatTotpSecret,
  generateRecoveryCodes,
  generateTotpSecret,
  hashRecoveryCode,
  matchRecoveryCode,
  otpauthUri,
  verifyTotpCode,
} from "@/core/totp";
import { curatorSignatureText } from "@/core/curator";
import { currentMember, freshMember, startMemberSession, totpLimiter } from "@/server/auth";
import { baseUrl } from "@/server/base-url";
import { logEvent } from "@/server/events";
import { sendMail } from "@/server/mail";
import { store } from "@/server/store";
import { notifyCurators } from "@/server/telegram";
import { decryptTotpSecret, encryptTotpSecret, renderQrSvg } from "@/server/totp-crypto";

export type InitTotpState = {
  error?: string;
  secretFormatted?: string;
  uri?: string;
  qrSvg?: string;
};

export type ConfirmTotpState = {
  error?: string;
  ok?: boolean;
  recoveryCodes?: string[];
};

export type VerifyTotpState = {
  error?: string;
};

export async function initTotpSetupAction(): Promise<InitTotpState> {
  const me = await freshMember();
  if (!me) return { error: "Сессия старше 10 минут. Войдите заново по почте и паролю" };
  if (me.role !== "council") return { error: "Доступно только экспертному совету" };
  if (me.totpSecretEnc) return { error: "Двухфакторный код уже подключён" };

  let secret = "";
  if (me.totpPendingEnc) {
    try {
      secret = decryptTotpSecret(me.totpPendingEnc);
    } catch {
      secret = "";
    }
  }
  if (!secret) {
    secret = generateTotpSecret();
    await store.updateMember(me.id, { totpPendingEnc: encryptTotpSecret(secret) });
  }

  const uri = otpauthUri(secret, me.email);
  const qrSvg = await renderQrSvg(uri);
  return { secretFormatted: formatTotpSecret(secret), uri, qrSvg };
}

export async function confirmTotpSetupAction(_prev: ConfirmTotpState, formData: FormData): Promise<ConfirmTotpState> {
  const me = await freshMember();
  if (!me) return { error: "Для подключения кода с момента входа должно пройти не больше 10 минут. Войдите заново" };
  if (me.role !== "council") return { error: "Доступно только экспертному совету" };
  if (me.totpSecretEnc) return { error: "Двухфакторный код уже подключён. Обновите страницу" };
  if (!me.totpPendingEnc) return { error: "Сначала откройте ключ для настройки" };

  if (!(await totpLimiter.hit(me.id))) {
    return { error: "Слишком много неверных попыток. Попробуйте через 15 минут" };
  }

  let secret: string;
  try {
    secret = decryptTotpSecret(me.totpPendingEnc);
  } catch {
    await store.updateMember(me.id, { totpPendingEnc: null });
    return { error: "Ключ устарел. Нажмите кнопку настройки заново" };
  }

  const r = verifyTotpCode(secret, String(formData.get("code") ?? ""));
  if (!r.ok) {
    return { error: "Код не подошёл. Проверьте точное время на телефоне и введите актуальные 6 цифр" };
  }

  const recoveryCodes = generateRecoveryCodes(5);
  const hashes = recoveryCodes.map(hashRecoveryCode);
  await store.updateMember(me.id, {
    totpSecretEnc: me.totpPendingEnc,
    totpPendingEnc: null,
    totpEnabledAt: new Date().toISOString(),
    totpLastStep: r.step,
    totpRecoveryHashes: hashes,
  });

  await totpLimiter.reset(me.id);
  await startMemberSession(me.id, true);
  await logEvent("totp_enabled", `Подключён 2FA-код совета: ${me.pseudonym}`, me.id);

  after(async () => {
    await sendMail(
      me.email,
      "Certa: подключена защита кабинета совета",
      `Здравствуйте.\n\nДля вашего аккаунта в кабинете совета подключён 6-значный код подтверждения. Одноразовые резервные коды сформированы.\n\nЕсли это были не вы, срочно обратитесь ко второму члену совета.\n\n${curatorSignatureText()}`,
    );
    await notifyCurators(`Подключён 2FA-код совета: ${me.pseudonym}.`);
  });

  revalidatePath("/council");
  revalidatePath("/council/unlock");
  revalidatePath("/club/password");
  return { ok: true, recoveryCodes };
}

export async function verifyTotpUnlockAction(_prev: VerifyTotpState, formData: FormData): Promise<VerifyTotpState> {
  const me = await currentMember();
  if (!me) redirect("/login");
  if (me.role !== "council") redirect("/club");
  if (!me.totpSecretEnc) return { error: "Сначала настройте 6-значный код" };

  if (!(await totpLimiter.hit(me.id))) {
    return { error: "Слишком много неверных попыток. Попробуйте через 15 минут" };
  }

  const mode = String(formData.get("mode") ?? "totp");
  const code = String(formData.get("code") ?? "");

  if (mode === "recovery") {
    const hashes = me.totpRecoveryHashes ?? [];
    const idx = matchRecoveryCode(code, hashes);
    if (idx === -1) {
      return { error: "Резервный код не подошёл или уже был использован" };
    }
    const nextHashes = hashes.filter((_, j) => j !== idx);
    await store.updateMember(me.id, { totpRecoveryHashes: nextHashes });
    await logEvent("totp_recovery_used", `Вход в совет по резервному коду (${me.pseudonym}, осталось ${nextHashes.length})`, me.id);
    const base = baseUrl();
    after(() =>
      sendMail(
        me.email,
        "Certa: использован резервный код входа",
        `Здравствуйте.\n\nДля входа в кабинет совета использован одноразовый резервный код. Осталось кодов: ${nextHashes.length}.\n\nКабинет совета: ${base}/council\n\n${curatorSignatureText()}`,
      ),
    );
  } else {
    let secret: string;
    try {
      secret = decryptTotpSecret(me.totpSecretEnc);
    } catch {
      return { error: "Не удалось прочесть ключ подтверждения. Обратитесь ко второму члену совета" };
    }
    const r = verifyTotpCode(secret, code);
    if (!r.ok) {
      return { error: "Код не подошёл. Введите 6 цифр из приложения кодов" };
    }
    if (typeof me.totpLastStep === "number" && r.step <= me.totpLastStep) {
      return { error: "Этот код уже использован. Дождитесь следующего 30-секундного кода" };
    }
    await store.updateMember(me.id, { totpLastStep: r.step });
    await logEvent("totp_verified", `Подтверждён вход в кабинет совета (${me.pseudonym})`, me.id);
  }

  await totpLimiter.reset(me.id);
  await startMemberSession(me.id, true);
  revalidatePath("/council");
  revalidatePath("/club");
  redirect("/council");
}
