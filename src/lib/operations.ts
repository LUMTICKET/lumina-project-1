import { apiRequest } from "./api";
import type { Bus, Route, Schedule } from "./transport";

/**
 * Transport operations engine.
 *
 * Bookings, passengers, crews, boarding, terminals and money. The schema keeps
 * one record per thing the owner works with, so the departure board, manifests
 * and revenue pages read the same numbers.
 */

/* -------------------------------- bookings -------------------------------- */

export type BookingStatus = "pending" | "confirmed" | "cancelled" | "expired" | "completed";
export type BookingPaymentStatus = "unpaid" | "pending" | "paid" | "refunded" | "failed";
export type BookingChannel = "online" | "counter" | "agent" | "phone";

export const BOOKING_STATUS_LABEL: Record<BookingStatus, string> = {
  pending: "Pending",
  confirmed: "Confirmed",
  cancelled: "Cancelled",
  expired: "Expired",
  completed: "Completed",
};

export interface Passenger {
  id: number | string;
  name: string;
  phone?: string | null;
  seatNumber: string;
  /** Code in the passenger QR ticket. Boarding scans match this code. */
  ticketCode: string;
  boardedAt?: string | null;
}

export interface Booking {
  id: number | string;
  businessProfileId: number | string;
  scheduleId: number | string;
  /** Customer-facing reference, e.g. "LT-4F8K2". */
  reference: string;
  status: BookingStatus;
  paymentStatus: BookingPaymentStatus;
  amount: number;
  currency: string;
  paymentMethod?: string | null;
  channel: BookingChannel;
  contactName: string;
  contactPhone?: string | null;
  passengers: Passenger[];
  /** Unpaid holds expire at this time and the seats go back on sale. */
  holdExpiresAt?: string | null;
  refundAmount?: number | null;
  notes?: string | null;
  createdAt?: string;
  paidAt?: string | null;
  cancelledAt?: string | null;
}

export interface BookingPassengerInput {
  name: string;
  seatNumber: string;
  phone?: string;
}

export interface BookingInput {
  businessProfileId: number | string;
  scheduleId: number | string;
  contactName: string;
  contactPhone?: string;
  passengers: BookingPassengerInput[];
  amount: number;
  currency: string;
  paymentStatus: BookingPaymentStatus;
  paymentMethod?: string;
  channel: BookingChannel;
  /** Only for unpaid manual holds; ISO 8601. */
  holdExpiresAt?: string | null;
  notes?: string;
}

/** Seats that are still held by a live booking. Cancelled and expired ones free their seats. */
export function heldSeats(bookings: Booking[]) {
  const seats = new Set<string>();
  for (const booking of bookings) {
    if (booking.status === "cancelled" || booking.status === "expired") continue;
    for (const passenger of booking.passengers ?? []) seats.add(passenger.seatNumber.toUpperCase());
  }
  return seats;
}

/** Duplicate-seat guard: returns the seat numbers that another live booking uses. */
export function findSeatConflicts(seatNumbers: string[], bookings: Booking[], ignoreBookingId?: number | string) {
  const taken = heldSeats(
    ignoreBookingId == null
      ? bookings
      : bookings.filter((booking) => String(booking.id) !== String(ignoreBookingId)),
  );
  return seatNumbers.map((seat) => seat.toUpperCase()).filter((seat) => taken.has(seat));
}

export function isHoldExpired(booking: Booking, now = Date.now()) {
  if (booking.status !== "pending" || booking.paymentStatus === "paid") return false;
  if (!booking.holdExpiresAt) return false;
  const time = new Date(booking.holdExpiresAt).getTime();
  return !Number.isNaN(time) && time <= now;
}

export function expiredHolds(bookings: Booking[], now = Date.now()) {
  return bookings.filter((booking) => isHoldExpired(booking, now));
}

