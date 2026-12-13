import { apiRequest } from "./api";
import type { Bus } from "./transport";

/**
 * intelligence layer.
 *
 * Maintenance, analytics, demand recommendations, operational notifications and
 * advanced business roles. The API returns these shapes directly.
 */

/* ------------------------------ maintenance ------------------------------ */

export type MaintenanceKind = "service" | "repair" | "fuel";

export const MAINTENANCE_LABEL: Record<MaintenanceKind, string> = {
  service: "Service",
  repair: "Repair",
  fuel: "Fuel",
};

export interface MaintenanceRecord {
  id: number | string;
  businessProfileId: number | string;
  vehicleId: number | string;
  kind: MaintenanceKind;
  odometer?: number | null;
  cost: number;
  currency: string;
  note?: string | null;
  performedAt: string;
  nextServiceAt?: string | null;
  registrationNumber?: string;
  vehicleStatus?: string;
  createdAt?: string | null;
}

export interface MaintenanceInput {
  vehicleId: number | string;
  kind: MaintenanceKind;
  odometer?: number | null;
  cost: number;
  currency: string;
  note?: string;
  performedAt: string;
  nextServiceAt?: string | null;
}

export interface MaintenanceSummary {
  vehicleId: number;
  odometer: number;
  lastServiceAt: string | null;
  nextServiceAt: string | null;
}

export interface BusHealth {
  bus: Bus;
  lastOdometer: number | null;
  lastServiceAt: string | null;
  nextServiceAt: string | null;
  serviceDue: boolean;
  totalCost: number;
  fuelCost: number;
  maintenanceCost: number;
  records: number;
}

/** Rolls maintenance records up per bus so the fleet page can flag due work. */
export function buildBusHealth(buses: Bus[], records: MaintenanceRecord[]): BusHealth[] {
  return buses.map((bus) => {
    const rows = records.filter((record) => String(record.vehicleId) === String(bus.id));
    const odometers = rows.map((record) => Number(record.odometer || 0)).filter((value) => value > 0);
    const services = rows.filter((record) => record.kind === "service").sort((a, b) => b.performedAt.localeCompare(a.performedAt));
    const nextServiceAt = services.find((record) => record.nextServiceAt)?.nextServiceAt ?? null;
    const today = new Date().toISOString().slice(0, 10);
    return {
      bus,
      lastOdometer: odometers.length ? Math.max(...odometers) : null,
      lastServiceAt: services[0]?.performedAt ?? null,
      nextServiceAt,
      serviceDue: Boolean(nextServiceAt && nextServiceAt <= today),
      totalCost: rows.reduce((total, record) => total + Number(record.cost || 0), 0),
      fuelCost: rows.filter((r) => r.kind === "fuel").reduce((total, record) => total + Number(record.cost || 0), 0),
      maintenanceCost: rows
        .filter((r) => r.kind !== "fuel")
        .reduce((total, record) => total + Number(record.cost || 0), 0),
      records: rows.length,
    };
  });
}

export function maintenanceAlerts(health: BusHealth[]) {
  return health
    .filter((row) => row.serviceDue || row.bus.status === "maintenance")
    .map((row) =>
      row.serviceDue
        ? `${row.bus.registrationNumber} was due for a service on ${row.nextServiceAt}.`
        : `${row.bus.registrationNumber} is marked for maintenance.`,
    );
}

/* -------------------------------- analytics ------------------------------- */

export interface AnalyticsGroupRow {
  key: string;
  label: string;
  trips: number;
  bookings: number;
  passengers: number;
  capacity: number;
  occupancy: number;
  revenue: number;
  revenuePerPassenger: number;
  cancellations: number;
}

export interface Recommendation {
  routeKey: string;
  routeLabel: string;
  kind: "add" | "reduce";
  occupancy: number;
  message: string;
}

export interface DriverPerformance {
  driverId: number | string;
  name: string;
  trips: number;
  completedTrips: number;
  passengers: number;
  licenceExpiry?: string | null;
}

export interface Analytics {
  period: { from: string; to: string; days: number };
  totals: {
    revenue: number;
    passengers: number;
    bookings: number;
    occupancy: number;
    revenuePerPassenger: number;
    trips: number;
    cancelledTrips: number;
    cancelledBookings: number;
    expenses: number;
  };
  comparison: { revenue: number; revenueChangePct: number | null };
  perRoute: AnalyticsGroupRow[];
  perBus: AnalyticsGroupRow[];
  departureTimes: { hour: number; bookings: number; passengers: number }[];
  dailyDemand: { date: string; bookings: number; passengers: number; revenue: number }[];
  driverPerformance: DriverPerformance[];
  recommendations: Recommendation[];
  unassignedTrips: number;
  currency: string;
}

/* ------------------------------ notifications ----------------------------- */

export type NotificationSeverity = "info" | "warning" | "critical";

export interface BusinessNotification {
  id: number | string;
  businessProfileId: number | string;
  kind: string;
  title: string;
  body: string;
  severity: NotificationSeverity;
  link?: string | null;
  readAt?: string | null;
  createdAt: string;
}

/* --------------------------------- access --------------------------------- */

export const BUSINESS_ROLES = [
  "owner",
  "operations-manager",
  "fleet-manager",
  "accountant",
  "dispatcher",
  "driver",
  "conductor",
  "ticketing-agent",
] as const;

export type BusinessRole = (typeof BUSINESS_ROLES)[number];

export const ROLE_LABEL: Record<BusinessRole, string> = {
  owner: "Company owner",
  "operations-manager": "Operations manager",
  "fleet-manager": "Fleet manager",
  accountant: "Accountant",
  dispatcher: "Dispatcher",
  driver: "Driver",
  conductor: "Conductor",
  "ticketing-agent": "Ticketing agent",
};

