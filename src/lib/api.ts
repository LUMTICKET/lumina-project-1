import AsyncStorage from "@react-native-async-storage/async-storage";

/**
 * API client for the Lumticket API.
 *
 * This mirrors the wiring of the web app one-to-one: same base URL rule, same
 * session shape, same endpoints, same 401 refresh-and-retry, same error type.
 */

export interface AuthSession {
  token: string;
  refreshToken: string;
  sessionId?: string;
  expiresAt?: string;
  refreshExpiresAt?: string;
}

export interface BusinessType {
  id: number;
  name: string;
  slug: string;
  description?: string;
  isActive?: boolean;
}

export interface AuthUser {
  id: number | string;
  email: string;
  name?: string;
  country?: string;
  businessId?: string;
  phone?: string | null;
  businessType?: BusinessType | string | null;
  isInBusiness?: boolean;
  businessProfileId?: number | string | null;
  businessName?: string | null;
  role?: string | null;
  permissions?: string[];
  twoFactorEnabled?: boolean;
  avatar?: string | null;
  [key: string]: unknown;
}

export type NextStep = "register-business" | "complete-profile" | "dashboard";

export interface SessionPayload extends AuthSession {
  user?: AuthUser;
  nextStep?: NextStep;
}

/** Returned by a password login when the account has two-factor enabled. */
export interface TwoFactorChallenge {
  requires2FA: true;
  userId?: number | string;
  challengeToken: string;
  channel?: "email";
  delivery?: "sent" | "failed";
  expiresIn?: number;
}

export type LoginResult = SessionPayload | TwoFactorChallenge;

export function isTwoFactorChallenge(value: unknown): value is TwoFactorChallenge {
  const candidate = value as TwoFactorChallenge | null;
  return Boolean(candidate && candidate.requires2FA && candidate.challengeToken);
}

export interface BusinessProfile {
  id: number | string;
  businessName: string;
  email: string;
  phone: string;
  address: string;
  city: string;
  country: string;
  type?: string;
  website?: string;
  description?: string;
  isVerified?: boolean;
  [key: string]: unknown;
}

export interface EventSummary {
  id: number | string;
  title: string;
  category: string;
  location: string;
  startsAt: string;
  image?: string | null;
  [key: string]: unknown;
}

export interface EventTicketTypeRow {
  id: number | string;
  name: string;
  price: number;
  currency: string;
  capacity: number;
  remaining: number;
  perks?: string[];
  description?: string | null;
  salesOpensAt?: string | null;
  salesClosesAt?: string | null;
  maxPerPurchase?: number | null;
  [key: string]: unknown;
}

export interface EventDetail extends EventSummary {
  status?: string;
  salesPaused?: boolean;
  description?: string | null;
  organizer?: string | null;
  endsAt?: string | null;
  maxPerUser?: number;
  tickets?: EventTicketTypeRow[];
  [key: string]: unknown;
}

export interface PaymentRecord {
  id: number | string;
  method?: string;
  amount?: number;
  currency?: string;
  status?: string;
  paidAt?: string;
  paymentType?: "ticket-purchase" | "parcel-shipment" | "publishing-fee" | "other";
  metadata?: {
    paymentType?: string;
    intent?: { kind?: string; eventId?: number | string; quantity?: number };
    [key: string]: unknown;
  };
  checkoutUrl?: string;
  [key: string]: unknown;
}

export type PaymentMethod = "card" | "tnm" | "airtel";

export interface TicketTierInput {
  name: string;
  price: number;
  currency: string;
  capacity: number;
  perks: string[];
  description?: string | null;
  salesOpensAt?: string | null;
  salesClosesAt?: string | null;
  maxPerPurchase?: number | null;
}

export interface CreateEventInput {
  businessProfileId: number | string;
  paymentId: number | string;
  title: string;
  subtitle?: string;
  category: "event" | "bus" | "flight" | "tourism";
  organizer?: string;
  description?: string;
  location: string;
  startsAt: string;
  endsAt?: string | null;
  image?: string | null;
  maxPerUser?: number;
  tags?: string[];
  tickets: TicketTierInput[];
}

export interface TeamRole {
  id: number | string;
  name: string;
  description?: string;
  permissions: string[];
  [key: string]: unknown;
}

export interface TeamInvitation {
  id: number | string;
  email: string;
  name: string;
  status?: string;
  roleId?: number | string;
  role?: string;
  emailSent?: boolean;
  [key: string]: unknown;
}

export interface AuditEntry {
  id: number | string;
  action: string;
  createdAt?: string;
  [key: string]: unknown;
}

const SESSION_KEY = "lumticket.auth";
const USER_KEY = "lumticket.user";

export function getApiBaseUrl() {
  return (process.env.EXPO_PUBLIC_API_URL || "https://api.lumticket.com").replace(/\/$/, "");
}

/* ------------------------------- storage -------------------------------- */

export async function getAuthSession(): Promise<AuthSession | null> {
  const raw = await AsyncStorage.getItem(SESSION_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as AuthSession;
  } catch {
    return null;
  }
}

export async function saveAuthSession(session: AuthSession) {
  await AsyncStorage.setItem(SESSION_KEY, JSON.stringify(session));
}

export async function clearAuthSession() {
  clearApiCache();
  await AsyncStorage.multiRemove([SESSION_KEY, USER_KEY, "lumticket.role"]);
}

export async function saveAuthUser(user: AuthUser) {
  await AsyncStorage.setItem(USER_KEY, JSON.stringify(user));
}

export async function getAuthUser(): Promise<AuthUser | null> {
  const raw = await AsyncStorage.getItem(USER_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as AuthUser;
  } catch {
    return null;
  }
}

/** Thrown for any non-2xx API response; `status` separates an expired session (401) from other failures. */
export class ApiError extends Error {
  status: number;
  hint?: string;

  constructor(message: string, status: number, hint?: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.hint = hint;
  }
}

/* -------------------------------- cache --------------------------------- */

/**
 * Every GET is loaded once and kept until something changes: any write
 * (create, edit, delete, pay), a new sign-in, sign-out, or the Refresh button.
 * Screens opened at the same time share one request.
 */
const responseCache = new Map<string, Promise<unknown>>();

export function clearApiCache() {
  responseCache.clear();
}

