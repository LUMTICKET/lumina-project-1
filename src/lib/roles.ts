import AsyncStorage from "@react-native-async-storage/async-storage";
import type { AuthUser } from "./api";

export type AccountRole =
  | "customer"
  | "bus-operator"
  | "courier"
  | "organizer"
  | "flight-operator"
  | "tour-operator"
  | "agent"
  | "staff";

export type WorkspaceRole = Exclude<AccountRole, "customer">;

export interface RoleConfig {
  id: AccountRole;
  label: string;
  workspace: string;
  blurb: string;
  landing: string;
  business: boolean;
}

export const ROLES: Record<AccountRole, RoleConfig> = {
  customer: {
    id: "customer",
    label: "Customer",
    workspace: "My account",
    blurb: "Book bus and event tickets, send and track parcels.",
    landing: "/account",
    business: false,
  },
  "bus-operator": {
    id: "bus-operator",
    label: "Bus operator",
    workspace: "Bus operator workspace",
    blurb: "Publish routes and schedules, manage your fleet, seats and settlements.",
    landing: "/bus-operator",
    business: true,
  },
  courier: {
    id: "courier",
    label: "Courier operator",
    workspace: "Courier workspace",
    blurb: "Run your parcel queue, dispatch couriers and confirm deliveries.",
    landing: "/courier",
    business: true,
  },
  organizer: {
    id: "organizer",
    label: "Event organizer",
    workspace: "Organizer workspace",
    blurb: "Create events and ticket types, and validate entry at the gate.",
    landing: "/organizer",
    business: true,
  },
  "flight-operator": {
    id: "flight-operator",
    label: "Flight operator",
    workspace: "Flight operator workspace",
    blurb: "Manage aircraft, seat layouts and routes, publish flights, and board passengers.",
    landing: "/flight-operator",
    business: true,
  },
  "tour-operator": {
    id: "tour-operator",
    label: "Tour operator",
    workspace: "Tour operator workspace",
    blurb: "Publish tours and packages, and check guests in.",
    landing: "/tour-operator",
    business: true,
  },
  agent: {
    id: "agent",
    label: "Retail / POS agent",
    workspace: "Agent workspace",
    blurb: "Sell tickets and register parcels in person, and reconcile your till.",
    landing: "/agent",
    business: true,
  },
  staff: {
    id: "staff",
    label: "Lumina staff",
    workspace: "Staff console",
    blurb: "System administration and customer support for Lumina Holdings.",
    landing: "/admin",
    business: false,
  },
};

export const WORKSPACE_ROLES: Exclude<AccountRole, "customer">[] = [
  "bus-operator",
  "courier",
  "organizer",
  "flight-operator",
  "tour-operator",
  "agent",
  "staff",
];

/** Workspaces a new sign-up can choose. */
export const PUBLIC_ROLES: AccountRole[] = [
  "customer",
  "bus-operator",
  "courier",
  "organizer",
  "flight-operator",
  "tour-operator",
  "agent",
];

/** The workspace each API business type opens. */
const SLUG_TO_WORKSPACE: Record<string, AccountRole> = {
  "bus-operator": "bus-operator",
  "event-organizer": "organizer",
  "flight-operator": "flight-operator",
  "tour-operator": "tour-operator",
  courier: "courier",
  "courier-operator": "courier",
  "parcel-operator": "courier",
  "parcel-service": "courier",
  "parcel-services": "courier",
};

export function isAccountRole(value: unknown): value is AccountRole {
  return typeof value === "string" && value in ROLES;
}

export function isWorkspaceRole(role: AccountRole | null | undefined): role is WorkspaceRole {
  return !!role && role !== "customer";
}

export function roleLanding(role: AccountRole | null | undefined) {
  return ROLES[role ?? "customer"].landing;
}

/** The businessType object (or bare slug) the API returns on the user record. */
export function businessTypeFromServer(user: AuthUser | null | undefined) {
  const value = user?.businessType;
  if (typeof value === "string" && value) return { slug: value };
  if (value && typeof value === "object" && typeof (value as { slug?: unknown }).slug === "string") {
    return value as { slug: string; name?: string };
  }
  return null;
}

/** The workspace the account belongs in, from its stored business type. */
export function resolveRole(user: AuthUser | null | undefined): AccountRole | null {
  return SLUG_TO_WORKSPACE[businessTypeFromServer(user)?.slug ?? ""] ?? null;
}

/* ------------------------------ storage -------------------------------- */

const ROLE_KEY = "lumticket.role";
const BUSINESS_TYPE_KEY = "lumticket.businessType";

/**
 * The business type this device last picked for an account. The server record
 * is the source of truth; this copy stops the picker from showing again when a
 * login response comes back without the field.
 */
export async function getStoredBusinessType(email: string | undefined | null): Promise<string | null> {
  if (!email) return null;
  const raw = await AsyncStorage.getItem(BUSINESS_TYPE_KEY);
  if (!raw) return null;
  try {
    const saved = JSON.parse(raw) as { email?: string; slug?: string };
    if (!saved?.slug || !saved.email) return null;
    return saved.email.toLowerCase() === email.toLowerCase() ? saved.slug : null;
  } catch {
    return null;
  }
}

export async function saveStoredBusinessType(email: string | undefined | null, slug: string) {
  if (!email) return;
  await AsyncStorage.setItem(BUSINESS_TYPE_KEY, JSON.stringify({ email: email.toLowerCase(), slug }));
}

export async function getStoredRole(): Promise<AccountRole | null> {
  const raw = await AsyncStorage.getItem(ROLE_KEY);
  return isAccountRole(raw) ? raw : null;
}

export async function saveRole(role: AccountRole) {
  await AsyncStorage.setItem(ROLE_KEY, role);
}

export async function clearStoredRole() {
  await AsyncStorage.removeItem(ROLE_KEY);
}
