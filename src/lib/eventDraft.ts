import AsyncStorage from "@react-native-async-storage/async-storage";

/** Local storage for unfinished event forms and paid publishing attempts. */
export interface LocalEventDraft<T> {
  data: T;
  savedAt: string;
}

export interface PendingPublishPayment {
  paymentId: number | string;
  savedAt: string;
}

const EVENT_DRAFT_PREFIX = "lumticket.eventDraft";
const PENDING_PAYMENT_PREFIX = "lumticket.pendingPublishPayment";

export function eventDraftKey(profileId: number | string, scope: string) {
  return `${EVENT_DRAFT_PREFIX}.${profileId}.${scope}`;
}

export function pendingPublishKey(profileId: number | string, scope: string) {
  return `${PENDING_PAYMENT_PREFIX}.${profileId}.${scope}`;
}

export async function loadLocalEventDraft<T>(key: string): Promise<LocalEventDraft<T> | null> {
  if (!key) return null;
  const raw = await AsyncStorage.getItem(key);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as LocalEventDraft<T>;
    if (!parsed || typeof parsed !== "object" || !parsed.data) return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function saveLocalEventDraft<T>(key: string, data: T): Promise<string> {
  const savedAt = new Date().toISOString();
  await AsyncStorage.setItem(key, JSON.stringify({ data, savedAt } satisfies LocalEventDraft<T>));
  return savedAt;
}

export async function clearLocalEventDraft(key: string): Promise<void> {
  if (!key) return;
  await AsyncStorage.removeItem(key);
}

export async function loadPendingPublishPayment(key: string): Promise<PendingPublishPayment | null> {
  if (!key) return null;
  const raw = await AsyncStorage.getItem(key);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as PendingPublishPayment;
    if (!parsed || parsed.paymentId == null) return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function savePendingPublishPayment(key: string, paymentId: number | string): Promise<void> {
  if (!key) return;
  await AsyncStorage.setItem(key, JSON.stringify({ paymentId, savedAt: new Date().toISOString() }));
}

export async function clearPendingPublishPayment(key: string): Promise<void> {
  if (!key) return;
  await AsyncStorage.removeItem(key);
}