/** Answers that change on their own, so they are always asked again. */
const LIVE_PATHS = [/paymentId=/, /\/availability/, /\/scan(\?|$)/, /\/api\/checkout\//];

async function cached<T>(path: string, method: string | undefined, load: () => Promise<T>): Promise<T> {
  if (method && method.toUpperCase() !== "GET") {
    clearApiCache();
    try {
      return await load();
    } finally {
      // Drop anything read while the write was still running.
      clearApiCache();
    }
  }
  if (LIVE_PATHS.some((pattern) => pattern.test(path))) return load();

  const hit = responseCache.get(path);
  if (hit) return hit as Promise<T>;
  const request = load();
  responseCache.set(path, request);
  // A failed load is not kept, so the next visit tries again.
  request.catch(() => {
    if (responseCache.get(path) === request) responseCache.delete(path);
  });
  return request;
}

/* ------------------------------- requests ------------------------------- */

async function refreshSession(session: AuthSession): Promise<AuthSession | null> {
  const response = await fetch(`${getApiBaseUrl()}/api/auth/refresh`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ refreshToken: session.refreshToken }),
  }).catch(() => null);
  if (!response || !response.ok) return null;

  const refreshed = (await response.json().catch(() => null)) as AuthSession | null;
  if (!refreshed?.token) return null;
  await saveAuthSession(refreshed);
  return refreshed;
}

function authorizedRequest<T>(
  path: string,
  token: string,
  init: RequestInit = {},
): Promise<T | null> {
  return cached(path, init.method, () => sendAuthorized<T>(path, token, init));
}

async function sendAuthorized<T>(
  path: string,
  token: string,
  init: RequestInit = {},
): Promise<T | null> {
  const send = (bearer: string) =>
    fetch(`${getApiBaseUrl()}${path}`, {
      ...init,
      headers: {
        ...((init.headers as Record<string, string>) ?? {}),
        Authorization: `Bearer ${bearer}`,
        ...(init.body ? { "Content-Type": "application/json" } : {}),
      },
    });

  // Prefer the freshest stored token; on a 401 rotate the refresh token once and retry.
  const session = await getAuthSession();
  let response = await send(session?.token ?? token);
  if (response.status === 401 && session?.refreshToken) {
    const refreshed = await refreshSession(session);
    if (refreshed) response = await send(refreshed.token);
  }

  if (response.status === 404) return null;

  const payload = (await response.json().catch(() => null)) as
    | (T & { message?: string; error?: string; hint?: string })
    | null;

  if (!response.ok) {
    throw new ApiError(
      payload?.message || payload?.error || "Request failed.",
      response.status,
      payload?.hint,
    );
  }

  return payload as T;
}

/** Auth POST/PATCH helper: a bearer token is only sent when supplied. */
export async function authRequest<T>(
  path: string,
  body: Record<string, unknown>,
  options: { method?: "POST" | "PATCH"; token?: string } = {},
): Promise<T> {
  const response = await fetch(`${getApiBaseUrl()}${path}`, {
    method: options.method ?? "POST",
    headers: {
      "Content-Type": "application/json",
      ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
    },
    body: JSON.stringify(body),
  });

  const payload = (await response.json().catch(() => null)) as
    | (T & { message?: string; error?: string })
    | null;

  if (!response.ok) {
    throw new ApiError(
      payload?.message || payload?.error || "Authentication failed. Please try again.",
      response.status,
    );
  }

  return payload as T;
}

export function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  return cached(path, options.method, () => sendApiRequest<T>(path, options));
}

async function sendApiRequest<T>(path: string, options: RequestInit): Promise<T> {
  const session = await getAuthSession();
  const headers = new Headers(options.headers);
  headers.set("Content-Type", "application/json");
  if (session?.token) headers.set("Authorization", `Bearer ${session.token}`);

  let response = await fetch(`${getApiBaseUrl()}${path}`, { ...options, headers });
  if (response.status === 401 && session?.refreshToken) {
    const refreshed = await refreshSession(session);
    if (refreshed) {
      headers.set("Authorization", `Bearer ${refreshed.token}`);
      response = await fetch(`${getApiBaseUrl()}${path}`, { ...options, headers });
    }
  }

  const payload = (await response.json().catch(() => null)) as
    | (T & { message?: string; error?: string; hint?: string })
    | null;
  if (!response.ok) {
    throw new ApiError(
      payload?.message || payload?.error || `Request failed (${response.status}).`,
      response.status,
      payload?.hint,
    );
  }
  return payload as T;
}

export function publicApiRequest<T>(path: string): Promise<T> {
  return cached(path, "GET", () => sendPublicRequest<T>(path));
}

async function sendPublicRequest<T>(path: string): Promise<T> {
  const response = await fetch(`${getApiBaseUrl()}${path}`);
  const payload = (await response.json().catch(() => null)) as
    | (T & { message?: string; error?: string })
    | null;
  if (!response.ok) {
    throw new ApiError(
      payload?.message || payload?.error || `Request failed (${response.status}).`,
      response.status,
    );
  }
  return payload as T;
}

/* --------------------------------- auth --------------------------------- */

export async function signup(
  email: string,
  password: string,
  name: string,
  businessType?: string,
): Promise<SessionPayload> {
  const payload = await authRequest<SessionPayload>("/api/auth/signup", {
    email: email.trim().toLowerCase(),
    password,
    name: name.trim(),
    ...(businessType ? { businessType } : {}),
  });
  return completeAuth(payload);
}

export async function login(email: string, password: string): Promise<LoginResult> {
  const payload = await authRequest<LoginResult>("/api/auth/login", {
    identifier: email.trim(),
    email: email.trim().toLowerCase(),
    password,
  });
  // Accounts with two-factor enabled get a challenge instead of a session.
  if (isTwoFactorChallenge(payload)) return payload;
  return completeAuth(payload);
}

/** Second login step: exchange the emailed 6-digit code for a session. */
export async function verifyTwoFactor(challengeToken: string, code: string): Promise<SessionPayload> {
  const payload = await authRequest<SessionPayload>("/api/auth/2fa", {
    challengeToken,
    code: code.trim(),
  });
  return completeAuth(payload);
}

/** Email a fresh code for a still-valid challenge. */
export function resendTwoFactor(challengeToken: string) {
  return authRequest<TwoFactorChallenge>("/api/auth/2fa/resend", { challengeToken });
}

export async function googleAuth(
  idToken: string,
  email: string,
  name: string,
  avatar: string,
  businessType?: string,
): Promise<SessionPayload> {
  const payload = await authRequest<SessionPayload>("/api/auth/google", {
    idToken,
    email,
    name,
    avatar,
    ...(businessType ? { businessType } : {}),
  });
  return completeAuth(payload);
}