export function bookingStats(bookings: Booking[]) {
  const live = bookings.filter((booking) => booking.status !== "cancelled" && booking.status !== "expired");
  const stats = {
    total: bookings.length,
    live: live.length,
    pending: bookings.filter((booking) => booking.status === "pending").length,
    cancelled: bookings.filter((booking) => booking.status === "cancelled").length,
    expired: bookings.filter((booking) => booking.status === "expired").length,
    unpaid: live.filter((booking) => booking.paymentStatus !== "paid").length,
    paid: live.filter((booking) => booking.paymentStatus === "paid").length,
    passengers: live.reduce((total, booking) => total + (booking.passengers?.length ?? 0), 0),
    revenue: live
      .filter((booking) => booking.paymentStatus === "paid")
      .reduce((total, booking) => total + Number(booking.amount || 0), 0),
  };
  return stats;
}

export interface ManifestRow {
  seatNumber: string;
  passengerName: string;
  phone: string;
  ticketCode: string;
  reference: string;
  boardedAt: string | null;
}

/** Passenger manifest for one trip, ordered by seat. */
export function buildManifest(scheduleId: number | string, bookings: Booking[]): ManifestRow[] {
  return bookings
    .filter(
      (booking) =>
        String(booking.scheduleId) === String(scheduleId) &&
        booking.status !== "cancelled" &&
        booking.status !== "expired",
    )
    .flatMap((booking) =>
      (booking.passengers ?? []).map((passenger) => ({
        seatNumber: passenger.seatNumber,
        passengerName: passenger.name,
        phone: passenger.phone ?? booking.contactPhone ?? "",
        ticketCode: passenger.ticketCode,
        reference: booking.reference,
        boardedAt: passenger.boardedAt ?? null,
      })),
    )
    .sort((a, b) => a.seatNumber.localeCompare(b.seatNumber, undefined, { numeric: true }));
}

export function manifestText(rows: ManifestRow[]) {
  const header = "Seat,Passenger,Phone,Ticket,Boarded";
  const lines = rows.map((row) =>
    [row.seatNumber, row.passengerName, row.phone, row.ticketCode, row.boardedAt ? "Yes" : "No"]
      .map((value) => `"${String(value).replace(/"/g, '""')}"`)
      .join(","),
  );
  return [header, ...lines].join("\n");
}

/* --------------------------------- crews --------------------------------- */

export type StaffRole = "driver" | "conductor";
export type StaffStatus = "available" | "on-trip" | "off-duty" | "suspended";

export const STAFF_STATUS_LABEL: Record<StaffStatus, string> = {
  available: "Available",
  "on-trip": "On trip",
  "off-duty": "Off duty",
  suspended: "Suspended",
};

export interface StaffMember {
  id: number | string;
  businessProfileId: number | string;
  name: string;
  role: StaffRole;
  phone: string;
  licenceNumber?: string | null;
  licenceExpiry?: string | null;
  terminal?: string | null;
  status: StaffStatus;
  notes?: string | null;
  createdAt?: string;
}

export type StaffInput = Omit<StaffMember, "id" | "createdAt">;

export interface StaffAssignment {
  id: number | string;
  businessProfileId: number | string;
  scheduleId: number | string;
  staffId: number | string;
  role: StaffRole;
  status: "assigned" | "completed" | "cancelled";
  assignedAt?: string;
  completedAt?: string | null;
}

export function validateStaff(input: StaffInput) {
  const errors: string[] = [];
  if (!input.name.trim()) errors.push("Add the staff member's name.");
  if (!input.phone.trim()) errors.push("Add a phone number.");
  if (input.role === "driver" && !input.licenceNumber?.trim()) errors.push("Add the driving licence number.");
  const expiry = input.licenceExpiry ? new Date(input.licenceExpiry).getTime() : null;
  if (expiry !== null && Number.isNaN(expiry)) errors.push("Check the licence expiry date.");
  return errors;
}

export function licenceAlert(member: StaffMember) {
  if (!member.licenceExpiry) return null;
  const days = Math.ceil((new Date(member.licenceExpiry).getTime() - Date.now()) / 86_400_000);
  if (Number.isNaN(days)) return null;
  if (days < 0) return `${member.name}: licence expired.`;
  if (days <= 30) return `${member.name}: licence expires in ${days} day${days === 1 ? "" : "s"}.`;
  return null;
}

