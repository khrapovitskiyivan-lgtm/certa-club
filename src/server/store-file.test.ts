import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import type { Listing } from "../core/listing";

let fileStore: typeof import("./store-file").fileStore;

beforeAll(async () => {
  process.env.CERTA_DATA_DIR = mkdtempSync(path.join(tmpdir(), "certa-"));
  ({ fileStore } = await import("./store-file"));
});

const lot = (): Listing => ({
  id: "l1", kind: "offer", authorId: "a", authorPseudonym: "A", category: "watches", title: "Часы", description: "Описание лота",
  currency: "RUB", country: "Россия", city: "Москва", status: "pending", createdAt: new Date().toISOString(),
});

describe("модерация по версии лота", () => {
  it("решение по старой версии не проходит", async () => {
    await fileStore.addListing(lot());
    // Автор исправил лот: версия 0 -> 1.
    expect(await fileStore.updateListingIf("l1", ["pending"], { title: "Часы, исправлено", rev: 1 }, 0)).toBe(true);
    // Совет смотрел версию 0: публикация отклоняется.
    expect(await fileStore.updateListingIf("l1", ["pending"], { status: "active" }, 0)).toBe(false);
    expect((await fileStore.getListing("l1"))?.status).toBe("pending");
    // По актуальной версии проходит, и только один раз.
    expect(await fileStore.updateListingIf("l1", ["pending"], { status: "active" }, 1)).toBe(true);
    expect(await fileStore.updateListingIf("l1", ["pending"], { status: "rejected" }, 1)).toBe(false);
  });
});

describe("лимиты попыток в хранилище", () => {
  it("считает попытки в окне и сбрасывается", async () => {
    const t = 1_000_000;
    for (let i = 0; i < 3; i++) expect(await fileStore.hitLimit("login:a@b", 3, 1000, t + i)).toBe(true);
    expect(await fileStore.hitLimit("login:a@b", 3, 1000, t + 10)).toBe(false);
    // Другой ключ не затронут.
    expect(await fileStore.hitLimit("login:c@d", 3, 1000, t + 10)).toBe(true);
    // Окно прошло: снова можно.
    expect(await fileStore.hitLimit("login:a@b", 3, 1000, t + 2000)).toBe(true);
    await fileStore.resetLimit("login:a@b");
    for (let i = 0; i < 3; i++) expect(await fileStore.hitLimit("login:a@b", 3, 1000, t + 2001)).toBe(true);
  });
});