async function completeAuth(payload: SessionPayload): Promise<SessionPayload> {
  clearApiCache(); // never show one account's data to the next
  if (payload?.token) await saveAuthSession(payload);
  if (payload?.user) await saveAuthUser(payload.user);
  return payload;
}

export function getCurrentUser(token: string) {
  return authorizedRequest<AuthUser>("/api/auth/me", token);
}

export async function logoutSession(token: string) {
  try {
    await fetch(`${getApiBaseUrl()}/api/auth/logout`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
    });
  } catch {
    // Best effort: clearing the local session still signs the user out.
  }
}

export function decodeJwtPayload(token: string): Record<string, unknown> {
  try {
    const base64 = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const json = decodeURIComponent(
      atob(base64)
        .split("")
        .map((c) => "%" + ("00" + c.charCodeAt(0).toString(16)).slice(-2))
        .join(""),
    );
    return JSON.parse(json);
  } catch {
    return {};
  }
}

/* ----------------------------- business (KYB) --------------------------- */

export function getBusinessProfile(token: string) {
  return authorizedRequest<BusinessProfile>("/api/kyb", token);
}

export function createBusinessProfile(
  token: string,
  profile: Omit<BusinessProfile, "id">,
) {
  return authorizedRequest<BusinessProfile>("/api/kyb", token, {
    method: "POST",
    body: JSON.stringify(profile),
  });
}

export function updateBusinessProfile(
  token: string,
  id: number | string,
  patch: Partial<BusinessProfile>,
) {
  return authorizedRequest<BusinessProfile>(`/api/kyb/${id}`, token, {
    method: "PUT",
    body: JSON.stringify(patch),
  });
}

/** Business registration used by the onboarding wizard (Services → Account → Business → Documents). */
export interface RegisterBusinessInput {
  businessType: string;
  businessName: string;
  tradingName?: string;
  type: "company" | "individual";
  contactName?: string;
  email?: string;
  phone?: string;
  country?: string;
  city?: string;
}

export async function registerBusiness(input: RegisterBusinessInput): Promise<BusinessProfile> {
  const result = await apiRequest<BusinessProfile & { user?: AuthUser }>("/api/business/register", {
    method: "POST",
    body: JSON.stringify(input),
  });
  if (result?.user) await saveAuthUser(result.user);
  return result;
}

/** A verification document uploaded from the business onboarding Documents step. */
export interface BusinessDocument {
  id: number;
  type: string;
  title: string;
  fileName?: string | null;
  mimeType?: string;
  sizeBytes?: number;
  status: "pending" | "approved" | "rejected";
  uploadedAt?: string;
  url?: string;
}

export async function listBusinessDocuments(): Promise<BusinessDocument[]> {
  const result = await apiRequest<{ documents: BusinessDocument[] }>("/api/kyb/documents");
  return result?.documents ?? [];
}

export async function uploadBusinessDocument(input: {
  type: string;
  title: string;
  fileName: string;
  mimeType: string;
  /** Web: a File/Blob. Native: { uri, name, type } from expo-document-picker. */
  file: Blob | { uri: string; name: string; type: string };
}): Promise<BusinessDocument> {
  const form = new FormData();
  form.append("type", input.type);
  form.append("title", input.title);
  if (typeof Blob !== "undefined" && input.file instanceof Blob) {
    form.append("file", input.file, input.fileName);
  } else {
    form.append("file", input.file as unknown as Blob);
  }

  const session = await getAuthSession();
  const send = (token: string) =>
    fetch(`${getApiBaseUrl()}/api/kyb/documents`, {
      method: "POST",
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      body: form,
    });
  let response = await send(session?.token ?? "");
  if (response.status === 401 && session?.refreshToken) {
    const refreshed = await refreshSession(session);
    if (refreshed) response = await send(refreshed.token);
  }
  clearApiCache();
  const payload = (await response.json().catch(() => null)) as
    | (BusinessDocument & { error?: string; message?: string })
    | null;
  if (!response.ok) {
    throw new ApiError(payload?.error || payload?.message || "Could not upload the document.", response.status);
  }
  return payload as BusinessDocument;
}

export function deleteBusinessDocument(id: number | string) {
  return apiRequest<{ success: boolean }>(`/api/kyb/documents?id=${encodeURIComponent(String(id))}`, {
    method: "DELETE",
  });
}

/* -------------------------------- events -------------------------------- */

export async function listEvents(token: string, businessProfileId: number | string) {
  const result = await authorizedRequest<EventSummary[]>(
    `/api/events?businessProfileId=${businessProfileId}`,
    token,
  );
  return result ?? [];
}

/** Full event with its ticket types — the list endpoint omits the tickets. */
export function getEvent(token: string, id: number | string) {
  return authorizedRequest<EventDetail>(`/api/events/${id}`, token);
}