/* ------------------------------- terminals -------------------------------- */

export interface Terminal {
  id: number | string;
  businessProfileId: number | string;
  name: string;
  city: string;
  address?: string | null;
  phone?: string | null;
  status: "active" | "inactive";
  createdAt?: string;
}

export type TerminalInput = Omit<Terminal, "id" | "createdAt">;

/* ------------------------------- departures ------------------------------- */

export type DepartureStatus = "scheduled" | "boarding" | "departed" | "arrived" | "cancelled";

export const DEPARTURE_STATUS_LABEL: Record<DepartureStatus, string> = {
  scheduled: "Scheduled",
  boarding: "Boarding",
  departed: "Departed",
  arrived: "Arrived",
  cancelled: "Cancelled",
};

export const INCIDENT_KINDS = ["delay", "breakdown", "accident", "weather", "other"] as const;
export type IncidentKind = (typeof INCIDENT_KINDS)[number];

export interface TripIncident {
  id?: number | string;
  kind: IncidentKind;
  minutes?: number;
  note: string;
  reportedAt?: string;
}

export interface TripOperation {
  id: number | string;
  businessProfileId: number | string;
  scheduleId: number | string;
  status: DepartureStatus;
  boardingOpenedAt?: string | null;
  boardingClosedAt?: string | null;
  actualDepartureAt?: string | null;
  actualArrivalAt?: string | null;
  delayMinutes?: number | null;
  incidents: TripIncident[];
}

export interface DepartureRow {
  schedule: Schedule;
  route?: Route;
  bus?: Bus;
  driverName: string;
  passengers: number;
  checkedIn: number;
  remaining: number;
  operation?: TripOperation;
}

/** Joins schedules, bookings, buses, routes and crews into the departure board. */
export function buildDepartureRows({
  schedules,
  bookings,
  buses,
  routes,
  drivers,
  operations,
}: {
  schedules: Schedule[];
  bookings: Booking[];
  buses: Bus[];
  routes: Route[];
  drivers: { id: number | string; name: string }[];
  operations: TripOperation[];
}): DepartureRow[] {
  const busById = new Map(buses.map((bus) => [String(bus.id), bus]));
  const routeById = new Map(routes.map((route) => [String(route.id), route]));
  const driverById = new Map(drivers.map((driver) => [String(driver.id), driver]));
  const operationBySchedule = new Map(operations.map((op) => [String(op.scheduleId), op]));

  return schedules
    .map((schedule) => {
      const tripBookings = bookings.filter(
        (booking) =>
          String(booking.scheduleId) === String(schedule.id) &&
          booking.status !== "cancelled" &&
          booking.status !== "expired",
      );
      const passengers = tripBookings.reduce((total, booking) => total + (booking.passengers?.length ?? 0), 0);
      const checkedIn = tripBookings.reduce(
        (total, booking) =>
          total + (booking.passengers ?? []).filter((passenger) => Boolean(passenger.boardedAt)).length,
        0,
      );
      return {
        schedule,
        route: routeById.get(String(schedule.routeId)),
        bus: busById.get(String(schedule.busId)),
        driverName: driverById.get(String(schedule.driverId ?? ""))?.name ?? "Not assigned",
        passengers,
        checkedIn,
        remaining: Math.max(passengers - checkedIn, 0),
        operation: operationBySchedule.get(String(schedule.id)),
      };
    })
    .sort((a, b) => new Date(a.schedule.departAt).getTime() - new Date(b.schedule.departAt).getTime());
}

/** Passengers who booked but have not boarded yet. */
export function missingPassengers(scheduleId: number | string, bookings: Booking[]) {
  return buildManifest(scheduleId, bookings).filter((row) => !row.boardedAt);
}

/* --------------------------------- money ---------------------------------- */