describe("очистка полей, снятие лотов, CAS сделок и WebAuthn challenge", () => {
  it("удаляет undefined-поля в updateListingIf и снимает лоты автора", async () => {
    await fileStore.addListing({
      ...lot(),
      id: "l-amt",
      authorId: "author-block",
      amount: 1_500_000,
      status: "active",
    });
    expect(await fileStore.updateListingIf("l-amt", ["active"], { onRequest: true, amount: undefined, rev: 1 }, 0)).toBe(true);
    const updated = await fileStore.getListing("l-amt");
    expect(updated?.amount).toBeUndefined();
    expect("amount" in updated!).toBe(false);

    expect(await fileStore.withdrawMemberListings("author-block", new Date())).toBe(1);
    expect((await fileStore.getListing("l-amt"))?.status).toBe("withdrawn");
    expect(await fileStore.withdrawMemberListings("author-block", new Date())).toBe(0);
  });

  it("обновляет сделку атомарно по expectedStage и rev", async () => {
    await fileStore.addInquiry({
      id: "inq-1",
      listingId: "l1",
      listingKind: "offer",
      listingTitle: "Часы",
      authorId: "a",
      authorPseudonym: "A",
      fromId: "b",
      fromPseudonym: "B",
      message: "Интересует",
      status: "new",
      createdAt: new Date().toISOString(),
    });
    expect(await fileStore.updateInquiryIf("inq-1", "new", { stage: "connected", status: "handled", rev: 1 }, 0)).toBe(true);
    // Повторный вызов со старым этапом или версией отклоняется.
    expect(await fileStore.updateInquiryIf("inq-1", "new", { stage: "expertise", rev: 2 }, 0)).toBe(false);
    expect(await fileStore.updateInquiryIf("inq-1", "connected", { stage: "expertise", rev: 2 }, 0)).toBe(false);
    expect(await fileStore.updateInquiryIf("inq-1", "connected", { stage: "expertise", rev: 2 }, 1)).toBe(true);
  });

  it("одноразово гасит WebAuthn challenge", async () => {
    const now = new Date();
    await fileStore.putChallenge({
      id: "ch-1",
      purpose: "auth",
      challenge: "abc123",
      expiresAt: new Date(now.getTime() + 60_000).toISOString(),
    });
    expect(await fileStore.consumeChallenge("ch-1", "reg", now)).toBeUndefined();
    const got = await fileStore.consumeChallenge("ch-1", "auth", now);
    expect(got?.challenge).toBe("abc123");
    // Повторное использование того же challenge запрещено.
    expect(await fileStore.consumeChallenge("ch-1", "auth", now)).toBeUndefined();
  });
  it("сохраняет и находит ветку Telegram по клиенту и теме", async () => {
    await fileStore.putTgThread({
      clientChatId: "12345",
      topicId: 77,
      clientLabel: "Иван (@ivan)",
      createdAt: new Date().toISOString(),
    });
    expect((await fileStore.getTgThreadByClient("12345"))?.topicId).toBe(77);
    expect((await fileStore.getTgThreadByTopic(77))?.clientChatId).toBe("12345");
    await fileStore.putTgThread({
      clientChatId: "12345",
      topicId: 88,
      clientLabel: "Иван (@ivan)",
      createdAt: new Date().toISOString(),
    });
    expect((await fileStore.getTgThreadByClient("12345"))?.topicId).toBe(88);
    expect(await fileStore.getTgThreadByTopic(77)).toBeUndefined();
  });

  it("проверяет уникальность псевдонима, поиск фото и быстрые выборки", async () => {
    const now = new Date();
    const inv = { codeHash: "h-pseudo-1", inviteeName: "Тест", createdAt: now.toISOString(), expiresAt: new Date(now.getTime() + 60_000).toISOString() };
    const inv2 = { codeHash: "h-pseudo-2", inviteeName: "Тест 2", createdAt: now.toISOString(), expiresAt: new Date(now.getTime() + 60_000).toISOString() };
    await fileStore.addInvite(inv);
    await fileStore.addInvite(inv2);

    const baseMember = {
      id: "m-p1",
      fullName: "Тест Один",
      pseudonym: "Коллекционер",
      email: "one@x.test",
      phone: "+79000000001",
      city: "Екатеринбург",
      occupation: "Часы",
      about: "",
      invitedAs: "Тест",
      status: "active" as const,
      role: "council" as const,
      createdAt: now.toISOString(),
    };
    expect(await fileStore.redeem("h-pseudo-1", baseMember, now)).toBe("ok");
    expect(await fileStore.redeem("h-pseudo-2", { ...baseMember, id: "m-p2", email: "two@x.test", pseudonym: "коллекционер" }, now)).toBe("pseudonym_taken");

    await fileStore.addCredential({ id: "cred-p1", memberId: "m-p1", publicKey: "pk", counter: 0, label: "iPhone · Safari", createdAt: now.toISOString() });
    await fileStore.addCredential({ id: "cred-p2", memberId: "m-p1", publicKey: "pk2", counter: 0, label: "Windows · Chrome", createdAt: now.toISOString() });
    const counts = await fileStore.countCredentialsByMember();
    expect(counts.get("m-p1")).toBe(2);
    expect(await fileStore.deleteCredential("m-p1", "cred-p1")).toBe(true);
    expect(await fileStore.deleteCredential("m-p1", "missing")).toBe(false);
    expect((await fileStore.listCredentials("m-p1")).map((c) => c.id)).toEqual(["cred-p2"]);

    await fileStore.updateMember("m-p1", { totpSecretEnc: "v1.x", totpEnabledAt: now.toISOString(), totpRecoveryHashes: ["h1"] });
    expect((await fileStore.getMember("m-p1"))?.totpSecretEnc).toBe("v1.x");
    await fileStore.updateMember("m-p1", { totpSecretEnc: null, totpEnabledAt: null, totpRecoveryHashes: null });
    expect((await fileStore.getMember("m-p1"))?.totpSecretEnc).toBeNull();
    expect((await fileStore.listCouncilMembers()).some((m) => m.id === "m-p1")).toBe(true);

    await fileStore.addListing({ ...lot(), id: "l-photo", photos: ["/api/file/u/a/photo/p1.jpg"], status: "active" });
    expect((await fileStore.findListingByPhotoUrl("/api/file/u/a/photo/p1.jpg"))?.id).toBe("l-photo");
    expect(await fileStore.findListingByPhotoUrl("/api/file/u/a/photo/missing.jpg")).toBeUndefined();
  });
});

describe("битый файл хранилища", () => {
  it("не читается как пустая база", async () => {
    const { writeFile } = await import("node:fs/promises");
    await writeFile(path.join(process.env.CERTA_DATA_DIR!, "store.json"), "{битый", "utf8");
    await expect(fileStore.isEmpty()).rejects.toThrow();
  });
});