export function createEventListing(token: string, payload: CreateEventInput) {
  return authorizedRequest<EventSummary>("/api/events", token, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updateEventPoster(token: string, id: number | string, image: string | null) {
  return authorizedRequest<EventSummary>(`/api/events/${id}`, token, {
    method: "PUT",
    body: JSON.stringify({ image }),
  });
}

export function extendEventDate(
  token: string,
  id: number | string,
  payload: { startsAt?: string; endsAt?: string | null },
) {
  return authorizedRequest<EventDetail>(`/api/events/${id}`, token, {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

export function deleteEventListing(token: string, id: number | string) {
  return authorizedRequest<{ success: boolean; deleted?: boolean; cancelled?: boolean; message?: string }>(
    `/api/events/${id}`,
    token,
    { method: "DELETE" },
  );
}

/* ------------------------------- payments ------------------------------- */

/** Fee charged to publish one listing; the API enforces it when the listing is created. */
export function getPublishingFee() {
  return publicApiRequest<{ amount: number; currency: string; paidTo?: string; commissionRate?: number }>(
    "/api/payments/publishing-fee",
  );
}

export function startPublishingPayment(
  token: string,
  payload: {
    businessProfileId: number | string;
    amount?: number;
    method: PaymentMethod;
    phone?: string;
    description?: string;
  },
) {
  return authorizedRequest<PaymentRecord>("/api/payments/paychangu", token, {
    method: "POST",
    body: JSON.stringify({ ...payload, currency: "MWK" }),
  });
}

export function getPayment(
  token: string,
  businessProfileId: number | string,
  paymentId: number | string,
) {
  return authorizedRequest<PaymentRecord>(
    `/api/payments/paychangu?businessProfileId=${businessProfileId}&paymentId=${paymentId}`,
    token,
  );
}

/** Polls until PayChangu confirms the payment. A timeout is not a failure. */
export async function waitForPayment(
  token: string,
  businessProfileId: number | string,
  paymentId: number | string,
  { timeoutMs = 180_000, intervalMs = 3_000 }: { timeoutMs?: number; intervalMs?: number } = {},
): Promise<"succeeded" | "failed" | "reversed" | "timeout"> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
    try {
      const payment = await getPayment(token, businessProfileId, paymentId);
      if (payment?.status === "succeeded" || payment?.status === "failed" || payment?.status === "reversed") {
        clearApiCache(); // the money moved, so lists are out of date
        return payment.status;
      }
    } catch (error) {
      if (error instanceof ApiError && (error.status === 401 || error.status === 403)) throw error;
      // Transient error: keep polling.
    }
  }
  return "timeout";
}

export async function listPayments(token: string, businessProfileId: number | string) {
  const result = await authorizedRequest<PaymentRecord[]>(
    `/api/payments/paychangu?businessProfileId=${businessProfileId}`,
    token,
  );
  return result ?? [];
}

/** Simulation provider used by the Expo publishing flow before a real provider is set. */
export async function simulatePayment(
  token: string,
  businessProfileId: number | string,
  amount: number,
  currency: string,
  method: PaymentMethod,
) {
  const result = await authorizedRequest<PaymentRecord>("/api/payments/simulate", token, {
    method: "POST",
    body: JSON.stringify({ businessProfileId, amount, currency, method }),
  });
  if (!result?.id) throw new Error("Payment was not created.");
  return result;
}

/* --------------------------------- team --------------------------------- */

export async function listTeamRoles(token: string, businessProfileId: number | string) {
  const result = await authorizedRequest<TeamRole[]>(
    `/api/team/roles?businessProfileId=${businessProfileId}`,
    token,
  );
  return result ?? [];
}

export function createTeamRole(
  token: string,
  payload: {
    businessProfileId: number | string;
    name: string;
    description?: string;
    permissions: string[];
  },
) {
  return authorizedRequest<TeamRole>("/api/team/roles", token, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function listTeamInvitations(token: string, businessProfileId: number | string) {
  const result = await authorizedRequest<TeamInvitation[]>(
    `/api/team/invitations?businessProfileId=${businessProfileId}`,
    token,
  );
  return result ?? [];
}

export function createTeamInvitation(
  token: string,
  payload: {
    businessProfileId: number | string;
    email: string;
    name: string;
    roleId?: number | string;
    role?: string;
    expiresInDays?: number;
    tabs?: string[];
  },
) {
  return authorizedRequest<TeamInvitation>("/api/team/invitations", token, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function acceptTeamInvitation(token: string, invitationToken: string) {
  return authorizedRequest<{ success?: boolean }>(
    `/api/team/invitations/${invitationToken}`,
    token,
    { method: "POST" },
  );
}

/* -------------------------------- audit --------------------------------- */

export async function listAuditLog(token: string, businessProfileId: number | string) {
  const result = await authorizedRequest<AuditEntry[]>(
    `/api/audit?businessProfileId=${businessProfileId}`,
    token,
  );
  return result ?? [];
}

/* ------------------------------- payouts -------------------------------- */

export interface PayoutDetails {
  configured: boolean;
  method: "tnm" | "airtel" | "bank" | null;
  accountName: string | null;
  accountNumber: string | null;
  bankUuid: string | null;
}

export function getPayoutDetails() {
  return apiRequest<PayoutDetails>("/api/business/payout-details");
}

export function savePayoutDetails(payload: {
  method: "tnm" | "airtel" | "bank";
  accountName: string;
  accountNumber: string;
  bankUuid?: string;
}) {
  return apiRequest<PayoutDetails>("/api/business/payout-details", {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

export async function listPayoutBanks() {
  const r = await apiRequest<{ banks: { uuid: string; name: string }[] }>("/api/business/payout-banks");
  return r?.banks ?? [];
}

export interface PayoutRow {
  id: number;
  grossAmount: number;
  commissionRate: string;
  commissionAmount: number;
  netAmount: number;
  currency: string;
  tier: "small" | "standard" | "premium";
  status: "pending" | "needs-details" | "sending" | "sent" | "paid" | "failed";
  createdAt: string;
}

export async function listPayouts() {
  const r = await apiRequest<{ payouts: PayoutRow[] }>("/api/finance/payouts");
  return r?.payouts ?? [];
}

/* --------------------- merchant account & commission --------------------- */

/** The business's own PayChangu merchant account. Secrets are only ever sent as a hint. */
export interface MerchantSettings {
  mode: "business" | "platform";
  configured: boolean;
  ownAccountReady: boolean;
  status: "pending" | "active" | "invalid" | "not-set";
  lastError?: string | null;
  keySet: boolean;
  keyHint?: string | null;
  keyMode?: "test" | "live" | null;
  webhookSecretSet: boolean;
  accountName?: string | null;
  mobileMoneyNumber?: string | null;
  mobileMoneyOperator?: "tnm" | "airtel" | null;
  verifiedAt?: string | null;
  updatedAt?: string | null;
  commission: {
    rate: number;
    rateSource: "platform" | "business";
    totalOwed: number;
    currency: string;
    dueDays: number;
    howItWorks: string;
  };
  publishingFee: { amount: number; currency: string; paidTo: string };
  platformAccount: { name: string; role: string };
  businessName: string;
}

export function getMerchantSettings() {
  return apiRequest<MerchantSettings>("/api/business/payment-settings");
}

export function saveMerchantSettings(payload: {
  secretKey?: string;
  webhookSecret?: string;
  accountName?: string;
  mobileMoneyNumber?: string;
  mobileMoneyOperator?: "tnm" | "airtel";
}) {
  return apiRequest<MerchantSettings>("/api/business/payment-settings", {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

export function disconnectMerchantAccount() {
  return apiRequest<MerchantSettings>("/api/business/payment-settings", { method: "DELETE" });
}

export interface CommissionCharge {
  id: number;
  paymentId: number;
  grossAmount: number;
  rate: string;
  amount: number;
  currency: string;
  description?: string | null;
  createdAt: string;
}

export interface CommissionInvoice {
  id: number;
  invoiceNumber: string;
  periodStart: string;
  periodEnd: string;
  grossSales: number;
  commissionRate: string;
  amount: number;
  currency: string;
  status: "open" | "sent" | "paid" | "void";
  dueAt?: string | null;
  issuedAt?: string | null;
  paidAt?: string | null;
  lines?: CommissionCharge[];
}

export interface CommissionInvoiceList {
  invoices: CommissionInvoice[];
  totalOwed: number;
  paidTotal: number;
  currency: string;
  summary: {
    rate: number;
    rateSource: "platform" | "business";
    totalOwed: number;
    currency: string;
    dueDays: number;
  };
  payTo: { name: string };
  note: string;
}

export async function listCommissionInvoices() {
  const r = await apiRequest<CommissionInvoiceList>("/api/finance/commission-invoices");
  return {
    invoices: r?.invoices ?? [],
    totalOwed: r?.totalOwed ?? 0,
    paidTotal: r?.paidTotal ?? 0,
    currency: r?.currency ?? "MWK",
    summary: r?.summary ?? { rate: 0, rateSource: "platform", totalOwed: 0, currency: "MWK", dueDays: 7 },
    payTo: r?.payTo ?? { name: "Lumticket" },
    note: r?.note ?? "",
  };
}

export async function issueCommissionInvoice() {
  const r = await apiRequest<{ invoice: CommissionInvoice }>("/api/finance/commission-invoices", { method: "POST" });
  return r?.invoice ?? null;
}

export function payCommissionInvoice(
  invoiceId: number | string,
  payload: { method: PaymentMethod; phone?: string },
) {
  return apiRequest<PaymentRecord & { invoiceNumber?: string }>(
    `/api/finance/commission-invoices/${invoiceId}/pay`,
    { method: "POST", body: JSON.stringify(payload) },
  );
}

/** Polls an invoice payment until PayChangu settles it. A timeout is not a failure. */
export async function waitForCommissionPayment(
  invoiceId: number | string,
  paymentId: number | string,
  { timeoutMs = 180_000, intervalMs = 3_000 }: { timeoutMs?: number; intervalMs?: number } = {},
): Promise<"succeeded" | "failed" | "timeout"> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
    try {
      const r = await apiRequest<{ status: string }>(
        `/api/finance/commission-invoices/${invoiceId}/pay?paymentId=${paymentId}`,
      );
      if (r?.status === "succeeded" || r?.status === "failed") {
        clearApiCache();
        return r.status as "succeeded" | "failed";
      }
    } catch (error) {
      if (error instanceof ApiError && (error.status === 401 || error.status === 403)) throw error;
    }
  }
  return "timeout";
}

/* ------------------------------- catalog -------------------------------- */

/** The active business types a new account can pick. */
export async function listBusinessTypes() {
  const result = await publicApiRequest<{ businessTypes: BusinessType[] }>("/api/business-types");
  return (result?.businessTypes ?? []).filter((type) => type.isActive !== false);
}

/** Public catalogue of events on sale, used by the point-of-sale page. */
export async function listCatalogEvents() {
  const result = await publicApiRequest<{ events: EventSummary[] }>("/api/catalog/events");
  return result?.events ?? [];
}

/* --------------------------- forgot password --------------------------- */

/** Step 1 answer: the code was emailed to the address on the account. */
export interface PasswordResetChallenge {
  sent: true;
  challengeToken: string;
  expiresIn?: number;
  maskedDestination?: string;
}

/** Step 2 answer: proof (15 minutes, single use) that the code was right. */
export interface PasswordResetProof {
  resetToken: string;
  expiresIn?: number;
}

/** Step 1: email a 6-digit reset code. The answer never reveals whether the account exists. */
export function requestPasswordReset(identifier: string) {
  return authRequest<PasswordResetChallenge>("/api/auth/forgot-password", {
    identifier: identifier.trim(),
  });
}

/** Step 2: exchange the emailed 6-digit code for a reset proof. */
export function verifyPasswordResetCode(challengeToken: string, code: string) {
  return authRequest<PasswordResetProof>("/api/auth/forgot-password/verify", {
    challengeToken,
    code: code.trim(),
  });
}

/** Step 3: save the new password. The API signs every old session out. */
export function resetPassword(resetToken: string, newPassword: string) {
  return authRequest<{ success: true }>("/api/auth/reset-password", {
    resetToken,
    newPassword,
  });
}

/* --------------------------- parcel services --------------------------- */

export interface ParcelServiceBranch {
  name: string;
  address: string;
  city?: string | null;
  phone?: string | null;
  hours?: string | null;
}

export interface ParcelServiceRecord {
  id: number;
  businessProfileId: number;
  name: string;
  description: string;
  originCoverage: string[];
  destinationCoverage: string[];
  acceptedParcelCategories: string[];
  prohibitedItemsPolicy: string;
  pricingModel: "base_per_kg" | "flat" | "distance";
  baseFee: number;
  perKgFee: number;
  perKmFee: number;
  pickupSurcharge: number;
  handlingFee: number;
  insuranceRatePercent: number;
  currency: string;
  minimumWeightKg: number;
  maximumWeightKg: number;
  expectedDeliveryMinDays: number;
  expectedDeliveryMaxDays: number;
  operatingDays: string[];
  branches: ParcelServiceBranch[];
  contactName: string;
  contactPhone: string;
  cancellationPolicy: string;
  failedDeliveryPolicy: string;
  refundPolicy: string;
  maxLengthCm: number | null;
  maxWidthCm: number | null;
  maxHeightCm: number | null;
  declaredValueLimit: number | null;
  pickupEnabled: boolean;
  localDelivery: boolean;
  dailyCapacity: number | null;
  image: string | null;
  tags: string[];
  status: string;
  publishingPaymentId: number | null;
  publishedAt: string | null;
  pausedAt: string | null;
  archivedAt: string | null;
  rejectedReason: string | null;
  createdAt: string;
  updatedAt: string;
  shipmentCount?: number;
}

export interface ParcelServiceReadiness {
  kybVerified: boolean;
  businessActive: boolean;
  merchantReady: boolean;
  merchantStatus: string;
  canPublish: boolean;
  publishingFee: number;
  issues: string[];
}

export interface ParcelPublishingPayment {
  id: number;
  status: string;
  amount: number;
  currency: string;
  method: string;
  reference: string;
  paidAt?: string | null;
  createdAt: string;
  metadata?: Record<string, unknown>;
}

export interface ParcelServiceDetail {
  parcelService: ParcelServiceRecord;
  readiness: ParcelServiceReadiness;
  publishingPayments: ParcelPublishingPayment[];
  republishRequired?: boolean;
  changes?: string[];
}

export function listParcelServices() {
  return apiRequest<{ parcelServices: ParcelServiceRecord[]; readiness: ParcelServiceReadiness }>("/api/parcel-services");
}

export function getParcelService(id: number | string) {
  return apiRequest<ParcelServiceDetail>(`/api/parcel-services/${id}`);
}

export function saveParcelService(id: number | string | null, payload: Record<string, unknown>) {
  return apiRequest<ParcelServiceDetail>(id ? `/api/parcel-services/${id}` : "/api/parcel-services", {
    method: id ? "PUT" : "POST",
    body: JSON.stringify(payload),
  });
}

export function archiveParcelService(id: number | string) {
  return apiRequest<{ success: boolean; parcelService: ParcelServiceRecord }>(`/api/parcel-services/${id}`, {
    method: "DELETE",
  });
}

export function pauseParcelService(id: number | string) {
  return apiRequest<{ parcelService: ParcelServiceRecord }>(`/api/parcel-services/${id}/pause`, { method: "POST" });
}

export function resumeParcelService(id: number | string) {
  return apiRequest<{ parcelService: ParcelServiceRecord; readiness?: ParcelServiceReadiness }>(
    `/api/parcel-services/${id}/resume`,
    { method: "POST" },
  );
}

export function startParcelServicePublishingPayment(
  id: number | string,
  payload: { method: PaymentMethod; phone: string; currency?: string },
) {
  return apiRequest<PaymentRecord & { fee?: number }>(`/api/parcel-services/${id}/publishing-payment`, {
    method: "POST",
    body: JSON.stringify({ ...payload, currency: "MWK" }),
  });
}

export function getParcelPublishingPayment(id: number | string, paymentId: number | string) {
  return apiRequest<ParcelPublishingPayment>(
    `/api/parcel-services/${id}/publishing-payment?paymentId=${encodeURIComponent(String(paymentId))}`,
  );
}

export function publishParcelService(id: number | string, paymentId?: number | string | null) {
  return apiRequest<ParcelServiceDetail & { paymentId?: number }>(`/api/parcel-services/${id}/publish`, {
    method: "POST",
    body: JSON.stringify(paymentId ? { paymentId } : {}),
  });
}

/* --------------------------- flights --------------------------- */

export interface AirportRecord {
  code: string;
  businessProfileId?: number | null;
  isShared?: boolean;
  icao?: string | null;
  name: string;
  city: string;
  country: string;
  timezone: string;
  terminals?: string[];
  isActive?: boolean;
}

export interface FlightSeatRecord {
  seatNumber: string;
  row: number;
  column: string;
  cabinClass: "economy" | "premium_economy" | "business" | "first";
  position?: "window" | "middle" | "aisle" | "none";
  exitRow?: boolean;
  extraLegroom?: boolean;
  blocked?: boolean;
}

export interface FlightAircraftRecord {
  id: number;
  businessProfileId: number;
  registration: string;
  model: string | null;
  displayName: string | null;
  status: "active" | "inactive";
  seats: FlightSeatRecord[];
  seatsVersion: number;
  capacity: number;
  cabinCounts: Record<string, number>;
  createdAt?: string;
  updatedAt?: string;
}

export interface FlightRouteRecord {
  id: number;
  businessProfileId: number;
  routeCode: string | null;
  originCode: string;
  destinationCode: string;
  origin?: { code: string; name: string; city: string; timezone: string } | null;
  destination?: { code: string; name: string; city: string; timezone: string } | null;
  durationMinutes: number;
  description: string | null;
  isActive: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export type FlightCabinClass = "economy" | "premium_economy" | "business" | "first";

export interface FlightFareRecord {
  id: number;
  flightId: number;
  cabinClass: FlightCabinClass;
  cabinLabel?: string;
  fareName: string;
  fareBasis: string;
  price: number;
  currency: string;
  seatsAllocated: number;
  bookedCount: number;
  remainingSeats: number;
  checkedBaggageKg: number;
  cabinBaggageKg: number;
  refundable: boolean;
  changeable: boolean;
  changeFee: number;
  seatSelection: boolean;
  salesOpenAt?: string | null;
  salesCloseAt?: string | null;
  maxPassengersPerBooking: number;
}

export interface FlightRecord {
  id: number;
  businessProfileId: number;
  flightNumber: string;
  routeId: number;
  aircraftId: number | null;
  originCode: string;
  destinationCode: string;
  origin?: AirportRecord | null;
  destination?: AirportRecord | null;
  departureAt: string;
  arrivalAt: string;
  bookingOpensAt?: string | null;
  bookingClosesAt?: string | null;
  checkinOpensAt?: string | null;
  checkinClosesAt?: string | null;
  boardingOpensAt?: string | null;
  boardingClosesAt?: string | null;
  status: string;
  operationStatus: string;
  delayMinutes: number;
  disruptionReason?: string | null;
  image: string | null;
  tags: string[];
  fares: FlightFareRecord[];
  passengerCount?: number;
  bookedCount?: number;
  aircraft?: FlightAircraftRecord | null;
  route?: { id: number; routeCode: string | null; durationMinutes: number } | null;
  publishingPaymentId?: number | null;
  publishedAt?: string | null;
  pausedAt?: string | null;
  archivedAt?: string | null;
  rejectedReason?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface FlightPublishingPayment {
  id: number;
  status: string;
  amount: number;
  currency: string;
  method: string;
  reference: string;
  paidAt?: string | null;
  createdAt: string;
  metadata?: Record<string, unknown>;
}

export interface FlightReadiness {
  kybVerified: boolean;
  businessActive: boolean;
  merchantReady: boolean;
  merchantStatus: string;
  canPublish: boolean;
  publishingFee: number;
  issues: string[];
}

export interface FlightDetail {
  flight: FlightRecord;
  readiness: FlightReadiness;
  publishingPayments: FlightPublishingPayment[];
  republishRequired?: boolean;
  changes?: string[];
}

export interface FlightManifestPassenger {
  id: number;
  bookingId: number;
  bookingReference: string;
  bookingStatus: string;
  cabinClass: string;
  name: string;
  passengerType: string;
  seatNumber: string | null;
  ticketNumber: string;
  boardingToken: string;
  status: string;
  checkedInAt: string | null;
  boardedAt: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
}

export interface FlightManifest {
  flight: {
    id: number;
    flightNumber: string;
    originCode: string;
    destinationCode: string;
    departureAt: string;
    arrivalAt: string;
    status: string;
    operationStatus: string;
    delayMinutes: number;
    disruptionReason: string | null;
  };
  counts: { booked: number; checkedIn: number; boarded: number; notBoarded: number };
  passengers: FlightManifestPassenger[];
}

export function listFlights() {
  return apiRequest<{ flights: FlightRecord[]; readiness: FlightReadiness }>("/api/flights");
}

export function getFlight(id: number | string) {
  return apiRequest<FlightDetail>(`/api/flights/${id}`);
}

export function saveFlight(id: number | string | null, payload: Record<string, unknown>) {
  return apiRequest<FlightDetail>(id ? `/api/flights/${id}` : "/api/flights", {
    method: id ? "PUT" : "POST",
    body: JSON.stringify(payload),
  });
}

export function archiveFlight(id: number | string) {
  return apiRequest<{ success: boolean; flight: FlightRecord }>(`/api/flights/${id}`, { method: "DELETE" });
}

export function pauseFlight(id: number | string) {
  return apiRequest<{ flight: FlightRecord }>(`/api/flights/${id}/pause`, { method: "POST" });
}

export function resumeFlight(id: number | string) {
  return apiRequest<{ flight: FlightRecord; readiness?: FlightReadiness }>(`/api/flights/${id}/resume`, { method: "POST" });
}

export function startFlightPublishingPayment(
  id: number | string,
  payload: { method: PaymentMethod; phone: string; currency?: string },
) {
  return apiRequest<PaymentRecord & { fee?: number }>(`/api/flights/${id}/publishing-payment`, {
    method: "POST",
    body: JSON.stringify({ ...payload, currency: "MWK" }),
  });
}

export function getFlightPublishingPayment(id: number | string, paymentId: number | string) {
  return apiRequest<FlightPublishingPayment>(
    `/api/flights/${id}/publishing-payment?paymentId=${encodeURIComponent(String(paymentId))}`,
  );
}

export function publishFlight(id: number | string, paymentId?: number | string | null) {
  return apiRequest<FlightDetail & { paymentId?: number }>(`/api/flights/${id}/publish`, {
    method: "POST",
    body: JSON.stringify(paymentId ? { paymentId } : {}),
  });
}

export function listAirports(includeInactive = false) {
  return apiRequest<{ airports: AirportRecord[] }>(
    includeInactive ? "/api/flights/airports?includeInactive=1" : "/api/flights/airports",
  );
}

export function saveAirport(code: string | null, payload: Record<string, unknown>) {
  return apiRequest<{ airport: AirportRecord }>(
    code ? `/api/flights/airports/${encodeURIComponent(code)}` : "/api/flights/airports",
    {
      method: code ? "PUT" : "POST",
      body: JSON.stringify(payload),
    },
  );
}

export function deleteAirport(code: string) {
  return apiRequest<{ success: boolean }>(`/api/flights/airports/${encodeURIComponent(code)}`, { method: "DELETE" });
}

export function listFlightAircraft() {
  return apiRequest<{ aircraft: FlightAircraftRecord[] }>("/api/flights/aircraft");
}

export function saveFlightAircraft(id: number | string | null, payload: Record<string, unknown>) {
  return apiRequest<{ aircraft: FlightAircraftRecord }>(id ? `/api/flights/aircraft/${id}` : "/api/flights/aircraft", {
    method: id ? "PUT" : "POST",
    body: JSON.stringify(payload),
  });
}

export function deleteFlightAircraft(id: number | string) {
  return apiRequest<{ success: boolean }>(`/api/flights/aircraft/${id}`, { method: "DELETE" });
}

export function listFlightRoutes() {
  return apiRequest<{ routes: FlightRouteRecord[] }>("/api/flights/routes");
}

export function saveFlightRoute(id: number | string | null, payload: Record<string, unknown>) {
  return apiRequest<{ route: FlightRouteRecord }>(id ? `/api/flights/routes/${id}` : "/api/flights/routes", {
    method: id ? "PUT" : "POST",
    body: JSON.stringify(payload),
  });
}

export function deleteFlightRoute(id: number | string) {
  return apiRequest<{ success: boolean }>(`/api/flights/routes/${id}`, { method: "DELETE" });
}

export function getFlightManifest(id: number | string) {
  return apiRequest<FlightManifest>(`/api/flights/${id}/manifest`);
}

export function checkInFlightPassenger(reference: string, passengerId: number | string) {
  return apiRequest<{ passengerId: number; boardingPass: Record<string, unknown> }>(
    `/api/flights/bookings/${encodeURIComponent(reference)}/check-in`,
    { method: "POST", body: JSON.stringify({ passengerId }) },
  );
}

export function scanFlightBoarding(id: number | string, token: string, device?: string) {
  return apiRequest<{
    result: string;
    message: string;
    passenger?: { id: number; name: string; seatNumber?: string | null; status: string };
  }>(`/api/flights/${id}/boarding/scan`, {
    method: "POST",
    body: JSON.stringify({ token, ...(device ? { device } : {}) }),
  });
}

export function runFlightOperation(
  id: number | string,
  action: "open-boarding" | "close-boarding" | "delay" | "cancel" | "depart" | "arrive" | "complete",
  payload: Record<string, unknown> = {},
) {
  return apiRequest<{ flight: FlightRecord }>(`/api/flights/${id}/operation`, {
    method: "POST",
    body: JSON.stringify({ action, ...payload }),
  });
}

/** Saves the business type chosen after sign-in (the business type page). */
export async function setBusinessType(token: string, businessType: string): Promise<AuthUser | null> {
  const result = await authorizedRequest<{ user: AuthUser }>("/api/auth/signup", token, {
    method: "PATCH",
    body: JSON.stringify({ businessType }),
  });
  return result?.user ?? null;
}

/* --------------------------- event editing --------------------------- */

export interface UpdateEventInput {
  title?: string;
  subtitle?: string | null;
  category?: "event" | "bus" | "flight" | "tourism";
  organizer?: string;
  description?: string;
  location?: string;
  venue?: string | null;
  city?: string | null;
  startsAt?: string;
  endsAt?: string | null;
  maxPerUser?: number;
  tags?: string[];
  image?: string | null;
  salesPaused?: boolean;
  tickets?: (Partial<TicketTierInput> & { id?: number | string; name: string })[];
}

/** Edits a published listing. The publishing fee was paid when it was created, so this is free. */
export function updateEventListing(token: string, id: number | string, patch: UpdateEventInput) {
  return authorizedRequest<EventDetail>(`/api/events/${id}`, token, {
    method: "PUT",
    body: JSON.stringify(patch),
  });
}

export interface DraftEventInput {
  businessProfileId: number | string;
  title: string;
  category?: "event" | "bus" | "flight" | "tourism";
  organizer?: string;
  description?: string;
  location: string;
  startsAt: string;
  endsAt?: string | null;
  image?: string | null;
  maxPerUser?: number;
  tags?: string[];
  tickets: TicketTierInput[];
}

/** Saves an event as a draft. No publishing fee is paid yet. */
export function createEventDraft(token: string, payload: DraftEventInput) {
  return authorizedRequest<EventDetail>("/api/events/draft", token, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

/** Publishes a draft (or republishes a cancelled one) after the publishing fee is paid. */
export function publishEventDraft(
  token: string,
  id: number | string,
  payload: { paymentId: number | string; title?: string; location?: string; startsAt?: string; tickets?: (Partial<TicketTierInput> & { id?: number | string; name: string })[] },
) {
  return authorizedRequest<EventDetail>(`/api/events/${id}/republish`, token, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

/** Copies an event into a new draft. Nothing is published yet. */
export function duplicateEvent(token: string, id: number | string) {
  return authorizedRequest<EventDetail>(`/api/events/${id}/duplicate`, token, {
    method: "POST",
    body: JSON.stringify({}),
  });
}

/* --------------------------- event orders --------------------------- */

export interface EventTicketInstance {
  id: number | string;
  reference: string;
  status: string;
  checkedInAt?: string | null;
  scannedBy?: number | string | null;
  entrance?: string | null;
  [key: string]: unknown;
}

export interface EventOrder {
  id: number | string;
  reference: string;
  ticketTypeId?: number | string | null;
  ticketName?: string | null;
  quantity: number;
  amount: number;
  currency: string;
  status: string;
  createdAt: string;
  buyer: { name?: string | null; email?: string | null; phone?: string | null };
  payment: { id: number | string; reference: string; method?: string; status?: string; paidAt?: string | null; amount?: number } | null;
  tickets: EventTicketInstance[];
  refund: { id: number | string; amount: number; status: string; reason?: string | null; requestedAt?: string; paidAt?: string | null } | null;
  [key: string]: unknown;
}

export interface EventOrdersSummary {
  orders: number;
  tickets: number;
  paidRevenue: number;
  pending: number;
  failed: number;
  cancelled: number;
  refunds: number;
  checkedIn: number;
}

export async function listEventOrders(token: string, eventId: number | string, query?: string) {
  const q = query?.trim() ? `?q=${encodeURIComponent(query.trim())}` : "";
  const result = await authorizedRequest<{ eventId: number; orders: EventOrder[]; summary: EventOrdersSummary }>(
    `/api/events/${eventId}/orders${q}`,
    token,
  );
  return result ?? { eventId: Number(eventId), orders: [], summary: { orders: 0, tickets: 0, paidRevenue: 0, pending: 0, failed: 0, cancelled: 0, refunds: 0, checkedIn: 0 } as EventOrdersSummary };
}

export function cancelEventOrder(token: string, eventId: number | string, bookingId: number | string, reason?: string) {
  return authorizedRequest<{ success: boolean; refundId?: number | null; wasPaid?: boolean; alreadyCancelled?: boolean }>(
    `/api/events/${eventId}/orders`,
    token,
    { method: "POST", body: JSON.stringify({ bookingId, ...(reason ? { reason } : {}) }) },
  );
}

/* ---------------------------- event scan ---------------------------- */

export type ScanResultCode = "valid" | "already-scanned" | "invalid" | "wrong-event" | "cancelled" | "unpaid";

export interface ScanOutcome {
  result: ScanResultCode | string;
  message: string;
  ticket?: { reference: string; ticketName?: string };
  event?: { id: number | string; title: string };
  bookingReference?: string;
  entrance?: string | null;
}

export function scanEventTicket(token: string, eventId: number | string, code: string, entrance?: string) {
  return authorizedRequest<ScanOutcome>(`/api/events/${eventId}/scan`, token, {
    method: "POST",
    body: JSON.stringify({ code, ...(entrance ? { entrance } : {}) }),
  });
}

export async function listEventScans(token: string, eventId: number | string) {
  const result = await authorizedRequest<{ scans: { id: number | string; code: string; result: string; entrance?: string | null; scannedBy?: string | null; occurredAt: string }[] }>(`/api/events/${eventId}/scan`, token);
  return result?.scans ?? [];
}

/* --------------------------- event report --------------------------- */

export interface EventReport {
  event: { id: number | string; title: string; status: string; salesPaused?: boolean; startsAt: string; endsAt?: string | null; location: string };
  summary: {
    ticketsAvailable: number; ticketsSold: number; ticketsRemaining: number; paidRevenue: number;
    pendingPayments: number; failedPayments: number; cancelledOrders: number; refunds: number;
    checkedIn: number; rejectedScans: number; commission: number; netToOrganiser: number; orders: number;
  };
  byTicket: { id: number | string; name: string; price: number; capacity: number; sold: number; remaining: number; revenue: number; attended: number }[];
  byPaymentMethod: { method: string; orders: number; succeeded: number; amount: number }[];
  attendance: {
    checkedIn: number; notYetCheckedIn: number; rejectedScans: number;
    byEntrance: { entrance: string; count: number }[];
    byStaff: { staffId: number | string; staff?: string | null; count: number }[];
  };
  soldTickets?: { reference: string; ticketName?: string | null; quantity: number; amount: number; method?: string | null; paymentStatus?: string | null; createdAt: string; buyerEmail?: string | null; buyerPhone?: string | null }[];
  attendedTickets?: { ticketReference: string; bookingReference?: string | null; ticketName?: string | null; checkedInAt?: string | null; entrance?: string | null; scannedById?: number | string | null }[];
  refunds: { id: number | string; reference: string; amount: number; status: string; reason?: string | null; requestedAt: string; paidAt?: string | null }[];
  payouts: { id: number | string; grossAmount: number; commissionAmount: number; netAmount: number; status: string; createdAt: string }[];
  [key: string]: unknown;
}

export function getEventReport(token: string, eventId: number | string) {
  return authorizedRequest<EventReport>(`/api/events/${eventId}/report`, token);
}

export function eventReportCsvUrl(eventId: number | string, section: string) {
  return `${getApiBaseUrl()}/api/events/${eventId}/report?format=csv&section=${encodeURIComponent(section)}`;
}

/* ---------------- merchant payment settings (older names) ---------------- */

/** Older name for the business payment settings, kept for the event panels. */
export type MerchantPaymentSettings = MerchantSettings;

export function getMerchantPaymentSettings() {
  return getMerchantSettings();
}