export interface RevenueRow {
  key: string;
  label: string;
  trips: number;
  bookings: number;
  passengers: number;
  gross: number;
  refunds: number;
  net: number;
  currency: string;
}

export interface RevenueSummary {
  perTrip: RevenueRow[];
  perBus: RevenueRow[];
  perRoute: RevenueRow[];
  totals: { gross: number; refunds: number; net: number; bookings: number; passengers: number; currency: string };
}

function emptyRow(key: string, label: string, currency: string): RevenueRow {
  return { key, label, trips: 0, bookings: 0, passengers: 0, gross: 0, refunds: 0, net: 0, currency };
}

function addBooking(
  rows: Map<string, RevenueRow>,
  key: string,
  label: string,
  booking: Booking,
  currency: string,
) {
  const row = rows.get(key) ?? emptyRow(key, label, booking.currency || currency);
  row.bookings += 1;
  row.passengers += booking.passengers?.length ?? 0;
  if (booking.paymentStatus === "paid") row.gross += Number(booking.amount || 0);
  row.refunds += Number(booking.refundAmount || 0);
  row.net = row.gross - row.refunds;
  rows.set(key, row);
}

/**
 * Revenue from live bookings, grouped by trip, bus and route. Cancelled and
 * expired bookings are ignored, refunds are subtracted.
 */
export function buildRevenueSummary({
  bookings,
  schedules,
  buses,
  routes,
}: {
  bookings: Booking[];
  schedules: Schedule[];
  buses: Bus[];
  routes: Route[];
}): RevenueSummary {
  const currency = bookings.find((booking) => booking.currency)?.currency ?? "MWK";
  const scheduleById = new Map(schedules.map((schedule) => [String(schedule.id), schedule]));
  const busById = new Map(buses.map((bus) => [String(bus.id), bus]));
  const routeById = new Map(routes.map((route) => [String(route.id), route]));
  const perTrip = new Map<string, RevenueRow>();
  const perBus = new Map<string, RevenueRow>();
  const perRoute = new Map<string, RevenueRow>();
  const tripsPerBus = new Map<string, Set<string>>();
  const tripsPerRoute = new Map<string, Set<string>>();

  for (const booking of bookings) {
    if (booking.status === "cancelled" || booking.status === "expired") continue;
    const schedule = scheduleById.get(String(booking.scheduleId));
    const route = schedule ? routeById.get(String(schedule.routeId)) : undefined;
    const bus = schedule ? busById.get(String(schedule.busId)) : undefined;
    const tripLabel = route ? `${route.origin} → ${route.destination}` : `Trip ${booking.scheduleId}`;
    addBooking(perTrip, String(booking.scheduleId), tripLabel, booking, currency);
    if (bus) {
      addBooking(perBus, String(bus.id), bus.registrationNumber, booking, currency);
      const set = tripsPerBus.get(String(bus.id)) ?? new Set<string>();
      set.add(String(booking.scheduleId));
      tripsPerBus.set(String(bus.id), set);
    }
    if (route) {
      addBooking(perRoute, String(route.id), `${route.origin} → ${route.destination}`, booking, currency);
      const set = tripsPerRoute.get(String(route.id)) ?? new Set<string>();
      set.add(String(booking.scheduleId));
      tripsPerRoute.set(String(route.id), set);
    }
  }

  tripsPerBus.forEach((trips, key) => {
    const row = perBus.get(key);
    if (row) row.trips = trips.size;
  });
  tripsPerRoute.forEach((trips, key) => {
    const row = perRoute.get(key);
    if (row) row.trips = trips.size;
  });
  perTrip.forEach((row, key) => {
    row.trips = 1;
    const schedule = scheduleById.get(key);
    if (schedule) row.currency = row.currency || schedule.currency;
  });

  const list = (rows: Map<string, RevenueRow>) =>
    [...rows.values()].sort((a, b) => b.net - a.net);
  const every = [...perTrip.values()];
  const totals = {
    gross: every.reduce((total, row) => total + row.gross, 0),
    refunds: every.reduce((total, row) => total + row.refunds, 0),
    net: every.reduce((total, row) => total + row.net, 0),
    bookings: every.reduce((total, row) => total + row.bookings, 0),
    passengers: every.reduce((total, row) => total + row.passengers, 0),
    currency,
  };
  return { perTrip: list(perTrip), perBus: list(perBus), perRoute: list(perRoute), totals };
}

