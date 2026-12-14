// Модель данных хранилища и его контракт. Реализации: файл (разработка) и Postgres (сервер).
import type { Invite } from "../core/invites";
import type { LoginLink } from "../core/entry";
import type { Listing } from "../core/listing";
import type {
  CheckMethod,
  DealDisclosure,
  DealDispute,
  DealDocument,
  DealStage,
  DealTerms,
  ExpertiseRecord,
} from "../core/deal";
import type { Expert } from "../core/expert";

export type Member = {
  id: string;
  fullName: string;
  pseudonym: string;
  email: string;
  phone: string;
  city: string;
  occupation: string;
  about: string;
  // Устаревшее: вход по паролю заменён на passkey; поле остаётся у ранних записей.
  passwordHash?: string;
  invitedAs: string;
  invitedByMemberId?: string;
  invitedByName?: string;
  // KYC проходит сразу после анкеты; доступ к клубу после подтверждения советом.
  status: "awaiting_kyc" | "kyc_submitted" | "active";
  verification?: Verification;
  // След решения совета: кто, когда и как убедился в личности.
  checkedBy?: string;
  checkedAt?: string;
  checkMethod?: CheckMethod;
  checkNote?: string;
  // Роль в клубе: совет подтверждает участников и выдаёт приглашения.
  // expert: даёт оценку и заключения по экспертизе (модуль экспертизы впереди).
  role?: "member" | "expert" | "council";
  activatedAt?: string;
  // Версия сессий: увеличивается при смене пароля, «выйти везде» и блокировке.
  sessionVersion?: number;
  // Второй фактор (TOTP) для кабинета совета: шифрованный секрет, отметка последней проверки и резервные коды.
  totpSecretEnc?: string | null;
  totpPendingEnc?: string | null;
  totpEnabledAt?: string | null;
  totpLastStep?: number | null;
  totpRecoveryHashes?: string[] | null;
  // Блокировка советом: вход и действующие сессии не работают.
  blockedAt?: string | null;
  createdAt: string;
};

export type Verification =
  | { method: "self"; submittedAt: string }
  | { method: "agent"; agentType: string; agentName: string; agentContact: string; submittedAt: string };

// Ключ входа (passkey): публичный ключ устройства участника. Секрет остаётся на устройстве.
export type Credential = {
  id: string; // base64url
  memberId: string;
  publicKey: string; // base64url
  counter: number;
  transports?: string[];
  deviceType?: string;
  backedUp?: boolean;
  label?: string;
  createdAt: string;
};

// Событие журнала клуба: хранится в базе без ограничения срока, видно совету.
export type ClubEvent = {
  id: string;
  at: string;
  type: string;
  text: string;
  memberId?: string;
};

// Отклик на лот или запрос: уходит куратору, он связывает стороны.
export type Inquiry = {
  id: string;
  listingId: string;
  listingKind: "offer" | "request";
  listingTitle: string;
  authorId: string;
  authorPseudonym: string;
  fromId: string;
  fromPseudonym: string;
  message: string;
  status: "new" | "handled";
  // Этап сделки и заметка куратора; у ранних откликов этапа нет (см. stageOf).
  stage?: DealStage;
  note?: string;
  stageAt?: string;
  expertise?: ExpertiseRecord | null;
  terms?: DealTerms;
  docs?: DealDocument[];
  disclosure?: DealDisclosure;
  dispute?: DealDispute | null;
  withdrawnBy?: string;
  withdrawnAt?: string;
  rev?: number;
  createdAt: string;
};

export type WebAuthnChallenge = {
  id: string;
  purpose: "reg" | "auth";
  memberId?: string;
  challenge: string;
  expiresAt: string;
};

export type TgThread = {
  clientChatId: string;
  topicId: number;
  clientLabel: string;
  createdAt: string;
};