export const PERMISSION_LABEL: Record<string, string> = {
  "fleet.view": "View fleet",
  "fleet.manage": "Manage fleet",
  "routes.view": "View routes",
  "routes.manage": "Manage routes",
  "schedules.view": "View schedules",
  "schedules.manage": "Manage schedules",
  "seats.manage": "Manage seat layouts",
  "bookings.view": "View bookings",
  "bookings.manage": "Manage bookings",
  "boarding.scan": "Scan boarding passes",
  "departures.manage": "Manage departures",
  "drivers.view": "View crew",
  "drivers.manage": "Manage crew",
  "terminals.manage": "Manage terminals",
  "finance.view": "View finance",
  "finance.manage": "Manage finance",
  "maintenance.view": "View maintenance",
  "maintenance.manage": "Manage maintenance",
  "analytics.view": "View analytics",
  "notifications.view": "View notifications",
  "access.manage": "Manage access",
};

export interface RoleTemplate {
  role: BusinessRole;
  label: string;
  permissions: string[];
}

export interface AccessAssignment {
  id: number | string;
  businessProfileId: number | string;
  userId?: number | null;
  name: string;
  email?: string | null;
  role: BusinessRole;
  permissions: string[];
  status: "active" | "invited" | "disabled";
  createdAt?: string | null;
}

export interface AccessPayload {
  roles: RoleTemplate[];
  permissions: string[];
  assignments: AccessAssignment[];
}

/* --------------------------------- the API -------------------------------- */

const LIST_KEYS = ["records", "summary", "notifications", "assignments", "roles", "permissions", "items", "data"];

function asList<T>(payload: unknown): T[] {
  if (Array.isArray(payload)) return payload as T[];
  if (payload && typeof payload === "object") {
    for (const key of LIST_KEYS) {
      const value = (payload as Record<string, unknown>)[key];
      if (Array.isArray(value)) return value as T[];
    }
  }
  return [];
}

function profileQuery(businessProfileId: number | string) {
  return `?businessProfileId=${encodeURIComponent(String(businessProfileId))}`;
}

/* Maintenance: GET/POST /api/maintenance, PUT/DELETE /api/maintenance?id= */
export async function listMaintenance(businessProfileId: number | string) {
  const payload = await apiRequest<{ records?: MaintenanceRecord[] }>(
    `/api/maintenance${profileQuery(businessProfileId)}`,
  );
  return payload?.records ?? asList<MaintenanceRecord>(payload);
}

export function createMaintenance(input: MaintenanceInput) {
  return apiRequest<MaintenanceRecord>("/api/maintenance", { method: "POST", body: JSON.stringify(input) });
}

export function updateMaintenance(id: number | string, patch: Partial<MaintenanceInput>) {
  return apiRequest<MaintenanceRecord>(`/api/maintenance?id=${encodeURIComponent(String(id))}`, {
    method: "PUT",
    body: JSON.stringify(patch),
  });
}

export async function deleteMaintenance(id: number | string) {
  try {
    await apiRequest<unknown>(`/api/maintenance?id=${encodeURIComponent(String(id))}`, { method: "DELETE" });
    return true;
  } catch (error) {
    if ((error as { status?: number }).status === 404) return true;
    throw error;
  }
}

/* Analytics: GET /api/analytics */
export function getAnalytics(params: { from?: string; to?: string } = {}) {
  const query = new URLSearchParams();
  if (params.from) query.set("from", params.from);
  if (params.to) query.set("to", params.to);
  const suffix = query.toString() ? `?${query.toString()}` : "";
  return apiRequest<Analytics>(`/api/analytics${suffix}`);
}

/* Notifications: GET/POST /api/notifications, PUT/DELETE ?id= */
export async function listNotifications(businessProfileId: number | string) {
  const payload = await apiRequest<{ notifications?: BusinessNotification[]; unread?: number }>(
    `/api/notifications${profileQuery(businessProfileId)}`,
  );
  return { notifications: payload?.notifications ?? [], unread: payload?.unread ?? 0 };
}

export function markNotificationRead(id: number | string) {
  return apiRequest<BusinessNotification>(`/api/notifications?id=${encodeURIComponent(String(id))}`, {
    method: "PUT",
    body: JSON.stringify({}),
  });
}

export async function markAllNotificationsRead() {
  await apiRequest<unknown>("/api/notifications", { method: "POST", body: JSON.stringify({ markAllRead: true }) });
  return true;
}

export async function deleteNotification(id: number | string) {
  await apiRequest<unknown>(`/api/notifications?id=${encodeURIComponent(String(id))}`, { method: "DELETE" });
  return true;
}

/* Access: GET/POST /api/business/access, PUT/DELETE ?id= */
export function getAccess(businessProfileId: number | string) {
  return apiRequest<AccessPayload>(`/api/business/access${profileQuery(businessProfileId)}`);
}

export function createAccessAssignment(payload: {
  name: string;
  email?: string;
  role: BusinessRole;
  permissions?: string[];
}) {
  return apiRequest<AccessAssignment>("/api/business/access", { method: "POST", body: JSON.stringify(payload) });
}

export function updateAccessAssignment(
  id: number | string,
  patch: { name?: string; email?: string; role?: BusinessRole; permissions?: string[]; status?: string },
) {
  return apiRequest<AccessAssignment>(`/api/business/access?id=${encodeURIComponent(String(id))}`, {
    method: "PUT",
    body: JSON.stringify(patch),
  });
}

export async function deleteAccessAssignment(id: number | string) {
  try {
    await apiRequest<unknown>(`/api/business/access?id=${encodeURIComponent(String(id))}`, { method: "DELETE" });
    return true;
  } catch (error) {
    if ((error as { status?: number }).status === 404) return true;
    throw error;
  }
}
