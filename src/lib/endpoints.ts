import { apiRequest, publicApiRequest } from "./api";
import type { WorkspaceRole } from "./workspace-nav";

/** One API endpoint shown as a block on a dashboard page. */
export interface ApiSource {
  key: string;
  label: string;
  path: string;
  /** Public endpoints skip the bearer token. */
  auth?: boolean;
}

function withProfile(path: string, profileId: number | string | null | undefined) {
  if (!profileId) return path;
  const join = path.includes("?") ? "&" : "?";
  return `${path}${join}businessProfileId=${encodeURIComponent(String(profileId))}`;
}

const ADMIN: Record<string, ApiSource[]> = {
  kyc: [{ key: "kyc", label: "KYC submissions", path: "/api/admin/kyc" }],
  operators: [{ key: "operators", label: "Operators & agents", path: "/api/admin/operators" }],
  flightsAdmin: [
    { key: "adminFlights", label: "Flights & schedules", path: "/api/admin/flights" },
    { key: "airports", label: "Airports", path: "/api/flights/airports?includeInactive=1" },
  ],
  commission: [{ key: "commission", label: "Commission settings", path: "/api/admin/commission" }],
  roles: [{ key: "roles", label: "Platform roles", path: "/api/admin/roles" }],
  support: [{ key: "support", label: "Support cases", path: "/api/admin/support-cases" }],
  platformAudit: [{ key: "platformAudit", label: "Platform audit log", path: "/api/admin/platform-audit" }],
  adminPayouts: [{ key: "adminPayouts", label: "Payouts", path: "/api/admin/payouts" }],
  adminReconciliation: [
    { key: "adminReconciliation", label: "Payment reconciliation", path: "/api/admin/reconciliation" },
    { key: "adminPayouts", label: "Payouts", path: "/api/admin/payouts" },
  ],
};

/**
 * Every dashboard section maps to the API routes that serve it, so each page
 * reads live data instead of a placeholder. Returns [] when the section needs a
 * business profile that the account does not have yet.
 */