export interface RefundRow {
  id: number | string;
  bookingId: number | string;
  reference: string;
  amount: number;
  currency: string;
  status: string;
  reason?: string | null;
  requestedAt?: string;
}

export interface ReconciliationRow {
  bookingId: number | string;
  reference: string;
  bookingAmount: number;
  paid: number;
  difference: number;
  status: "matched" | "short" | "over" | "unpaid";
}

/** Compares every live booking against the provider payments it received. */
export function reconcileBookings(
  bookings: Booking[],
  payments: { amount?: number; metadata?: Record<string, unknown> | null }[],
): ReconciliationRow[] {
  return bookings
    .filter((booking) => booking.status !== "cancelled" && booking.status !== "expired")
    .map((booking) => {
      const paid = payments
        .filter((payment) => String(payment.metadata?.bookingId ?? "") === String(booking.id))
        .reduce((total, payment) => total + Number(payment.amount || 0), 0);
      const difference = Math.round(paid - Number(booking.amount || 0));
      const status: ReconciliationRow["status"] =
        booking.paymentStatus !== "paid" && paid === 0
          ? "unpaid"
          : difference === 0
            ? "matched"
            : difference < 0
              ? "short"
              : "over";
      return {
        bookingId: booking.id,
        reference: booking.reference,
        bookingAmount: Number(booking.amount || 0),
        paid,
        difference,
        status,
      };
    });
}

/* --------------------------------- the API -------------------------------- */

const LIST_KEYS = ["bookings", "passengers", "staff", "drivers", "conductors", "assignments", "terminals", "departures", "operations", "refunds", "rows", "items", "data", "results"];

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

/* Bookings: GET/POST /api/bus-bookings */
export async function listBookings(businessProfileId: number | string) {
  return asList<Booking>(await apiRequest<unknown>(`/api/bus-bookings${profileQuery(businessProfileId)}`));
}

export function createBooking(input: BookingInput) {
  return apiRequest<Booking>("/api/bus-bookings", { method: "POST", body: JSON.stringify(input) });
}

