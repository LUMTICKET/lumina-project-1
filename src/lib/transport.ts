import { apiRequest } from "./api";

/**
 * Transport management core.
 *
 * One typed schema for the bus-operator workspace: fleet, seating, routes,
 * schedules and the published trip that comes from a schedule. The UI reads
 * these types and the API client below talks to the transport endpoints.
 */

/* ------------------------------- weekdays ------------------------------- */

export const WEEKDAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;
export type Weekday = (typeof WEEKDAYS)[number];

export const WEEKDAY_LABEL: Record<Weekday, string> = {
  mon: "Mon",
  tue: "Tue",
  wed: "Wed",
  thu: "Thu",
  fri: "Fri",
  sat: "Sat",
  sun: "Sun",
};

export function weekdayOf(iso: string): Weekday {
  // Sunday is 0 in JS; the schema starts the week on Monday.
  const day = new Date(iso).getDay();
  return WEEKDAYS[(day + 6) % 7];
}

/* -------------------------------- fleet --------------------------------- */

export type BusStatus = "active" | "inactive" | "maintenance";

export const BUS_STATUS_LABEL: Record<BusStatus, string> = {
  active: "Active",
  inactive: "Inactive",
  maintenance: "Maintenance",
};

export interface Bus {
  id: number | string;
  businessProfileId: number | string;
  /** Unique plate or fleet number, e.g. "BT 1234". */
  registrationNumber: string;
  make: string;
  model: string;
  year?: number | null;
  /** Number of passenger seats. Must match the seat template when one is set. */
  capacity: number;
  status: BusStatus;
  /** Terminal or branch the bus reports to. */
  terminal: string;
  seatTemplateId?: number | string | null;
  /** Public photo URL shown to customers. */
  photoUrl?: string | null;
  insuranceExpiry?: string | null;
  roadworthyExpiry?: string | null;
  registrationExpiry?: string | null;
  notes?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export type BusInput = Omit<Bus, "id" | "createdAt" | "updatedAt">;

/* ------------------------------- seating --------------------------------- */

export type SeatCategory = "standard" | "premium" | "vip";
/** A seat is in one category, or blocked so it can never be sold. */
export type SeatState = SeatCategory | "blocked";

export interface Seat {
  id: string;
  /** Seat number shown to customers, e.g. "12C". */
  number: string;
  row: number;
  column: number;
  category: SeatCategory;
  available: boolean;
}

export interface SeatTemplate {
  id: number | string;
  businessProfileId: number | string;
  name: string;
  rows: number;
  columns: number;
  /** Seats sit in two blocks; the aisle comes after this column. 0 = no aisle. */
  aisleAfter: number;
  seats: Seat[];
  createdAt?: string;
  updatedAt?: string;
}

export type SeatTemplateInput = Omit<SeatTemplate, "id" | "createdAt" | "updatedAt">;

export const SEAT_CATEGORY_LABEL: Record<SeatCategory, string> = {
  standard: "Standard",
  premium: "Premium",
  vip: "VIP",
};

const SEAT_NEXT: Record<SeatState, SeatState> = {
  standard: "premium",
  premium: "vip",
  vip: "blocked",
  blocked: "standard",
};

/** Column letters: 1 → A, 26 → Z, 27 → AA. */
export function seatColumnLetter(column: number) {
  let rest = Math.max(1, Math.trunc(column));
  let label = "";
  while (rest > 0) {
    const letter = (rest - 1) % 26;
    label = String.fromCharCode(65 + letter) + label;
    rest = Math.floor((rest - 1) / 26);
  }
  return label;
}

export function seatNumber(row: number, column: number) {
  return `${row}${seatColumnLetter(column)}`;
}

/** Builds a fresh seat map. Every seat starts as standard and on sale. */
export function buildSeatMap(rows: number, columns: number, aisleAfter = 2): Seat[] {
  const safeRows = Math.max(1, Math.min(Math.trunc(rows) || 1, 30));
  const safeColumns = Math.max(1, Math.min(Math.trunc(columns) || 1, 8));
  const seats: Seat[] = [];
  for (let row = 1; row <= safeRows; row += 1) {
    for (let column = 1; column <= safeColumns; column += 1) {
      seats.push({
        id: `r${row}c${column}`,
        number: seatNumber(row, column),
        row,
        column,
        category: "standard",
        available: true,
      });
    }
  }
  return seats;
}

export function seatState(seat: Seat): SeatState {
  return seat.available ? seat.category : "blocked";
}

/** Tap cycle on the layout grid: standard → premium → VIP → blocked → standard. */
export function cycleSeat(seat: Seat): Seat {
  const next = SEAT_NEXT[seatState(seat)];
  if (next === "blocked") return { ...seat, available: false };
  return { ...seat, available: true, category: next };
}

export function summarizeSeats(seats: Seat[]) {
  const summary = { total: seats.length, standard: 0, premium: 0, vip: 0, blocked: 0 };
  for (const seat of seats) {
    summary[seatState(seat)] += 1;
  }
  return summary;
}

/** All seats a trip can sell, grouped by category. Used to build ticket tiers. */
export function seatsByCategory(seats: Seat[]) {
  const groups: Record<SeatCategory, Seat[]> = { standard: [], premium: [], vip: [] };
  for (const seat of seats) {
    if (seat.available) groups[seat.category].push(seat);
  }
  return groups;
}

export const CATEGORY_MULTIPLIER: Record<SeatCategory, number> = {
  standard: 1,
  premium: 1.5,
  vip: 2,
};

/** Turns a bus seat map into ticket tiers for a published trip. */
export function tiersFromSeatMap(
  seats: Seat[],
  baseFare: number,
  currency: string,
): { name: string; price: number; currency: string; capacity: number; perks: string[] }[] {
  const groups = seatsByCategory(seats);
  return (Object.keys(groups) as SeatCategory[])
    .filter((category) => groups[category].length > 0)
    .map((category) => ({
      name: `${SEAT_CATEGORY_LABEL[category]} Seat`,
      price: Math.round(baseFare * CATEGORY_MULTIPLIER[category]),
      currency,
      capacity: groups[category].length,
      perks: groups[category].map((seat) => seat.number),
    }));
}

/* -------------------------------- routes --------------------------------- */

export interface RouteStop {
  name: string;
  /** Minutes after departure the bus reaches this stop. */
  arrivalOffsetMinutes: number;
  /** Fare from the first stop (origin) to this stop. */
  fareFromOrigin: number;
  pickup: boolean;
  dropOff: boolean;
}

export type RouteStatus = "active" | "inactive";

export interface Route {
  id: number | string;
  businessProfileId: number | string;
  name: string;
  origin: string;
  destination: string;
  /** "HH:mm" local departure time for this route. */
  departureTime: string;
  durationMinutes: number;
  baseFare: number;
  currency: string;
  operatingDays: Weekday[];
  stops: RouteStop[];
  status: RouteStatus;
  createdAt?: string;
  updatedAt?: string;
}

export type RouteInput = Omit<Route, "id" | "createdAt" | "updatedAt">;

/** Arrival estimate "HH:mm" from a departure time and a duration in minutes. */
export function estimateArrival(departureTime: string, durationMinutes: number) {
  const match = /^(\d{1,2}):(\d{2})$/.exec(departureTime.trim());
  if (!match || !Number.isFinite(durationMinutes)) return "";
  const start = Number(match[1]) * 60 + Number(match[2]) + Math.max(0, durationMinutes);
  const minutes = ((start % 1440) + 1440) % 1440;
  const hh = String(Math.floor(minutes / 60)).padStart(2, "0");
  const mm = String(minutes % 60).padStart(2, "0");
  return `${hh}:${mm}`;
}

/* ------------------------------- schedules -------------------------------- */

export type Recurrence = "once" | "daily" | "weekly";
export type ScheduleStatus = "draft" | "scheduled" | "published" | "cancelled";

export const SCHEDULE_STATUS_LABEL: Record<ScheduleStatus, string> = {
  draft: "Draft",
  scheduled: "Scheduled",
  published: "Published",
  cancelled: "Cancelled",
};

export interface Schedule {
  id: number | string;
  businessProfileId: number | string;
  routeId: number | string;
  busId: number | string;
  driverId?: number | string | null;
  conductorId?: number | string | null;
  recurrence: Recurrence;
  /** First departure, ISO 8601. */
  departAt: string;
  /** Days a daily or weekly schedule runs. Ignored for a one-time trip. */
  operatingDays?: Weekday[];
  /** Trip length in minutes; copied from the route so overlap checks stand alone. */
  durationMinutes: number;
  price: number;
  currency: string;
  seatTemplateId?: number | string | null;
  /** Photo for this trip. Uploaded pictures are stored in the database and shown on the ticket. */
  image?: string | null;
  status: ScheduleStatus;
  /** Set when the schedule has been published as a customer-facing trip. */
  tripEventId?: number | string | null;
  /** Raw API aliases that also mean the schedule is live. */
  trip_event_id?: number | string | null;
  tripId?: number | string | null;
  publishedTripId?: number | string | null;
  published?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

/** True when a schedule is live as a customer-facing trip, whatever the API field is called. */
export function isSchedulePublished(schedule: Partial<Schedule> | null | undefined): boolean {
  if (!schedule) return false;
  const status = String(schedule.status ?? "").toLowerCase();
  if (status === "published" || status === "live" || status === "active") return true;
  if (schedule.published === true) return true;
  const trip =
    schedule.tripEventId ??
    schedule.trip_event_id ??
    schedule.tripId ??
    schedule.publishedTripId ??
    (schedule as unknown as Record<string, unknown>).published_trip_id;
  return trip !== undefined && trip !== null && trip !== "";
}

/** Normalizes a schedule row from the API: lower-case status, and a linked trip means published. */
export function normalizeSchedule(raw: Schedule): Schedule {
  const statusRaw = String(raw.status ?? "").toLowerCase();
  const published = isSchedulePublished(raw);
  const status: ScheduleStatus = published
    ? "published"
    : statusRaw === "draft" || statusRaw === "cancelled"
      ? statusRaw
      : "scheduled";
  const tripEventId =
    raw.tripEventId ??
    raw.trip_event_id ??
    raw.tripId ??
    raw.publishedTripId ??
    (raw as unknown as Record<string, unknown>).published_trip_id ??
    null;
  return { ...raw, status, tripEventId: tripEventId as number | string | null };
}

export type ScheduleInput = Omit<Schedule, "id" | "status" | "tripEventId" | "createdAt" | "updatedAt">;

export interface Driver {
  id: number | string;
  name: string;
  phone?: string | null;
  licenceNumber?: string | null;
  status?: string;
}

/* ---------------------------- conflict checks ----------------------------- */

export interface ScheduleConflict {
  kind: "bus" | "driver";
  scheduleId: number | string;
  reason: string;
}

function minutesOfDay(iso: string) {
  const date = new Date(iso);
  return date.getHours() * 60 + date.getMinutes();
}

function dateKey(iso: string) {
  const date = new Date(iso);
  return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
}

function daysOf(schedule: Schedule): Weekday[] {
  if (schedule.recurrence === "once") return [weekdayOf(schedule.departAt)];
  return schedule.operatingDays?.length ? schedule.operatingDays : [...WEEKDAYS];
}

/**
 * Finds bus and driver clashes for a candidate schedule. Two schedules clash
 * when they share a bus or a driver, run on the same day, and their time
 * windows (plus the turnaround buffer) overlap.
 */
export function findScheduleConflicts(
  candidate: ScheduleInput,
  existing: Schedule[],
  bufferMinutes = 30,
  excludeId: number | string | null = null,
): ScheduleConflict[] {
  const conflicts: ScheduleConflict[] = [];
  const start = minutesOfDay(candidate.departAt);
  const end = start + Math.max(0, candidate.durationMinutes);
  const once = candidate.recurrence === "once";
  const days = new Set(daysOf({ ...candidate, status: "draft", id: "new" } as Schedule));
  const key = dateKey(candidate.departAt);

  for (const schedule of existing) {
    if (schedule.status === "cancelled") continue;
    // When a schedule is edited, it must not clash with its own old record.
    if (excludeId !== null && String(schedule.id) === String(excludeId)) continue;
    const otherStart = minutesOfDay(schedule.departAt);
    const otherEnd = otherStart + Math.max(0, schedule.durationMinutes);

    const sameDay = once
      ? schedule.recurrence === "once"
        ? dateKey(schedule.departAt) === key
        : daysOf(schedule).some((day) => days.has(day)) && dateKey(schedule.departAt) <= key
      : daysOf(schedule).some((day) => days.has(day));

    if (!sameDay) continue;
    const overlaps = start < otherEnd + bufferMinutes && end + bufferMinutes > otherStart;
    if (!overlaps) continue;

    if (schedule.busId === candidate.busId) {
      conflicts.push({
        kind: "bus",
        scheduleId: schedule.id,
        reason: `The bus is already on another trip at ${formatTime(schedule.departAt)}.`,
      });
    }
    if (candidate.driverId && schedule.driverId === candidate.driverId) {
      conflicts.push({
        kind: "driver",
        scheduleId: schedule.id,
        reason: `The driver is already assigned at ${formatTime(schedule.departAt)}.`,
      });
    }
  }
  return conflicts;
}

function formatTime(iso: string) {
  const date = new Date(iso);
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

/* ------------------------------ validation -------------------------------- */

export function validateBus(input: BusInput): string[] {
  const errors: string[] = [];
  if (!input.registrationNumber.trim()) errors.push("Add the registration number.");
  if (!input.make.trim()) errors.push("Add the make.");
  if (!input.model.trim()) errors.push("Add the model.");
  if (!input.terminal.trim()) errors.push("Choose a terminal or branch.");
  if (!(input.capacity > 0)) errors.push("Capacity must be more than zero.");
  if (input.year != null && input.year > 0 && (input.year < 1980 || input.year > new Date().getFullYear() + 1)) {
    errors.push("Check the year of manufacture.");
  }
  for (const [field, label] of [
    ["insuranceExpiry", "insurance"],
    ["roadworthyExpiry", "roadworthiness"],
    ["registrationExpiry", "registration"],
  ] as const) {
    const value = input[field];
    if (value && Number.isNaN(new Date(value).getTime())) errors.push(`Check the ${label} expiry date.`);
  }
  return errors;
}

export function validateRoute(input: RouteInput): string[] {
  const errors: string[] = [];
  if (!input.name.trim()) errors.push("Add a route name.");
  if (!input.origin.trim() || !input.destination.trim()) errors.push("Add the departure and destination terminals.");
  if (!/^\d{1,2}:\d{2}$/.test(input.departureTime.trim())) errors.push("Departure time must look like 07:30.");
  if (!(input.durationMinutes > 0)) errors.push("The trip must take more than zero minutes.");
  if (!(input.baseFare > 0)) errors.push("Add a base fare.");
  if (!input.operatingDays.length) errors.push("Choose at least one operating day.");
  input.stops.forEach((stop, index) => {
    if (!stop.name.trim()) errors.push(`Stop ${index + 1} needs a name.`);
    if (stop.arrivalOffsetMinutes < 0 || stop.arrivalOffsetMinutes >= input.durationMinutes) {
      errors.push(`Stop ${index + 1} must be reached before the destination.`);
    }
    if (stop.fareFromOrigin < 0) errors.push(`Stop ${index + 1} has a negative fare.`);
  });
  return errors;
}

export function validateSchedule(input: ScheduleInput): string[] {
  const errors: string[] = [];
  if (!input.routeId) errors.push("Choose a route.");
  if (!input.busId) errors.push("Assign a bus.");
  if (Number.isNaN(new Date(input.departAt).getTime())) errors.push("Check the departure date and time.");
  if (input.recurrence !== "once" && !(input.operatingDays ?? []).length) {
    errors.push("Choose the days this schedule runs.");
  }
  if (!(input.price > 0)) errors.push("Add a ticket price.");
  return errors;
}

/* -------------------------------- the API -------------------------------- */

const LIST_KEYS = [
  "buses",
  "fleet",
  "seatTemplates",
  "templates",
  "routes",
  "schedules",
  "drivers",
  "items",
  "data",
  "results",
];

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

/* Fleet: GET/POST /api/fleet, PUT/DELETE /api/fleet?id= */
export async function listBuses(businessProfileId: number | string) {
  return asList<Bus>(await apiRequest<unknown>(`/api/fleet${profileQuery(businessProfileId)}`));
}

export function createBus(input: BusInput) {
  return apiRequest<Bus>("/api/fleet", { method: "POST", body: JSON.stringify(input) });
}

export function updateBus(id: number | string, patch: Partial<BusInput>) {
  return apiRequest<Bus>(`/api/fleet?id=${encodeURIComponent(String(id))}`, {
    method: "PUT",
    body: JSON.stringify(patch),
  });
}

export async function deleteBus(id: number | string) {
  try {
    await apiRequest<unknown>(`/api/fleet?id=${encodeURIComponent(String(id))}`, { method: "DELETE" });
    return true;
  } catch (error) {
    if ((error as { status?: number }).status === 404) return true;
    throw error;
  }
}

/* Seating: GET/POST /api/seat-templates, PUT/DELETE /api/seat-templates?id= */
export async function listSeatTemplates(businessProfileId: number | string) {
  return asList<SeatTemplate>(await apiRequest<unknown>(`/api/seat-templates${profileQuery(businessProfileId)}`));
}

export function createSeatTemplate(input: SeatTemplateInput) {
  return apiRequest<SeatTemplate>("/api/seat-templates", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function updateSeatTemplate(id: number | string, patch: Partial<SeatTemplateInput>) {
  return apiRequest<SeatTemplate>(`/api/seat-templates?id=${encodeURIComponent(String(id))}`, {
    method: "PUT",
    body: JSON.stringify(patch),
  });
}

/** 404 means the template is already gone, so the caller can treat it as success. */
export async function deleteSeatTemplate(id: number | string) {
  try {
    await apiRequest<unknown>(`/api/seat-templates?id=${encodeURIComponent(String(id))}`, { method: "DELETE" });
    return true;
  } catch (error) {
    if ((error as { status?: number }).status === 404) return true;
    throw error;
  }
}

/* Routes: GET/POST /api/routes, PUT/DELETE /api/routes?id= */
export async function listRoutes(businessProfileId: number | string) {
  return asList<Route>(await apiRequest<unknown>(`/api/routes${profileQuery(businessProfileId)}`));
}

export function createRoute(input: RouteInput) {
  return apiRequest<Route>("/api/routes", { method: "POST", body: JSON.stringify(input) });
}

export function updateRoute(id: number | string, patch: Partial<RouteInput>) {
  return apiRequest<Route>(`/api/routes?id=${encodeURIComponent(String(id))}`, {
    method: "PUT",
    body: JSON.stringify(patch),
  });
}

export async function deleteRoute(id: number | string) {
  try {
    await apiRequest<unknown>(`/api/routes?id=${encodeURIComponent(String(id))}`, { method: "DELETE" });
    return true;
  } catch (error) {
    if ((error as { status?: number }).status === 404) return true;
    throw error;
  }
}

/* Schedules: GET/POST /api/schedules, PUT/DELETE /api/schedules?id= */
export async function listSchedules(businessProfileId: number | string) {
  const rows = asList<Schedule>(await apiRequest<unknown>(`/api/schedules${profileQuery(businessProfileId)}`));
  return rows.map(normalizeSchedule);
}

export function createSchedule(input: ScheduleInput) {
  return apiRequest<Schedule>("/api/schedules", { method: "POST", body: JSON.stringify(input) });
}

export function updateSchedule(id: number | string, patch: Partial<ScheduleInput> & { status?: ScheduleStatus }) {
  return apiRequest<Schedule>(`/api/schedules?id=${encodeURIComponent(String(id))}`, {
    method: "PUT",
    body: JSON.stringify(patch),
  });
}

export async function deleteSchedule(id: number | string) {
  try {
    await apiRequest<unknown>(`/api/schedules?id=${encodeURIComponent(String(id))}`, { method: "DELETE" });
    return true;
  } catch (error) {
    if ((error as { status?: number }).status === 404) return true;
    throw error;
  }
}

/**
 * Server-side double check before a schedule is saved. The client also checks
 * locally so the owner sees the clash while typing.
 */
export function checkAvailability(params: {
  businessProfileId: number | string;
  busId: number | string;
  driverId?: number | string | null;
  departAt: string;
  durationMinutes: number;
  /** Set when editing so the server does not count the schedule against itself. */
  scheduleId?: number | string | null;
}) {
  const query = new URLSearchParams({
    businessProfileId: String(params.businessProfileId),
    busId: String(params.busId),
    departAt: params.departAt,
    durationMinutes: String(params.durationMinutes),
  });
  if (params.driverId) query.set("driverId", String(params.driverId));
  if (params.scheduleId !== undefined && params.scheduleId !== null) {
    const id = String(params.scheduleId);
    query.set("scheduleId", id);
    query.set("excludeScheduleId", id);
  }
  return apiRequest<{ available: boolean; conflicts?: string[] }>(`/api/schedules/availability?${query.toString()}`);
}

/** Publishes the schedule as a customer-facing trip with its seat tiers. */
export function publishTripFromSchedule(
  scheduleId: number | string,
  payload: { businessProfileId: number | string; paymentId?: number | string },
) {
  return apiRequest<{ schedule?: Schedule; trip?: { id: number | string } }>(
    `/api/schedules/${encodeURIComponent(String(scheduleId))}/publish`,
    { method: "POST", body: JSON.stringify(payload) },
  );
}

/* Drivers: GET /api/drivers */
export async function listDrivers(businessProfileId: number | string) {
  return asList<Driver>(await apiRequest<unknown>(`/api/drivers${profileQuery(businessProfileId)}`));
}