export function workspaceSources(
  role: WorkspaceRole,
  slug: string,
  profileId: number | string | null | undefined,
): ApiSource[] {
  switch (slug) {
    case "schedules":
      return role === "flight-operator"
        ? [
            { key: "flights", label: "Flights & schedules", path: "/api/flights" },
            { key: "aircraft", label: "Aircraft", path: "/api/flights/aircraft" },
          ]
        : [
            { key: "schedules", label: "Schedules", path: "/api/schedules" },
            { key: "fleet", label: "Fleet", path: "/api/fleet" },
          ];
    case "bookings":
      return role === "flight-operator"
        ? [{ key: "flights", label: "Flight bookings", path: "/api/flights" }]
        : [{ key: "busBookings", label: "Bus bookings", path: "/api/bus-bookings" }];
    case "fleet":
      return role === "flight-operator"
        ? [{ key: "aircraft", label: "Aircraft", path: "/api/flights/aircraft" }]
        : [{ key: "fleet", label: "Fleet", path: "/api/fleet" }];
    case "routes":
      return role === "flight-operator"
        ? [
            { key: "flightRoutes", label: "Flight routes", path: "/api/flights/routes" },
            { key: "airports", label: "Airports", path: "/api/flights/airports", auth: false },
          ]
        : [{ key: "routes", label: "Routes", path: "/api/routes" }];
    case "seats":
      return role === "flight-operator"
        ? [{ key: "aircraft", label: "Aircraft seat layouts", path: "/api/flights/aircraft" }]
        : [{ key: "seatTemplates", label: "Seat layouts", path: "/api/seat-templates" }];
    case "departures":
      return role === "flight-operator"
        ? [{ key: "flights", label: "Flight departures", path: "/api/flights" }]
        : [];
    case "terminals":
      return role === "flight-operator"
        ? [{ key: "airports", label: "Airports & terminals", path: "/api/flights/airports?includeInactive=1" }]
        : [{ key: "terminals", label: "Terminals", path: "/api/terminals" }];
    case "dispatch":
      return role === "courier"
        ? [
            { key: "assignments", label: "Assignments", path: "/api/assignments" },
            { key: "couriers", label: "Couriers", path: "/api/couriers" },
          ]
        : [
            { key: "assignments", label: "Assignments", path: "/api/assignments" },
            { key: "drivers", label: "Drivers", path: "/api/drivers" },
            { key: "fleet", label: "Fleet", path: "/api/fleet" },
          ];
    case "scanning":
      return [{ key: "validations", label: "Scanned tickets", path: "/api/validations" }];
    case "compliance":
      return [{ key: "compliance", label: "Compliance records", path: "/api/compliance" }];
    case "parcel-services":
      return [{ key: "parcelServices", label: "Parcel services", path: "/api/parcel-services" }];
    case "parcels":
      return [{ key: "parcels", label: "Parcels", path: "/api/parcels" }];
    case "sell":
      return [
        { key: "tills", label: "Tills", path: "/api/pos/tills" },
        { key: "catalogEvents", label: "On sale now", path: "/api/catalog/events", auth: false },
        { key: "transactions", label: "Recent sales", path: "/api/pos/transactions" },
      ];
    case "transactions":
      return [{ key: "transactions", label: "Transactions", path: "/api/pos/transactions" }];
    case "reconciliation":
      return role === "staff" ? ADMIN.adminReconciliation : [{ key: "settlements", label: "Settlements", path: "/api/finance/settlements" }];
    case "reports":
      return profileId
        ? [
            { key: "events", label: "Events", path: withProfile("/api/events", profileId) },
            { key: "payments", label: "Payments", path: withProfile("/api/payments/paychangu", profileId) },
            { key: "validations", label: "Check-ins", path: "/api/validations" },
          ]
        : [];
    case "kyc":
      return ADMIN.kyc;
    case "operators":
      return ADMIN.operators;
    case "flights-admin":
      return ADMIN.flightsAdmin;
    case "commission":
      return ADMIN.commission;
    case "roles":
      return ADMIN.roles;
    case "support":
      return ADMIN.support;
    case "platformAudit":
      return ADMIN.platformAudit;
    default:
      return [];
  }
}

/** The audit page name differs per role: business audit vs platform audit. */
export function isPlatformAudit(role: WorkspaceRole) {
  return role === "staff";
}

function flatten(value: unknown, prefix = "", out: Record<string, unknown> = {}) {
  if (Array.isArray(value)) return out;
  if (value && typeof value === "object") {
    for (const [key, inner] of Object.entries(value as Record<string, unknown>)) {
      const next = prefix ? `${prefix}.${key}` : key;
      if (inner && typeof inner === "object" && !Array.isArray(inner)) flatten(inner, next, out);
      else out[next] = inner;
    }
  }
  return out;
}

const LIST_KEYS = ["items", "data", "results", "records", "rows", "list"];

/** Turns any API payload into a list of records, list endpoints vary in shape. */
export function normalizeList(payload: unknown): Record<string, unknown>[] {
  if (Array.isArray(payload)) {
    return payload.filter((item) => item && typeof item === "object") as Record<string, unknown>[];
  }
  if (!payload || typeof payload !== "object") return [];

  const object = payload as Record<string, unknown>;
  for (const key of LIST_KEYS) {
    if (Array.isArray(object[key])) return normalizeList(object[key]);
  }
  // Any plural array in the payload (payouts, parcels, countries, …).
  const arrays = Object.values(object).filter((value) => Array.isArray(value));
  if (arrays.length) {
    const biggest = arrays.reduce((a, b) => ((b as unknown[]).length > (a as unknown[]).length ? b : a)) as unknown[];
    if (biggest.some((item) => item && typeof item === "object")) return normalizeList(biggest);
  }
  return [flatten(object)];
}

export async function loadSource(source: ApiSource): Promise<Record<string, unknown>[]> {
  const payload =
    source.auth === false
      ? await publicApiRequest<unknown>(source.path)
      : await apiRequest<unknown>(source.path);
  return normalizeList(payload);
}
