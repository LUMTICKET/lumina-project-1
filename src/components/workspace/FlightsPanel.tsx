import { useCallback, useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import type { WorkspaceSession } from "../../hooks/useWorkspaceSession";
import {
  ApiError,
  archiveFlight,
  checkInFlightPassenger,
  deleteFlightAircraft,
  deleteFlightRoute,
  getFlight,
  getFlightManifest,
  getFlightPublishingPayment,
  listAirports,
  listFlightAircraft,
  listFlights,
  listFlightRoutes,
  pauseFlight,
  publishFlight,
  resumeFlight,
  runFlightOperation,
  saveFlight,
  saveFlightAircraft,
  saveFlightRoute,
  scanFlightBoarding,
  startFlightPublishingPayment,
  type AirportRecord,
  type FlightAircraftRecord,
  type FlightCabinClass,
  type FlightDetail,
  type FlightFareRecord,
  type FlightManifest,
  type FlightPublishingPayment,
  type FlightReadiness,
  type FlightRecord,
  type FlightRouteRecord,
  type PaymentMethod,
} from "../../lib/api";
import { formatPrice } from "../../lib/format";
import { Text } from "./AppText";
import { ImageField } from "./ImageField";
import { SkeletonList } from "./Skeleton";
import { AppIcon, type AppIconName } from "./NavIcon";
import { ws } from "./theme";
import { Btn, Card, Chip, EmptyNote, FieldBox, FieldInput, PageHeader, Pill, StatCard } from "./ui";

const CABINS: { value: FlightCabinClass; label: string }[] = [
  { value: "economy", label: "Economy" },
  { value: "premium_economy", label: "Premium Economy" },
  { value: "business", label: "Business" },
  { value: "first", label: "First" },
];

const STATUS_LABEL: Record<string, string> = {
  draft: "Draft",
  pending_payment: "Payment pending",
  ready_to_publish: "Ready to publish",
  published: "Published",
  paused: "Paused",
  rejected: "Rejected",
  expired: "Expired",
  archived: "Archived",
};

const OP_LABEL: Record<string, string> = {
  scheduled: "Scheduled",
  delayed: "Delayed",
  cancelled: "Cancelled",
  boarding: "Boarding",
  departed: "Departed",
  arrived: "Arrived",
  completed: "Completed",
};

const PASSENGER_LABEL: Record<string, string> = {
  booked: "Booked",
  checked_in: "Checked in",
  boarded: "Boarded",
  cancelled: "Cancelled",
  refunded: "Refunded",
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function pad(n: number) {
  return String(n).padStart(2, "0");
}

function fmtDateTime(value: string | null | undefined) {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}, ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())} UTC`;
}

function statusTone(status: string): "neutral" | "gold" | "success" | "error" | "info" {
  if (status === "published") return "success";
  if (status === "rejected" || status === "cancelled") return "error";
  if (status === "draft" || status === "archived") return "neutral";
  if (status === "paused" || status === "expired" || status === "pending_payment" || status === "delayed") return "gold";
  return "info";
}

function opTone(status: string): "neutral" | "gold" | "success" | "error" | "info" {
  if (status === "completed" || status === "arrived") return "success";
  if (status === "cancelled") return "error";
  if (status === "delayed" || status === "boarding") return "gold";
  if (status === "scheduled") return "neutral";
  return "info";
}

function parseList(value: string) {
  return value.split(/[\n,]+/).map((item) => item.trim()).filter(Boolean);
}

function cabinLabel(value: string) {
  return CABINS.find((cabin) => cabin.value === value)?.label ?? value.replace(/_/g, " ");
}

function buildSeats(cabinClass: FlightCabinClass, rows: number, perRow: number) {
  const letters = "ABCDEFGH".slice(0, Math.max(1, Math.min(8, perRow)));
  const seats = [];
  for (let row = 1; row <= rows; row++) {
    for (let i = 0; i < letters.length; i++) {
      const column = letters[i];
      seats.push({
        seatNumber: `${row}${column}`,
        row,
        column,
        cabinClass,
        position: i === 0 || i === letters.length - 1 ? "window" : "aisle",
      });
    }
  }
  return seats;
}

interface FareForm {
  cabinClass: FlightCabinClass;
  fareName: string;
  fareBasis: string;
  price: string;
  seatsAllocated: string;
  checkedBaggageKg: string;
  cabinBaggageKg: string;
  changeFee: string;
  refundable: boolean;
  changeable: boolean;
  seatSelection: boolean;
  maxPassengersPerBooking: string;
}

interface FlightForm {
  flightNumber: string;
  routeId: string;
  aircraftId: string;
  departureText: string;
  arrivalText: string;
  bookingClosesText: string;
  checkinOpensText: string;
  checkinClosesText: string;
  image: string | null;
  tagsText: string;
  fares: FareForm[];
}

function emptyFare(seats = "20"): FareForm {
  return {
    cabinClass: "economy",
    fareName: "Economy Saver",
    fareBasis: "Y",
    price: "150000",
    seatsAllocated: seats,
    checkedBaggageKg: "20",
    cabinBaggageKg: "7",
    changeFee: "0",
    refundable: false,
    changeable: false,
    seatSelection: true,
    maxPassengersPerBooking: "9",
  };
}

function emptyForm(): FlightForm {
  const start = new Date(Date.now() + 3 * 24 * 3600_000);
  start.setUTCMinutes(0, 0, 0);
  const end = new Date(start.getTime() + 2 * 3600_000);
  return {
    flightNumber: "",
    routeId: "",
    aircraftId: "",
    departureText: start.toISOString().slice(0, 16),
    arrivalText: end.toISOString().slice(0, 16),
    bookingClosesText: "",
    checkinOpensText: "",
    checkinClosesText: "",
    image: null,
    tagsText: "",
    fares: [emptyFare()],
  };
}

function formFromFlight(flight: FlightRecord): FlightForm {
  return {
    flightNumber: flight.flightNumber,
    routeId: String(flight.routeId),
    aircraftId: flight.aircraftId ? String(flight.aircraftId) : "",
    departureText: new Date(flight.departureAt).toISOString().slice(0, 16),
    arrivalText: new Date(flight.arrivalAt).toISOString().slice(0, 16),
    bookingClosesText: flight.bookingClosesAt ? new Date(flight.bookingClosesAt).toISOString().slice(0, 16) : "",
    checkinOpensText: flight.checkinOpensAt ? new Date(flight.checkinOpensAt).toISOString().slice(0, 16) : "",
    checkinClosesText: flight.checkinClosesAt ? new Date(flight.checkinClosesAt).toISOString().slice(0, 16) : "",
    image: flight.image ?? null,
    tagsText: (flight.tags ?? []).join(", "),
    fares: flight.fares.map((fare) => ({
      cabinClass: fare.cabinClass,
      fareName: fare.fareName,
      fareBasis: fare.fareBasis,
      price: String(fare.price),
      seatsAllocated: String(fare.seatsAllocated),
      checkedBaggageKg: String(fare.checkedBaggageKg),
      cabinBaggageKg: String(fare.cabinBaggageKg),
      changeFee: String(fare.changeFee),
      refundable: fare.refundable,
      changeable: fare.changeable,
      seatSelection: fare.seatSelection,
      maxPassengersPerBooking: String(fare.maxPassengersPerBooking),
    })),
  };
}

function toIso(value: string): string | null {
  const text = value.trim();
  if (!text) return null;
  const date = new Date(text);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function TextField({
  label,
  value,
  onChange,
  placeholder,
  numeric,
  multiline,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  numeric?: boolean;
  multiline?: boolean;
}) {
  return (
    <FieldBox label={label} style={styles.field}>
      <FieldInput
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        keyboardType={numeric ? "numeric" : "default"}
        multiline={multiline}
        style={multiline ? styles.multiline : undefined}
        accessibilityLabel={label}
      />
    </FieldBox>
  );
}

function Heading({ children, icon }: { children: string; icon?: AppIconName }) {
  return (
    <View style={styles.headingRow}>
      {icon ? (
        <View style={styles.headingIcon}>
          <AppIcon name={icon} size={15} color={ws.navy800} />
        </View>
      ) : null}
      <Text style={styles.sectionHeading}>{children}</Text>
    </View>
  );
}

function Messages({ error, notice }: { error?: string; notice?: string }) {
  return (
    <>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {notice ? <Text style={styles.notice}>{notice}</Text> : null}
    </>
  );
}

async function pollFlightPayment(flightId: number, paymentId: number, timeoutMs: number) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 3000));
    try {
      const payment = await getFlightPublishingPayment(flightId, paymentId);
      if (payment.status === "succeeded" || payment.status === "failed") return payment.status;
    } catch (err) {
      if (err instanceof ApiError && (err.status === 401 || err.status === 403)) throw err;
    }
  }
  return "timeout" as const;
}

export function FlightsPanel({
  session,
  initialView = "list",
  createNew = false,
  publishedOnly = false,
}: {
  session: WorkspaceSession;
  initialView?: "list" | "form" | "publish" | "manifest" | "scan";
  createNew?: boolean;
  /** "My flights" shows only flights that are live or paused, not drafts. */
  publishedOnly?: boolean;
}) {
  const [view, setView] = useState<"list" | "form" | "publish" | "manifest" | "scan">(
    initialView === "form" && createNew ? "form" : initialView === "form" ? "list" : initialView,
  );
  const [flights, setFlights] = useState<FlightRecord[]>([]);
  const [readiness, setReadiness] = useState<FlightReadiness | null>(null);
  const [airports, setAirports] = useState<AirportRecord[]>([]);
  const [aircraft, setAircraft] = useState<FlightAircraftRecord[]>([]);
  const [routes, setRoutes] = useState<FlightRouteRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const [actionBusy, setActionBusy] = useState("");
  const [confirm, setConfirm] = useState<{ id: number; kind: "archive" | "pause" } | null>(null);

  const [current, setCurrent] = useState<FlightRecord | null>(null);
  const [detail, setDetail] = useState<FlightDetail | null>(null);
  const [form, setForm] = useState<FlightForm>(emptyForm);
  const [saving, setSaving] = useState(false);
  const [republishPrompt, setRepublishPrompt] = useState(false);

  // Setup forms (aircraft + route)
  const [setup, setSetup] = useState<"none" | "aircraft" | "route">("none");
  const [acRegistration, setAcRegistration] = useState("");
  const [acModel, setAcModel] = useState("");
  const [acName, setAcName] = useState("");
  const [acCabin, setAcCabin] = useState<FlightCabinClass>("economy");
  const [acRows, setAcRows] = useState("10");
  const [acPerRow, setAcPerRow] = useState("4");
  const [routeCode, setRouteCode] = useState("");
  const [routeOrigin, setRouteOrigin] = useState("");
  const [routeDestination, setRouteDestination] = useState("");
  const [routeMinutes, setRouteMinutes] = useState("120");
  const [routeDescription, setRouteDescription] = useState("");

  // Publishing payment state
  const [payMethod, setPayMethod] = useState<PaymentMethod>("tnm");
  const [payPhone, setPayPhone] = useState(session.profile?.phone ?? "");
  const [payStage, setPayStage] = useState<"idle" | "starting" | "waiting" | "verified" | "failed">("idle");
  const [payError, setPayError] = useState("");
  const [payNotice, setPayNotice] = useState("");
  const [paymentId, setPaymentId] = useState<number | null>(null);
  const [verifiedPaymentId, setVerifiedPaymentId] = useState<number | null>(null);
  const [publishing, setPublishing] = useState(false);

  // Manifest state
  const [manifest, setManifest] = useState<FlightManifest | null>(null);
  const [manifestLoading, setManifestLoading] = useState(false);
  const [opReason, setOpReason] = useState("");
  const [opDelay, setOpDelay] = useState("30");

  // Scan state
  const [scanFlightId, setScanFlightId] = useState<number | null>(null);
  const [scanToken, setScanToken] = useState("");
  const [scanDevice, setScanDevice] = useState("Gate 1");
  const [scanBusy, setScanBusy] = useState(false);
  const [scanResult, setScanResult] = useState<{ result: string; message: string; name?: string; seat?: string | null } | null>(null);
  const [scanHistory, setScanHistory] = useState<{ result: string; message: string; at: string }[]>([]);

  const load = useCallback(async () => {
    try {
      setError("");
      const [flightResult, airportResult, aircraftResult, routeResult] = await Promise.all([
        listFlights(),
        listAirports(),
        listFlightAircraft(),
        listFlightRoutes(),
      ]);
      setFlights(flightResult.flights ?? []);
      setReadiness(flightResult.readiness ?? null);
      setAirports(airportResult.airports ?? []);
      setAircraft(aircraftResult.aircraft ?? []);
      setRoutes(routeResult.routes ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load flights.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  function resetMessages() {
    setError("");
    setNotice("");
  }

  async function loadDetail(id: number): Promise<FlightDetail | null> {
    try {
      const result = await getFlight(id);
      setDetail(result);
      setCurrent(result.flight);
      setReadiness(result.readiness ?? readiness);
      return result;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load this flight.");
      return null;
    }
  }

  function openCreate() {
    resetMessages();
    setCurrent(null);
    setDetail(null);
    setForm(emptyForm());
    setRepublishPrompt(false);
    setView("form");
  }

  async function openEdit(flight: FlightRecord) {
    resetMessages();
    setRepublishPrompt(false);
    const result = await loadDetail(flight.id);
    if (!result) return;
    setForm(formFromFlight(result.flight));
    setView("form");
  }

  function resetPaymentState(payments: FlightPublishingPayment[]) {
    setPayError("");
    setPayNotice("");
    const unusedSucceeded = payments.find((payment) => {
      const meta = (payment.metadata ?? {}) as Record<string, unknown>;
      return payment.status === "succeeded" && !meta.usedFor && !meta.usedForFlightId;
    });
    const pending = payments.find((payment) => payment.status === "pending");
    if (unusedSucceeded) {
      setVerifiedPaymentId(unusedSucceeded.id);
      setPaymentId(unusedSucceeded.id);
      setPayStage("verified");
      setPayNotice("A verified publishing-fee payment is ready for this flight. Press Publish to go live.");
      return;
    }
    setVerifiedPaymentId(null);
    if (pending) {
      setPaymentId(pending.id);
      setPayStage("waiting");
      setPayNotice("A publishing payment is still pending. Approve it on your phone, then press Check payment.");
      return;
    }
    setPaymentId(null);
    setPayStage("idle");
  }

  async function openPublish(flight: FlightRecord) {
    resetMessages();
    const result = await loadDetail(flight.id);
    if (!result) return;
    resetPaymentState(result.publishingPayments ?? []);
    setView("publish");
  }

  async function save(republish = false) {
    setSaving(true);
    resetMessages();
    try {
      const route = routes.find((item) => String(item.id) === form.routeId);
      const payload = {
        flightNumber: form.flightNumber.trim(),
        routeId: Number(form.routeId),
        aircraftId: Number(form.aircraftId),
        originCode: route?.originCode ?? "",
        destinationCode: route?.destinationCode ?? "",
        departureAt: toIso(form.departureText),
        arrivalAt: toIso(form.arrivalText),
        bookingClosesAt: toIso(form.bookingClosesText),
        checkinOpensAt: toIso(form.checkinOpensText),
        checkinClosesAt: toIso(form.checkinClosesText),
        image: form.image,
        tags: parseList(form.tagsText),
        fares: form.fares.map((fare) => ({
          cabinClass: fare.cabinClass,
          fareName: fare.fareName.trim(),
          fareBasis: fare.fareBasis.trim() || fare.cabinClass.charAt(0).toUpperCase(),
          price: Number(fare.price || 0),
          currency: "MWK",
          seatsAllocated: Number(fare.seatsAllocated || 0),
          checkedBaggageKg: Number(fare.checkedBaggageKg || 0),
          cabinBaggageKg: Number(fare.cabinBaggageKg || 0),
          changeFee: Number(fare.changeFee || 0),
          refundable: fare.refundable,
          changeable: fare.changeable,
          seatSelection: fare.seatSelection,
          maxPassengersPerBooking: Number(fare.maxPassengersPerBooking || 9),
        })),
        ...(republish ? { republish: true } : {}),
      };
      const result = await saveFlight(current?.id ?? null, payload);
      setCurrent(result.flight);
      setDetail(result);
      setReadiness(result.readiness ?? readiness);
      setForm(formFromFlight(result.flight));
      setRepublishPrompt(false);
      await load();
      setNotice(
        republish
          ? "Saved. This change needs a new publishing fee before the flight goes live again."
          : current
            ? "Flight saved."
            : "Draft flight saved with its fares. Pay the publishing fee to make it bookable.",
      );
      if (republish) {
        resetPaymentState(result.publishingPayments ?? []);
        setView("publish");
      } else if (!current) {
        setView("list");
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not save the flight.";
      setError(message);
      if (
        err instanceof ApiError &&
        err.status === 409 &&
        /republish/i.test(message) &&
        (current?.status === "published" || current?.status === "paused")
      ) {
        setRepublishPrompt(true);
      }
    } finally {
      setSaving(false);
    }
  }

  async function pay() {
    if (!current) return;
    if (!payPhone.trim()) {
      setPayError("Enter the mobile money number that will pay the publishing fee.");
      return;
    }
    setPayError("");
    setPayNotice("");
    setVerifiedPaymentId(null);
    setPayStage("starting");
    try {
      const payment = await startFlightPublishingPayment(current.id, { method: payMethod, phone: payPhone.trim() });
      if (!payment?.id) throw new Error("PayChangu did not create the payment. Try again.");
      const id = Number(payment.id);
      setPaymentId(id);
      setPayStage("waiting");
      setPayNotice("A push payment is on its way to your phone. Enter your mobile money PIN to approve it.");
      const result = await pollFlightPayment(current.id, id, 180_000);
      if (result === "succeeded") {
        setPayStage("verified");
        setVerifiedPaymentId(id);
        setPayNotice("Publishing fee paid and verified. Press Publish to make the flight public.");
        await loadDetail(current.id);
      } else {
        setPayStage(result === "failed" ? "failed" : "waiting");
        setPayError(
          result === "failed"
            ? "The publishing payment failed. Start a new payment."
            : "PayChangu has not confirmed the payment yet. Press Check payment in a moment.",
        );
      }
    } catch (err) {
      setPayStage("idle");
      setPayError(err instanceof Error ? err.message : "Could not start the payment.");
    }
  }

  async function checkPayment() {
    if (!current || !paymentId) return;
    setPayError("");
    setPayNotice("");
    setPayStage("waiting");
    try {
      const result = await pollFlightPayment(current.id, paymentId, 60_000);
      if (result === "succeeded") {
        setPayStage("verified");
        setVerifiedPaymentId(paymentId);
        setPayNotice("Publishing fee paid and verified. Press Publish to make the flight public.");
        await loadDetail(current.id);
      } else if (result === "failed") {
        setPayStage("failed");
        setPayError("The publishing payment failed. Start a new payment.");
      } else {
        setPayNotice("Still waiting for PayChangu. If you approved the prompt, wait a minute and check again.");
      }
    } catch (err) {
      setPayError(err instanceof Error ? err.message : "Could not check the payment.");
    }
  }

  async function publishNow() {
    if (!current || !verifiedPaymentId) return;
    setPublishing(true);
    setPayError("");
    try {
      await publishFlight(current.id, verifiedPaymentId);
      setNotice("Flight published. Customers can now search and book it.");
      await load();
      setCurrent(null);
      setDetail(null);
      setView("list");
    } catch (err) {
      setPayError(err instanceof Error ? err.message : "Could not publish this flight.");
    } finally {
      setPublishing(false);
    }
  }

  async function runAction(kind: "pause" | "resume" | "archive", flight: FlightRecord) {
    setActionBusy(`${kind}:${flight.id}`);
    resetMessages();
    try {
      if (kind === "pause") {
        await pauseFlight(flight.id);
        setNotice("Flight paused. It is hidden from customers until you resume it.");
      } else if (kind === "resume") {
        await resumeFlight(flight.id);
        setNotice("Flight resumed and visible to customers again.");
      } else {
        await archiveFlight(flight.id);
        setNotice("Flight deleted from your active list. Bookings, passengers and payments are kept. Turn on Show archived to see it.");
      }
      setConfirm(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update this flight.");
    } finally {
      setActionBusy("");
    }
  }

  async function createAircraft() {
    setActionBusy("aircraft");
    resetMessages();
    try {
      const rows = Number(acRows);
      const perRow = Number(acPerRow);
      if (!Number.isInteger(rows) || rows < 1 || rows > 100 || !Number.isInteger(perRow) || perRow < 1 || perRow > 8) {
        throw new Error("Enter rows (1-100) and seats per row (1-8).");
      }
      await saveFlightAircraft(null, {
        registration: acRegistration.trim().toUpperCase(),
        model: acModel.trim() || null,
        displayName: acName.trim() || null,
        status: "active",
        seats: buildSeats(acCabin, rows, perRow),
      });
      setAcRegistration("");
      setAcModel("");
      setAcName("");
      setSetup("none");
      setNotice("Aircraft saved with its seat map.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the aircraft.");
    } finally {
      setActionBusy("");
    }
  }

  async function createRoute() {
    setActionBusy("route");
    resetMessages();
    try {
      await saveFlightRoute(null, {
        routeCode: routeCode.trim() || null,
        originCode: routeOrigin,
        destinationCode: routeDestination,
        durationMinutes: Number(routeMinutes),
        description: routeDescription.trim() || null,
        isActive: true,
      });
      setRouteCode("");
      setRouteDescription("");
      setSetup("none");
      setNotice("Route saved.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the route.");
    } finally {
      setActionBusy("");
    }
  }

  async function removeAircraft(row: FlightAircraftRecord) {
    setActionBusy(`aircraft-del:${row.id}`);
    resetMessages();
    try {
      await deleteFlightAircraft(row.id);
      setNotice("Aircraft removed.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not remove the aircraft.");
    } finally {
      setActionBusy("");
    }
  }

  async function removeRoute(row: FlightRouteRecord) {
    setActionBusy(`route-del:${row.id}`);
    resetMessages();
    try {
      await deleteFlightRoute(row.id);
      setNotice("Route removed.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not remove the route.");
    } finally {
      setActionBusy("");
    }
  }

  async function openManifest(flight: FlightRecord) {
    resetMessages();
    setCurrent(flight);
    setManifest(null);
    setView("manifest");
    setManifestLoading(true);
    try {
      setManifest(await getFlightManifest(flight.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load the manifest.");
    } finally {
      setManifestLoading(false);
    }
  }

  async function refreshManifest(flightId: number) {
    try {
      setManifest(await getFlightManifest(flightId));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load the manifest.");
    }
  }

  async function checkIn(flightId: number, reference: string, passengerId: number) {
    setActionBusy(`checkin:${passengerId}`);
    resetMessages();
    try {
      await checkInFlightPassenger(reference, passengerId);
      setNotice("Passenger checked in. Boarding pass issued.");
      await refreshManifest(flightId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not check in this passenger.");
    } finally {
      setActionBusy("");
    }
  }

  async function operate(
    flightId: number,
    action: "open-boarding" | "close-boarding" | "delay" | "cancel" | "depart" | "arrive" | "complete",
  ) {
    setActionBusy(`op:${action}`);
    resetMessages();
    try {
      const payload: Record<string, unknown> = {};
      if (action === "delay") {
        payload.delayMinutes = Number(opDelay || 0);
        payload.reason = opReason.trim();
      }
      if (action === "cancel") {
        payload.reason = opReason.trim();
      }
      await runFlightOperation(flightId, action, payload);
      setOpReason("");
      setNotice(`Flight updated: ${action.replace(/-/g, " ")}.`);
      await refreshManifest(flightId);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update the flight.");
    } finally {
      setActionBusy("");
    }
  }

  async function scan() {
    if (!scanFlightId) {
      setError("Choose the flight you are boarding.");
      return;
    }
    if (!scanToken.trim()) {
      setError("Scan or enter the boarding-pass token.");
      return;
    }
    setScanBusy(true);
    resetMessages();
    try {
      const outcome = await scanFlightBoarding(scanFlightId, scanToken.trim(), scanDevice.trim() || undefined);
      const line = { result: outcome.result, message: outcome.message, at: new Date().toISOString() };
      setScanResult({ ...line, name: outcome.passenger?.name, seat: outcome.passenger?.seatNumber });
      setScanHistory((existing) => [line, ...existing].slice(0, 8));
      setScanToken("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not scan this boarding pass.");
    } finally {
      setScanBusy(false);
    }
  }

  /* ── Form screen ── */

  if (view === "form") {
    const setFare = <K extends keyof FareForm>(index: number, key: K, value: FareForm[K]) =>
      setForm((existing) => ({
        ...existing,
        fares: existing.fares.map((fare, i) => (i === index ? { ...fare, [key]: value } : fare)),
      }));
    const selectedAircraft = aircraft.find((item) => String(item.id) === form.aircraftId);

    return (
      <View style={styles.page}>
        <PageHeader
          title={current ? `Edit flight ${current.flightNumber}` : "Add a flight"}
          description={
            current
              ? "Material changes to a published flight need a new publishing fee. A flight with paid passengers keeps its schedule, aircraft and fares."
              : "Pick a route and aircraft, set local or UTC departure and arrival times, then add the cabin fares you sell. Fares are priced in MWK."
          }
        />
        <Messages error={error} notice={notice} />
        {republishPrompt ? (
          <Card style={styles.warningCard}>
            <Text style={styles.heading}>This change needs a republish</Text>
            <Text style={styles.meta}>Schedule, aircraft, route or fares changed. Saving now hides the flight until a new publishing fee is paid.</Text>
            <View style={styles.row}>
              <Btn label="Save and republish (new fee)" icon="save-outline" variant="gold" onPress={() => void save(true)} busy={saving} />
              <Btn label="Keep old listing" variant="outline" onPress={() => setRepublishPrompt(false)} />
            </View>
          </Card>
        ) : null}

        <Card>
          <Heading icon="airplane-outline">Flight details</Heading>
          {routes.length === 0 || aircraft.length === 0 ? (
            <Text style={styles.meta}>
              Add a route and an aircraft in the setup section on the Flights page first. Then come back to create the flight.
            </Text>
          ) : null}
          <View style={styles.row}>
            <TextField label="Flight number" value={form.flightNumber} onChange={(value) => setForm((f) => ({ ...f, flightNumber: value }))} placeholder="e.g. MW101" />
            <TextField label="Departure (ISO date-time)" value={form.departureText} onChange={(value) => setForm((f) => ({ ...f, departureText: value }))} placeholder="2026-12-30T08:00" />
            <TextField label="Arrival (ISO date-time)" value={form.arrivalText} onChange={(value) => setForm((f) => ({ ...f, arrivalText: value }))} placeholder="2026-12-30T10:00" />
          </View>
          <Text style={styles.label}>Route</Text>
          <View style={styles.chipRow}>
            {routes.map((route) => (
              <Chip
                key={route.id}
                label={`${route.routeCode ? `${route.routeCode} · ` : ""}${route.originCode} → ${route.destinationCode}`}
                active={form.routeId === String(route.id)}
                onPress={() => setForm((f) => ({ ...f, routeId: String(route.id) }))}
              />
            ))}
          </View>
          <Text style={styles.label}>Aircraft</Text>
          <View style={styles.chipRow}>
            {aircraft.map((item) => (
              <Chip
                key={item.id}
                label={`${item.registration} · ${item.capacity} seats${item.cabinCounts && Object.keys(item.cabinCounts).length ? ` (${Object.entries(item.cabinCounts).map(([cabin, count]) => `${cabinLabel(cabin)} ${count}`).join(", ")})` : ""}`}
                active={form.aircraftId === String(item.id)}
                onPress={() => setForm((f) => ({ ...f, aircraftId: String(item.id) }))}
              />
            ))}
          </View>
          {selectedAircraft ? (
            <Text style={styles.meta}>
              Cabin seats on {selectedAircraft.registration}:{" "}
              {Object.entries(selectedAircraft.cabinCounts ?? {}).map(([cabin, count]) => `${cabinLabel(cabin)} ${count}`).join(" · ") || "none"}
            </Text>
          ) : null}
          <View style={styles.row}>
            <TextField label="Booking closes (optional ISO)" value={form.bookingClosesText} onChange={(value) => setForm((f) => ({ ...f, bookingClosesText: value }))} placeholder="2026-12-29T20:00" />
            <TextField label="Check-in opens (optional ISO)" value={form.checkinOpensText} onChange={(value) => setForm((f) => ({ ...f, checkinOpensText: value }))} placeholder="2026-12-29T12:00" />
            <TextField label="Check-in closes (optional ISO)" value={form.checkinClosesText} onChange={(value) => setForm((f) => ({ ...f, checkinClosesText: value }))} placeholder="2026-12-30T07:00" />
          </View>
          <TextField label="Tags (comma separated)" value={form.tagsText} onChange={(value) => setForm((f) => ({ ...f, tagsText: value }))} placeholder="direct, morning" />
          <ImageField
            label="Flight image (optional)"
            hint="Shown on the public flight listing."
            value={form.image}
            onChange={(value) => setForm((f) => ({ ...f, image: value }))}
            onError={(message) => setError(message)}
          />
        </Card>

        <Card>
          <Heading icon="cash-outline">Cabin fares</Heading>
          <Text style={styles.meta}>
            Each fare sells seats from its cabin on the selected aircraft. Total seats allocated per cabin cannot exceed the seats on the aircraft.
          </Text>
          {form.fares.map((fare, index) => (
            <View key={index} style={styles.subCard}>
              <View style={styles.between}>
                <Text style={styles.heading}>Fare {index + 1}</Text>
                {form.fares.length > 1 ? (
                  <Btn
                    label="Remove"
                    icon="trash-outline"
                    variant="danger"
                    onPress={() => setForm((f) => ({ ...f, fares: f.fares.filter((_, i) => i !== index) }))}
                  />
                ) : null}
              </View>
              <Text style={styles.label}>Cabin class</Text>
              <View style={styles.chipRow}>
                {CABINS.map((cabin) => (
                  <Chip key={cabin.value} label={cabin.label} active={fare.cabinClass === cabin.value} onPress={() => setFare(index, "cabinClass", cabin.value)} />
                ))}
              </View>
              <View style={styles.row}>
                <TextField label="Fare name" value={fare.fareName} onChange={(value) => setFare(index, "fareName", value)} placeholder="Economy Saver" />
                <TextField label="Fare basis code" value={fare.fareBasis} onChange={(value) => setFare(index, "fareBasis", value)} placeholder="Y" />
                <TextField label="Price (MWK)" value={fare.price} onChange={(value) => setFare(index, "price", value)} numeric />
                <TextField label="Seats allocated" value={fare.seatsAllocated} onChange={(value) => setFare(index, "seatsAllocated", value)} numeric />
              </View>
              <View style={styles.row}>
                <TextField label="Checked baggage (kg)" value={fare.checkedBaggageKg} onChange={(value) => setFare(index, "checkedBaggageKg", value)} numeric />
                <TextField label="Cabin baggage (kg)" value={fare.cabinBaggageKg} onChange={(value) => setFare(index, "cabinBaggageKg", value)} numeric />
                <TextField label="Change fee (MWK)" value={fare.changeFee} onChange={(value) => setFare(index, "changeFee", value)} numeric />
                <TextField label="Max passengers per booking" value={fare.maxPassengersPerBooking} onChange={(value) => setFare(index, "maxPassengersPerBooking", value)} numeric />
              </View>
              <View style={styles.chipRow}>
                <Chip label={fare.refundable ? "Refundable" : "Non-refundable"} active={fare.refundable} onPress={() => setFare(index, "refundable", !fare.refundable)} />
                <Chip label={fare.changeable ? "Changes allowed" : "No changes"} active={fare.changeable} onPress={() => setFare(index, "changeable", !fare.changeable)} />
                <Chip label={fare.seatSelection ? "Seat selection" : "Seat assigned later"} active={fare.seatSelection} onPress={() => setFare(index, "seatSelection", !fare.seatSelection)} />
              </View>
            </View>
          ))}
          <Btn label="Add another fare" icon="add-outline" variant="outline" onPress={() => setForm((f) => ({ ...f, fares: [...f.fares, emptyFare("10")] }))} />
        </Card>

        <Messages error={error} notice={notice} />
        <View style={styles.row}>
          <Btn label={current ? "Save changes" : "Save draft flight"} icon="save-outline" onPress={() => void save(false)} busy={saving} />
          {current && current.status !== "draft" ? (
            <Btn label="Manage publishing" icon="cloud-upload-outline" variant="gold" onPress={() => void openPublish(current)} disabled={saving} />
          ) : null}
          <Btn
            label="Back to flights"
            icon="arrow-back-outline"
            variant="outline"
            disabled={saving}
            onPress={() => {
              resetMessages();
              setCurrent(null);
              setDetail(null);
              setView("list");
            }}
          />
        </View>
      </View>
    );
  }

  /* ── Publish screen ── */

  if (view === "publish" && current) {
    const active = current.status === "published" || current.status === "paused";
    const payable = ["draft", "pending_payment", "ready_to_publish", "rejected", "expired"].includes(current.status);
    const currentReadiness = detail?.readiness ?? readiness;
    const canPublish = Boolean(currentReadiness?.canPublish);
    const fee = currentReadiness?.publishingFee ?? readiness?.publishingFee ?? 2000;
    const latest = (detail?.publishingPayments ?? [])[0];

    return (
      <View style={styles.page}>
        <PageHeader
          title="Publishing fee"
          description="Same rules as parcel services: pay Lumticket's platform fee once to publish this flight. Customer fares are paid into your own verified PayChangu merchant account, and commission is invoiced on your settlement."
        />
        <Messages error={error || payError} notice={notice} />
        <Card>
          <View style={styles.between}>
            <View style={{ flex: 1, minWidth: 220 }}>
              <Text style={styles.heading}>
                {current.flightNumber} · {current.originCode} → {current.destinationCode}
              </Text>
              <Text style={styles.meta}>
                Departs {fmtDateTime(current.departureAt)} · {current.fares.length} fare{current.fares.length === 1 ? "" : "s"}
              </Text>
            </View>
            <Pill label={STATUS_LABEL[current.status] ?? current.status} tone={statusTone(current.status)} />
          </View>
        </Card>

        <Card>
          <Heading icon="shield-outline">Readiness check</Heading>
          <View style={styles.row}>
            <Pill label={currentReadiness?.kybVerified ? "KYB verified" : "KYB incomplete"} tone={currentReadiness?.kybVerified ? "success" : "error"} />
            <Pill label={currentReadiness?.businessActive ? "Business active" : "Business inactive"} tone={currentReadiness?.businessActive ? "success" : "error"} />
            <Pill label={currentReadiness?.merchantReady ? "Merchant account verified" : "Merchant account not ready"} tone={currentReadiness?.merchantReady ? "success" : "error"} />
          </View>
          {currentReadiness?.issues?.length ? (
            <Text style={styles.error}>{currentReadiness.issues.join(" ")}</Text>
          ) : (
            <Text style={styles.meta}>Your business can receive customer fare payments. Publishing is allowed.</Text>
          )}
        </Card>

        {active ? (
          <Card>
            <Text style={styles.heading}>{current.status === "published" ? "This flight is live" : "This flight is paused"}</Text>
            <Text style={styles.meta}>
              {current.status === "published"
                ? "Customers can search and book it. Pause it to stop new bookings."
                : "Resume it after the readiness check passes again. No new fee is needed."}
            </Text>
            <View style={styles.row}>
              <Btn
                label={current.status === "published" ? "Pause flight" : "Resume flight"}
                icon={current.status === "published" ? "pause-outline" : "play-outline"}
                variant={current.status === "published" ? "danger" : "gold"}
                onPress={() => void runAction(current.status === "published" ? "pause" : "resume", current)}
                busy={actionBusy === `${current.status === "published" ? "pause" : "resume"}:${current.id}`}
              />
              <Btn label="Manifest & boarding" icon="qr-code-outline" variant="outline" onPress={() => void openManifest(current)} />
              <Btn label="Back to flights" icon="arrow-back-outline" variant="outline" onPress={() => { resetMessages(); setView("list"); }} />
            </View>
          </Card>
        ) : (
          <Card>
            <View style={styles.between}>
              <View>
                <Text style={styles.label}>Publishing fee</Text>
                <Text style={styles.feeText}>{formatPrice(fee, "MWK")}</Text>
                <Text style={styles.meta}>Paid once to Lumticket for this flight. Republishing after material edits needs a new fee.</Text>
              </View>
              <Pill
                label={payStage === "verified" ? "Fee verified" : payStage === "waiting" ? "Waiting for confirmation" : payStage === "failed" ? "Payment failed" : "Not paid"}
                tone={payStage === "verified" ? "success" : payStage === "failed" ? "error" : "gold"}
              />
            </View>
            {latest && payStage !== "verified" ? (
              <Text style={styles.meta}>
                Latest attempt: {latest.method.toUpperCase()} · {formatPrice(latest.amount, latest.currency)} · {latest.status}
              </Text>
            ) : null}
            {payNotice ? <Text style={styles.notice}>{payNotice}</Text> : null}
            {payError ? <Text style={styles.error}>{payError}</Text> : null}

            {!canPublish ? (
              <Text style={styles.error}>Fix the readiness items above before paying the publishing fee.</Text>
            ) : payStage === "verified" ? (
              <View style={styles.row}>
                <Btn label="Publish flight" icon="cloud-upload-outline" variant="gold" onPress={() => void publishNow()} busy={publishing} />
              </View>
            ) : payStage === "waiting" && paymentId ? (
              <View style={styles.row}>
                <Btn label="Check payment" icon="refresh" variant="gold" onPress={() => void checkPayment()} />
              </View>
            ) : (
              <>
                <Text style={styles.label}>Pay with</Text>
                <View style={styles.chipRow}>
                  <Chip label="TNM Mpamba" active={payMethod === "tnm"} onPress={() => setPayMethod("tnm")} />
                  <Chip label="Airtel Money" active={payMethod === "airtel"} onPress={() => setPayMethod("airtel")} />
                </View>
                <View style={styles.row}>
                  <TextField label="Mobile money number" value={payPhone} onChange={setPayPhone} placeholder="0999 123 456" numeric />
                </View>
                <Text style={styles.meta}>PayChangu sends a PIN prompt to this number. The fee is always the server amount above.</Text>
                <View style={styles.row}>
                  <Btn
                    label={payable ? "Pay publishing fee" : "Start payment"}
                    icon="phone-portrait-outline"
                    variant="gold"
                    onPress={() => void pay()}
                    busy={payStage === "starting"}
                    disabled={!canPublish}
                  />
                </View>
              </>
            )}
          </Card>
        )}

        <View style={styles.row}>
          <Btn label="Back to flights" icon="arrow-back-outline" variant="outline" onPress={() => { resetMessages(); setCurrent(null); setDetail(null); setView("list"); }} />
        </View>
      </View>
    );
  }

  /* ── Manifest screen ── */

  if (view === "manifest" && current) {
    const op = manifest?.flight.operationStatus ?? current.operationStatus;
    return (
      <View style={styles.page}>
        <PageHeader
          title={`Manifest · ${current.flightNumber}`}
          description={`${current.originCode} → ${current.destinationCode} · departs ${fmtDateTime(current.departureAt)}`}
        />
        <Messages error={error} notice={notice} />
        <Card>
          <View style={styles.between}>
            <Text style={styles.heading}>
              {current.flightNumber} {current.originCode} → {current.destinationCode}
            </Text>
            <Pill label={OP_LABEL[op] ?? op} tone={opTone(op)} />
          </View>
          {manifest?.flight.delayMinutes ? (
            <Text style={styles.meta}>Delayed by {manifest.flight.delayMinutes} minutes{manifest.flight.disruptionReason ? ` · ${manifest.flight.disruptionReason}` : ""}</Text>
          ) : null}
          <View style={styles.row}>
            <StatCard label="Booked" value={String(manifest?.counts.booked ?? 0)} icon="document-text-outline" />
            <StatCard label="Checked in" value={String(manifest?.counts.checkedIn ?? 0)} icon="checkmark-circle" />
            <StatCard label="Boarded" value={String(manifest?.counts.boarded ?? 0)} icon="qr-code-outline" />
            <StatCard label="Not boarded" value={String(manifest?.counts.notBoarded ?? 0)} icon="information-circle-outline" />
          </View>
        </Card>

        <Card>
          <Heading icon="airplane-outline">Flight operations</Heading>
          <Text style={styles.meta}>Operate the flight in order: open boarding → close boarding → depart → arrive → complete. Delay and cancel need a reason.</Text>
          <View style={styles.row}>
            <TextField label="Reason (delay / cancel)" value={opReason} onChange={setOpReason} placeholder="Weather, technical, operational" />
            <TextField label="Delay minutes" value={opDelay} onChange={setOpDelay} numeric />
          </View>
          <View style={styles.row}>
            <Btn label="Open boarding" icon="qr-code-outline" variant="gold" onPress={() => void operate(current.id, "open-boarding")} busy={actionBusy === "op:open-boarding"} />
            <Btn label="Close boarding" icon="lock-closed" variant="outline" onPress={() => void operate(current.id, "close-boarding")} busy={actionBusy === "op:close-boarding"} />
            <Btn label="Depart" icon="airplane-outline" variant="gold" onPress={() => void operate(current.id, "depart")} busy={actionBusy === "op:depart"} />
            <Btn label="Arrive" icon="location-outline" variant="outline" onPress={() => void operate(current.id, "arrive")} busy={actionBusy === "op:arrive"} />
            <Btn label="Complete" icon="checkmark-circle" variant="outline" onPress={() => void operate(current.id, "complete")} busy={actionBusy === "op:complete"} />
            <Btn label="Delay" icon="refresh" variant="outline" onPress={() => void operate(current.id, "delay")} busy={actionBusy === "op:delay"} />
            <Btn label="Cancel flight" icon="close-outline" variant="danger" onPress={() => void operate(current.id, "cancel")} busy={actionBusy === "op:cancel"} />
          </View>
        </Card>

        {manifestLoading ? <SkeletonList /> : null}
        {!manifestLoading && manifest && manifest.passengers.length === 0 ? (
          <EmptyNote>No passengers have booked this flight yet.</EmptyNote>
        ) : null}
        {!manifestLoading && manifest
          ? manifest.passengers.map((passenger) => (
              <Card key={passenger.id}>
                <View style={styles.between}>
                  <View style={{ flex: 1, minWidth: 200 }}>
                    <Text style={styles.heading}>
                      {passenger.name} · seat {passenger.seatNumber ?? "—"}
                    </Text>
                    <Text style={styles.meta}>
                      {passenger.bookingReference} · {cabinLabel(passenger.cabinClass)} · ticket {passenger.ticketNumber}
                    </Text>
                    <Text style={styles.meta}>
                      {passenger.contactEmail ?? "no email"} · {passenger.contactPhone ?? "no phone"}
                      {passenger.checkedInAt ? ` · checked in ${fmtDateTime(passenger.checkedInAt)}` : ""}
                      {passenger.boardedAt ? ` · boarded ${fmtDateTime(passenger.boardedAt)}` : ""}
                    </Text>
                  </View>
                  <Pill
                    label={PASSENGER_LABEL[passenger.status] ?? passenger.status}
                    tone={passenger.status === "boarded" ? "success" : passenger.status === "checked_in" ? "info" : passenger.status === "booked" ? "neutral" : "error"}
                  />
                </View>
                <View style={styles.row}>
                  {passenger.status === "booked" && passenger.bookingStatus === "confirmed" ? (
                    <Btn
                      label="Check in"
                      icon="checkmark-circle"
                      variant="gold"
                      onPress={() => void checkIn(current.id, passenger.bookingReference, passenger.id)}
                      busy={actionBusy === `checkin:${passenger.id}`}
                    />
                  ) : null}
                </View>
              </Card>
            ))
          : null}

        <View style={styles.row}>
          <Btn label="Boarding scan" icon="qr-code-outline" variant="gold" onPress={() => { setScanFlightId(current.id); resetMessages(); setView("scan"); }} />
          <Btn label="Back to flights" icon="arrow-back-outline" variant="outline" onPress={() => { resetMessages(); setCurrent(null); setView("list"); }} />
        </View>
      </View>
    );
  }

  /* ── Boarding scan screen ── */

  if (view === "scan") {
    const scannable = flights.filter((flight) => !["archived", "draft", "pending_payment"].includes(flight.status));
    const selected = flights.find((flight) => flight.id === scanFlightId) ?? null;
    return (
      <View style={styles.page}>
        <PageHeader
          title="Boarding scan"
          description="Validate a boarding pass at the gate. Each passenger can board only once; every scan is logged with staff, flight and time."
        />
        <Messages error={error} notice={notice} />
        <Card>
          <Heading icon="qr-code-outline">Select flight</Heading>
          {scannable.length === 0 ? (
            <Text style={styles.meta}>No published flights yet. Publish a flight before boarding.</Text>
          ) : (
            <View style={styles.chipRow}>
              {scannable.map((flight) => (
                <Chip
                  key={flight.id}
                  label={`${flight.flightNumber} ${flight.originCode}→${flight.destinationCode} · ${OP_LABEL[flight.operationStatus] ?? flight.operationStatus}`}
                  active={scanFlightId === flight.id}
                  onPress={() => setScanFlightId(flight.id)}
                />
              ))}
            </View>
          )}
          {selected ? (
            <Text style={styles.meta}>Departs {fmtDateTime(selected.departureAt)} · {OP_LABEL[selected.operationStatus] ?? selected.operationStatus}</Text>
          ) : null}
          <View style={styles.row}>
            <TextField label="Boarding-pass token" value={scanToken} onChange={setScanToken} placeholder="Paste or scan the token" />
            <TextField label="Gate / device" value={scanDevice} onChange={setScanDevice} />
          </View>
          <Btn label="Validate boarding pass" icon="qr-code-outline" variant="gold" onPress={() => void scan()} busy={scanBusy} />
        </Card>

        {scanResult ? (
          <Card style={scanResult.result === "boarded" ? styles.readyCard : styles.warningCard}>
            <View style={styles.between}>
              <Text style={styles.heading}>{scanResult.message}</Text>
              <Pill
                label={scanResult.result.replace(/-/g, " ")}
                tone={scanResult.result === "boarded" ? "success" : scanResult.result === "already-boarded" ? "gold" : "error"}
              />
            </View>
            {scanResult.name ? (
              <Text style={styles.meta}>
                {scanResult.name}{scanResult.seat ? ` · seat ${scanResult.seat}` : ""}
              </Text>
            ) : null}
          </Card>
        ) : null}

        {scanHistory.length > 0 ? (
          <Card>
            <Heading icon="document-text-outline">Recent scans</Heading>
            {scanHistory.map((line, index) => (
              <Text key={`${line.at}-${index}`} style={styles.meta}>
                {fmtDateTime(line.at)} · {line.result.replace(/-/g, " ")} · {line.message}
              </Text>
            ))}
          </Card>
        ) : null}
      </View>
    );
  }

  /* ── List screen ── */

  const listedFlights = publishedOnly
    ? flights.filter((row) => row.status === "published" || row.status === "paused")
    : flights;
  const publishedCount = listedFlights.filter((row) => row.status === "published").length;
  const draftCount = listedFlights.filter((row) => ["draft", "pending_payment", "ready_to_publish", "rejected", "expired"].includes(row.status)).length;
  const archivedCount = flights.filter((row) => row.status === "archived").length;
  const visibleRows = showArchived ? listedFlights : listedFlights.filter((row) => row.status !== "archived");
  const bookedTotal = listedFlights.reduce((total, row) => total + Number(row.bookedCount ?? 0), 0);

  return (
    <View style={styles.page}>
      <PageHeader
        title={publishedOnly ? "My flights" : "Flights & schedules"}
        description={
          publishedOnly
            ? "Flights that are live or paused, with their fares and passenger counts."
            : "Create dated flights with cabin fares, pay the publishing fee, then manage the manifest and boarding. Aircraft, routes and seat layouts have their own pages."
        }
        action={<Btn label="Add flight" icon="add-outline" variant="gold" onPress={openCreate} />}
      />
      <Messages error={error} notice={notice} />

      {!loading && readiness ? (
        readiness.canPublish ? (
          <Card style={styles.readyCard}>
            <Text style={styles.readyTitle}>Ready to publish</Text>
            <Text style={styles.meta}>
              KYB is verified and your merchant account can receive fare payments. Publishing fee: {formatPrice(readiness.publishingFee, "MWK")}.
            </Text>
          </Card>
        ) : (
          <Card style={styles.warningCard}>
            <Text style={styles.heading}>Before you can publish</Text>
            {readiness.issues.map((issue) => (
              <Text key={issue} style={styles.meta}>• {issue}</Text>
            ))}
          </Card>
        )
      ) : null}

      <View style={styles.row}>
        <StatCard label="Flights" value={String(listedFlights.length)} icon="airplane-outline" />
        <StatCard label="Published" value={String(publishedCount)} icon="cloud-upload-outline" />
        {!publishedOnly ? <StatCard label="Drafts & pending" value={String(draftCount)} icon="create-outline" /> : null}
        <StatCard label="Passengers booked" value={String(bookedTotal)} icon="document-text-outline" />
      </View>

      {!publishedOnly ? (
      <Card>
        <View style={styles.between}>
          <Heading icon="information-circle-outline">Setup</Heading>
          <View style={styles.row}>
            <Btn label="Add aircraft" icon="add-outline" variant="outline" onPress={() => setSetup(setup === "aircraft" ? "none" : "aircraft")} />
            <Btn label="Add route" icon="add-outline" variant="outline" onPress={() => setSetup(setup === "route" ? "none" : "route")} />
          </View>
        </View>
        <Text style={styles.meta}>
          Aircraft: {aircraft.length ? aircraft.map((item) => `${item.registration} (${item.capacity} seats)`).join(", ") : "none yet"} · Routes:{" "}
          {routes.length ? routes.map((route) => `${route.originCode}→${route.destinationCode}`).join(", ") : "none yet"}
        </Text>

        {setup === "aircraft" ? (
          <View style={styles.subCard}>
            <Text style={styles.heading}>Register aircraft</Text>
            <Text style={styles.meta}>Seat labels are unique. The aircraft cabin layout generates the seat map; capacity is derived from it.</Text>
            <View style={styles.row}>
              <TextField label="Registration" value={acRegistration} onChange={setAcRegistration} placeholder="e.g. 7Q-MWL" />
              <TextField label="Model" value={acModel} onChange={setAcModel} placeholder="e.g. Bombardier CRJ-100" />
              <TextField label="Display name" value={acName} onChange={setAcName} placeholder="e.g. Lilongwe Express" />
            </View>
            <Text style={styles.label}>Cabin class for the seats</Text>
            <View style={styles.chipRow}>
              {CABINS.map((cabin) => (
                <Chip key={cabin.value} label={cabin.label} active={acCabin === cabin.value} onPress={() => setAcCabin(cabin.value)} />
              ))}
            </View>
            <View style={styles.row}>
              <TextField label="Rows" value={acRows} onChange={setAcRows} numeric />
              <TextField label="Seats per row" value={acPerRow} onChange={setAcPerRow} numeric />
            </View>
            <Btn label="Save aircraft" icon="save-outline" variant="gold" onPress={() => void createAircraft()} busy={actionBusy === "aircraft"} />
            {aircraft.length > 0 ? (
              <View style={styles.row}>
                {aircraft.map((item) => (
                  <Btn
                    key={item.id}
                    label={`Remove ${item.registration}`}
                    icon="trash-outline"
                    variant="danger"
                    onPress={() => void removeAircraft(item)}
                    busy={actionBusy === `aircraft-del:${item.id}`}
                  />
                ))}
              </View>
            ) : null}
          </View>
        ) : null}

        {setup === "route" ? (
          <View style={styles.subCard}>
            <Text style={styles.heading}>Add route</Text>
            <Text style={styles.meta}>Pick airports from the directory. Direct routes only.</Text>
            <View style={styles.row}>
              <TextField label="Route code (optional)" value={routeCode} onChange={setRouteCode} placeholder="e.g. LLW-JNB" />
              <TextField label="Duration (minutes)" value={routeMinutes} onChange={setRouteMinutes} numeric />
              <TextField label="Description (optional)" value={routeDescription} onChange={setRouteDescription} />
            </View>
            <Text style={styles.label}>Origin airport</Text>
            <View style={styles.chipRow}>
              {airports.map((airport) => (
                <Chip key={`o-${airport.code}`} label={`${airport.code} ${airport.city}`} active={routeOrigin === airport.code} onPress={() => setRouteOrigin(airport.code)} />
              ))}
            </View>
            <Text style={styles.label}>Destination airport</Text>
            <View style={styles.chipRow}>
              {airports.map((airport) => (
                <Chip key={`d-${airport.code}`} label={`${airport.code} ${airport.city}`} active={routeDestination === airport.code} onPress={() => setRouteDestination(airport.code)} />
              ))}
            </View>
            <Btn label="Save route" icon="save-outline" variant="gold" onPress={() => void createRoute()} busy={actionBusy === "route"} />
            {routes.length > 0 ? (
              <View style={styles.row}>
                {routes.map((route) => (
                  <Btn
                    key={route.id}
                    label={`Remove ${route.originCode}→${route.destinationCode}`}
                    icon="trash-outline"
                    variant="danger"
                    onPress={() => void removeRoute(route)}
                    busy={actionBusy === `route-del:${route.id}`}
                  />
                ))}
              </View>
            ) : null}
          </View>
        ) : null}
      </Card>
      ) : null}

      {archivedCount > 0 && !publishedOnly ? (
        <View style={styles.row}>
          <Btn
            label={showArchived ? "Hide archived" : `Show archived (${archivedCount})`}
            icon="archive-outline"
            variant="outline"
            onPress={() => setShowArchived((value) => !value)}
          />
        </View>
      ) : null}

      {loading ? <SkeletonList /> : null}
      {!loading && visibleRows.length === 0 ? (
        <EmptyNote>
          {publishedOnly
            ? "No published flights yet. Create a flight and pay the publishing fee to make it live."
            : flights.length === 0
              ? "No flights yet. Add an aircraft and a route first, then create your first flight."
              : "No active flights. Turn on Show archived to see deleted flights."}
        </EmptyNote>
      ) : null}

      {visibleRows.map((flight) => {
        const pendingAction = confirm && confirm.id === flight.id ? confirm.kind : null;
        const seatsTotal = flight.fares.reduce((n, fare) => n + fare.seatsAllocated, 0);
        const seatsRemaining = flight.fares.reduce((n, fare) => n + fare.remainingSeats, 0);
        return (
          <Card key={flight.id}>
            <View style={styles.between}>
              <View style={{ flex: 1, minWidth: 220 }}>
                <Text style={styles.heading}>
                  {flight.flightNumber} · {flight.originCode} → {flight.destinationCode}
                </Text>
                <Text style={styles.meta}>
                  Departs {fmtDateTime(flight.departureAt)} · arrives {fmtDateTime(flight.arrivalAt)}
                </Text>
              </View>
              <View style={styles.row}>
                <Pill label={STATUS_LABEL[flight.status] ?? flight.status} tone={statusTone(flight.status)} />
                <Pill label={OP_LABEL[flight.operationStatus] ?? flight.operationStatus} tone={opTone(flight.operationStatus)} />
              </View>
            </View>
            <Text style={styles.meta}>
              {flight.fares.map((fare) => `${cabinLabel(fare.cabinClass)} ${fare.fareName} ${formatPrice(fare.price, fare.currency)} (${fare.remainingSeats}/${fare.seatsAllocated})`).join(" · ")}
            </Text>
            <Text style={styles.meta}>
              Aircraft {flight.aircraft?.registration ?? "—"} · {flight.bookedCount ?? 0} of {seatsTotal} seats booked · {seatsRemaining} remaining
              {flight.publishedAt ? ` · published ${fmtDateTime(flight.publishedAt)}` : ""}
            </Text>

            {pendingAction ? (
              <View style={styles.confirmBox}>
                <Text style={styles.heading}>{pendingAction === "archive" ? "Delete this flight?" : "Pause this flight?"}</Text>
                <Text style={styles.meta}>
                  {pendingAction === "archive"
                    ? "It leaves your active list and customers can no longer book it. Booking, passenger and payment history is kept."
                    : "Customers can no longer book it until you resume it."}
                </Text>
                <View style={styles.row}>
                  <Btn
                    label={pendingAction === "archive" ? "Yes, delete" : "Yes, pause"}
                    icon={pendingAction === "archive" ? "trash-outline" : "pause-outline"}
                    variant="danger"
                    onPress={() => void runAction(pendingAction, flight)}
                    busy={actionBusy === `${pendingAction}:${flight.id}`}
                  />
                  <Btn label="Cancel" icon="close-outline" variant="outline" onPress={() => setConfirm(null)} />
                </View>
              </View>
            ) : (
              <View style={styles.row}>
                {flight.status === "published" ? (
                  <Btn label="Pause" icon="pause-outline" variant="outline" onPress={() => setConfirm({ id: flight.id, kind: "pause" })} />
                ) : null}
                {flight.status === "paused" ? (
                  <Btn label="Resume" icon="play-outline" variant="gold" onPress={() => void runAction("resume", flight)} busy={actionBusy === `resume:${flight.id}`} />
                ) : null}
                {["draft", "pending_payment", "ready_to_publish", "rejected", "expired"].includes(flight.status) ? (
                  <Btn label={flight.status === "draft" ? "Publish" : "Payment & publish"} icon="cloud-upload-outline" variant="gold" onPress={() => void openPublish(flight)} />
                ) : null}
                {flight.status !== "archived" ? (
                  <Btn label="Edit" icon="create-outline" variant="outline" onPress={() => void openEdit(flight)} />
                ) : null}
                {flight.status !== "archived" ? (
                  <Btn label="Manifest" icon="qr-code-outline" variant="outline" onPress={() => void openManifest(flight)} />
                ) : null}
                {flight.status !== "archived" ? (
                  <Btn label="Delete" icon="trash-outline" variant="danger" onPress={() => setConfirm({ id: flight.id, kind: "archive" })} />
                ) : null}
              </View>
            )}
          </Card>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { gap: 14 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 10, alignItems: "flex-end", marginTop: 8 },
  between: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" },
  field: { flexGrow: 1, flexBasis: 220 },
  multiline: { minHeight: 86, textAlignVertical: "top" },
  heading: { color: ws.ink, fontSize: 15, fontWeight: "600" },
  headingRow: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 6 },
  headingIcon: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: ws.blueSurface,
    alignItems: "center",
    justifyContent: "center",
  },
  sectionHeading: { color: ws.navy950, fontSize: 16, fontWeight: "700" },
  label: { color: ws.inkMuted, fontSize: 12, fontWeight: "600", marginTop: 10, marginBottom: 6 },
  meta: { color: ws.inkMuted, fontSize: 12, marginTop: 4 },
  error: { color: ws.error, backgroundColor: ws.errorSurface, borderRadius: 12, padding: 10, fontSize: 13 },
  notice: { color: ws.success, backgroundColor: ws.successSurface, borderRadius: 12, padding: 10, fontSize: 13 },
  readyCard: { backgroundColor: ws.successSurface, borderColor: ws.success },
  warningCard: { backgroundColor: ws.warningSurface, borderColor: ws.gold400, gap: 6 },
  readyTitle: { color: ws.success, fontSize: 14, fontWeight: "700" },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 6 },
  subCard: { borderWidth: 1, borderColor: ws.glassBorderSoft, borderRadius: 12, padding: 12, marginTop: 10, gap: 4 },
  feeText: { color: ws.navy950, fontSize: 28, fontWeight: "700", marginTop: 2 },
  confirmBox: { backgroundColor: ws.warningSurface, borderRadius: 12, padding: 12, marginTop: 10, gap: 6 },
});