export type Store = {
  addListing(l: Listing): Promise<void>;
  getListing(id: string): Promise<Listing | undefined>;
  findListingByPhotoUrl(url: string): Promise<Listing | undefined>;
  listListings(): Promise<Listing[]>;
  withdrawListing(id: string, now: Date): Promise<boolean>;
  withdrawMemberListings(memberId: string, now: Date): Promise<number>;
  // Атомарное изменение лота, только если его статус сейчас один из from: два члена совета не решат один лот дважды.
  // rev: если задан, изменение проходит только при совпадении версии лота.
  updateListingIf(id: string, from: Listing["status"][], patch: Partial<Listing>, rev?: number): Promise<boolean>;
  addInquiry(i: Inquiry): Promise<void>;
  listInquiries(): Promise<Inquiry[]>;
  getInquiry(id: string): Promise<Inquiry | undefined>;
  updateInquiry(
    id: string,
    patch: Partial<
      Pick<
        Inquiry,
        "status" | "stage" | "note" | "stageAt" | "expertise" | "terms" | "docs" | "disclosure" | "dispute" | "withdrawnBy" | "withdrawnAt" | "rev"
      >
    >,
  ): Promise<boolean>;
  updateInquiryIf(
    id: string,
    expectedStage: DealStage,
    patch: Partial<
      Pick<
        Inquiry,
        "status" | "stage" | "note" | "stageAt" | "expertise" | "terms" | "docs" | "disclosure" | "dispute" | "withdrawnBy" | "withdrawnAt" | "rev"
      >
    >,
    rev?: number,
  ): Promise<boolean>;
  addEvent(e: ClubEvent): Promise<void>;
  // Эксперты клуба: профили для вкладки «Эксперты», ведёт совет.
  listExperts(): Promise<Expert[]>;
  getExpert(id: string): Promise<Expert | undefined>;
  putExpert(e: Expert): Promise<void>;
  deleteExpert(id: string): Promise<boolean>;
  // Счётчик попыток в скользящем окне, общий для всех экземпляров сервера. true: попытка разрешена.
  hitLimit(key: string, max: number, windowMs: number, nowMs: number): Promise<boolean>;
  resetLimit(key: string): Promise<void>;
  listEvents(limit: number): Promise<ClubEvent[]>;
  // Отзыв ещё не использованного приглашения.
  revokeInvite(codeHash: string, now: Date): Promise<boolean>;
  // Удаление незавершённой регистрации: только неактивный участник не из совета, вместе с его ключами.
  deleteUnfinishedMember(id: string): Promise<boolean>;
  addCredential(c: Credential): Promise<void>;
  getCredential(id: string): Promise<Credential | undefined>;
  listCredentials(memberId: string): Promise<Credential[]>;
  countCredentialsByMember(): Promise<Map<string, number>>;
  updateCredentialCounter(id: string, counter: number): Promise<void>;
  // Удалить все ключи участника (сброс советом при потере устройств). Возвращает число удалённых.
  deleteCredentials(memberId: string): Promise<number>;
  deleteCredential(memberId: string, credentialId: string): Promise<boolean>;
  getInvite(codeHash: string): Promise<Invite | undefined>;
  listInvites(): Promise<Invite[]>;
  addInvite(invite: Invite): Promise<void>;
  putChallenge(c: WebAuthnChallenge): Promise<void>;
  consumeChallenge(id: string, purpose: WebAuthnChallenge["purpose"], now: Date): Promise<WebAuthnChallenge | undefined>;
  getTgThreadByClient(clientChatId: string): Promise<TgThread | undefined>;
  getTgThreadByTopic(topicId: number): Promise<TgThread | undefined>;
  putTgThread(t: TgThread): Promise<void>;
  // Пустая ли база: нет ни приглашений, ни участников (режим первичной настройки).
  isEmpty(): Promise<boolean>;
  // Атомарно добавляет первое приглашение, только если база пуста.
  addFirstInvite(invite: Invite): Promise<boolean>;
  addLoginLink(link: LoginLink): Promise<void>;
  // Гасит ссылку и возвращает её; повторно по той же ссылке войти нельзя.
  consumeLoginLink(tokenHash: string, now: Date): Promise<LoginLink | undefined>;
  getMember(id: string): Promise<Member | undefined>;
  findByEmail(email: string): Promise<Member | undefined>;
  listMembers(): Promise<Member[]>;
  listCouncilMembers(): Promise<Member[]>;
  updateMember(id: string, patch: Partial<Omit<Member, "id">>): Promise<boolean>;
  submitVerification(id: string, v: Verification): Promise<boolean>;
  // Помечает приглашение использованным и создаёт участника одной операцией.
  redeem(codeHash: string, member: Member, now: Date): Promise<"ok" | "unavailable" | "email_taken" | "pseudonym_taken">;
};