export function cancelBooking(id: number | string, payload: { reason?: string } = {}) {
  return apiRequest<Booking>(`/api/bus-bookings/${encodeURIComponent(String(id))}/cancel`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

/** Marks a manual booking as paid and records how the money arrived. */
export function confirmBookingPayment(
  id: number | string,
  payload: { paymentMethod?: string; providerReference?: string } = {},
) {
  return apiRequest<Booking>(`/api/bus-bookings/${encodeURIComponent(String(id))}/confirm-payment`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

/** Releases every unpaid hold that has passed its expiry time. */
export function releaseExpiredHolds(businessProfileId: number | string) {
  return apiRequest<{ released?: number }>("/api/bus-bookings/release-expired", {
    method: "POST",
    body: JSON.stringify({ businessProfileId }),
  });
}

/* Boarding: POST /api/bus-bookings/:id/board */
export function boardPassenger(bookingId: number | string, passengerId: number | string) {
  return apiRequest<{ boardedAt?: string }>(
    `/api/bus-bookings/${encodeURIComponent(String(bookingId))}/board`,
    { method: "POST", body: JSON.stringify({ passengerId }) },
  );
}

/* Crews: GET/POST /api/staff, PUT/DELETE /api/staff?id= */
export async function listStaff(businessProfileId: number | string) {
  return asList<StaffMember>(await apiRequest<unknown>(`/api/staff${profileQuery(businessProfileId)}`));
}

export function createStaff(input: StaffInput) {
  return apiRequest<StaffMember>("/api/staff", { method: "POST", body: JSON.stringify(input) });
}

export function updateStaff(id: number | string, patch: Partial<StaffInput>) {
  return apiRequest<StaffMember>(`/api/staff?id=${encodeURIComponent(String(id))}`, {
    method: "PUT",
    body: JSON.stringify(patch),
  });
}

export async function deleteStaff(id: number | string) {
  try {
    await apiRequest<unknown>(`/api/staff?id=${encodeURIComponent(String(id))}`, { method: "DELETE" });
    return true;
  } catch (error) {
    if ((error as { status?: number }).status === 404) return true;
    throw error;
  }
}

export async function listAssignments(businessProfileId: number | string) {
  return asList<StaffAssignment>(await apiRequest<unknown>(`/api/assignments${profileQuery(businessProfileId)}`));
}

export function createAssignment(payload: {
  businessProfileId: number | string;
  scheduleId: number | string;
  staffId: number | string;
  role: StaffRole;
}) {
  return apiRequest<StaffAssignment>("/api/assignments", { method: "POST", body: JSON.stringify(payload) });
}

/** Records that a crew member finished a trip; this frees them for the next one. */
export function completeAssignment(id: number | string) {
  return apiRequest<StaffAssignment>(`/api/assignments/${encodeURIComponent(String(id))}/complete`, {
    method: "POST",
    body: JSON.stringify({ completedAt: new Date().toISOString() }),
  });
}

/* Terminals: GET/POST /api/terminals, PUT/DELETE /api/terminals?id= */
export async function listTerminals(businessProfileId: number | string) {
  return asList<Terminal>(await apiRequest<unknown>(`/api/terminals${profileQuery(businessProfileId)}`));
}

export function createTerminal(input: TerminalInput) {
  return apiRequest<Terminal>("/api/terminals", { method: "POST", body: JSON.stringify(input) });
}

export function updateTerminal(id: number | string, patch: Partial<TerminalInput>) {
  return apiRequest<Terminal>(`/api/terminals?id=${encodeURIComponent(String(id))}`, {
    method: "PUT",
    body: JSON.stringify(patch),
  });
}

export async function deleteTerminal(id: number | string) {
  try {
    await apiRequest<unknown>(`/api/terminals?id=${encodeURIComponent(String(id))}`, { method: "DELETE" });
    return true;
  } catch (error) {
    if ((error as { status?: number }).status === 404) return true;
    throw error;
  }
}

/* Departures: GET /api/departures and per-trip actions */
export async function listTripOperations(businessProfileId: number | string) {
  return asList<TripOperation>(await apiRequest<unknown>(`/api/departures${profileQuery(businessProfileId)}`));
}

function departureAction(scheduleId: number | string, action: string, body: Record<string, unknown>) {
  return apiRequest<TripOperation>(
    `/api/departures/${encodeURIComponent(String(scheduleId))}/${action}`,
    { method: "POST", body: JSON.stringify(body) },
  );
}

export function openBoarding(scheduleId: number | string) {
  return departureAction(scheduleId, "boarding", { action: "open" });
}

export function closeBoarding(scheduleId: number | string) {
  return departureAction(scheduleId, "boarding", { action: "close" });
}

export function recordDeparture(scheduleId: number | string, at = new Date().toISOString()) {
  return departureAction(scheduleId, "depart", { at });
}

export function recordArrival(scheduleId: number | string, at = new Date().toISOString()) {
  return departureAction(scheduleId, "arrive", { at });
}

export function recordIncident(
  scheduleId: number | string,
  payload: { kind: IncidentKind; minutes?: number; note: string },
) {
  return departureAction(scheduleId, "incident", payload);
}

/* Money: GET /api/finance/refunds, GET /api/finance/reconciliation */
export async function listRefunds(businessProfileId: number | string) {
  return asList<RefundRow>(await apiRequest<unknown>(`/api/finance/refunds${profileQuery(businessProfileId)}`));
}

export async function listReconciliation(businessProfileId: number | string) {
  return asList<ReconciliationRow>(
    await apiRequest<unknown>(`/api/finance/reconciliation${profileQuery(businessProfileId)}`),
  );
}
