import { useCallback, useEffect, useMemo, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import type { WorkspaceSession } from "../../hooks/useWorkspaceSession";
import {
  checkInFlightPassenger,
  deleteAirport,
  deleteFlightAircraft,
  deleteFlightRoute,
  getFlightManifest,
  listAirports,
  listFlightAircraft,
  listFlightRoutes,
  listFlights,
  runFlightOperation,
  saveAirport,
  saveFlightAircraft,
  saveFlightRoute,
  type AirportRecord,
  type FlightAircraftRecord,
  type FlightCabinClass,
  type FlightManifest,
  type FlightRecord,
  type FlightRouteRecord,
  type FlightSeatRecord,
} from "../../lib/api";
import {
  buildFlightSeatMap,
  cycleFlightSeat,
  FLIGHT_CABIN_LABEL,
  FLIGHT_CABINS,
  inferFlightLayout,
  rebuildFlightSeatMap,
  summarizeFlightSeats,
} from "../../lib/flight-seats";
import { Text } from "./AppText";
import { SkeletonList } from "./Skeleton";
import { ws } from "./theme";
import { Btn, Card, Chip, EmptyNote, FieldBox, FieldInput, PageHeader, Pill, Select, StatCard } from "./ui";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function pad(n: number) {
  return String(n).padStart(2, "0");
}

function fmtDateTime(value: string | null | undefined) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}, ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())} UTC`;
}

function formatDuration(minutes: number) {
  const total = Math.max(0, Math.round(minutes));
  const hours = Math.floor(total / 60);
  const rest = total % 60;
  if (hours && rest) return `${hours}h ${rest}m`;
  if (hours) return `${hours}h`;
  return `${rest}m`;
}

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

function opTone(status: string): "neutral" | "gold" | "success" | "error" | "info" {
  if (status === "completed" || status === "arrived") return "success";
  if (status === "cancelled") return "error";
  if (status === "delayed" || status === "boarding") return "gold";
  if (status === "scheduled") return "neutral";
  return "info";
}

function Messages({ error, notice }: { error?: string; notice?: string }) {
  return (
    <>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {notice ? <Text style={styles.notice}>{notice}</Text> : null}
    </>
  );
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

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.fact}>
      <Text style={styles.factLabel}>{label}</Text>
      <Text style={styles.factValue} numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}

function cabinSummary(counts: Record<string, number>) {
  return FLIGHT_CABINS.filter((cabin) => (counts[cabin.value] ?? 0) > 0)
    .map((cabin) => `${cabin.label} ${counts[cabin.value]}`)
    .join(" · ");
}

/* --------------------------------- aircraft -------------------------------- */

interface AircraftForm {
  registration: string;
  model: string;
  displayName: string;
  status: "active" | "inactive";
  cabinClass: FlightCabinClass;
  rows: string;
  perRow: string;
}

function emptyAircraft(): AircraftForm {
  return {
    registration: "",
    model: "",
    displayName: "",
    status: "active",
    cabinClass: "economy",
    rows: "10",
    perRow: "4",
  };
}

export function FlightAircraftPanel({ session }: { session: WorkspaceSession }) {
  const [aircraft, setAircraft] = useState<FlightAircraftRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState<AircraftForm>(emptyAircraft);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    try {
      const result = await listFlightAircraft();
      setAircraft(result.aircraft ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load your aircraft.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  function startCreate() {
    setError("");
    setNotice("");
    setEditingId(null);
    setForm(emptyAircraft());
    setOpen(true);
  }

  function startEdit(item: FlightAircraftRecord) {
    setError("");
    setNotice("");
    setEditingId(item.id);
    setForm({
      registration: item.registration,
      model: item.model ?? "",
      displayName: item.displayName ?? "",
      status: item.status,
      cabinClass: "economy",
      rows: "10",
      perRow: "4",
    });
    setOpen(true);
  }

  function closeForm() {
    setEditingId(null);
    setForm(emptyAircraft());
    setOpen(false);
  }

  async function save() {
    setError("");
    setNotice("");
    const registration = form.registration.trim().toUpperCase();
    if (registration.length < 2) {
      setError("Add the aircraft registration, for example 7Q-MWL.");
      return;
    }
    const payload: Record<string, unknown> = {
      registration,
      model: form.model.trim() || null,
      displayName: form.displayName.trim() || null,
      status: form.status,
    };
    if (editingId === null) {
      const rows = Number(form.rows);
      const perRow = Number(form.perRow);
      if (!Number.isInteger(rows) || rows < 1 || rows > 100 || !Number.isInteger(perRow) || perRow < 1 || perRow > 8) {
        setError("Enter rows (1-100) and seats per row (1-8).");
        return;
      }
      if (rows * perRow > 1000) {
        setError("An aircraft can have at most 1000 seats.");
        return;
      }
      payload.seats = buildFlightSeatMap(rows, perRow, Math.ceil(perRow / 2), form.cabinClass);
    }
    setBusy("save");
    try {
      const result = await saveFlightAircraft(editingId, payload);
      setNotice(
        editingId === null
          ? `Aircraft ${result.aircraft.registration} saved with ${result.aircraft.capacity} seats. Change its seat layout from Seat layouts.`
          : `Aircraft ${result.aircraft.registration} updated.`,
      );
      closeForm();
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the aircraft.");
    } finally {
      setBusy("");
    }
  }

  async function remove(item: FlightAircraftRecord) {
    setError("");
    setNotice("");
    setBusy(`delete:${item.id}`);
    try {
      await deleteFlightAircraft(item.id);
      setNotice(`Aircraft ${item.registration} removed.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not remove the aircraft. It may be used by a flight.");
    } finally {
      setBusy("");
    }
  }

  const active = aircraft.filter((item) => item.status === "active").length;
  const seats = aircraft.reduce((total, item) => total + Number(item.capacity || 0), 0);
  return (
      <View style={styles.page}>
        <PageHeader
          title="Aircraft"
          description="Your fleet, its cabin classes and seat capacity. Seat layouts are edited on the Seat layouts page."
          action={<Btn label="Add aircraft" icon="add-outline" variant="gold" onPress={startCreate} />}
        />
        <Messages error={error} notice={notice} />
        <View style={styles.row}>
          <StatCard label="Aircraft" value={String(aircraft.length)} icon="airplane-outline" />
          <StatCard label="Active" value={String(active)} icon="checkmark-circle" />
          <StatCard label="Total seats" value={String(seats)} icon="document-text-outline" />
        </View>

        {open ? (
          <Card>
            <Text style={styles.heading}>{editingId === null ? "Register aircraft" : "Edit aircraft"}</Text>
            <Text style={styles.meta}>
              {editingId === null
                ? "Start with a simple cabin map. You can change rows, the aisle and each seat's cabin class in Seat layouts."
                : "Change the aircraft details. Its seat map stays unchanged here."}
            </Text>
            <View style={styles.row}>
              <TextField label="Registration" value={form.registration} onChange={(value) => setForm((f) => ({ ...f, registration: value }))} placeholder="e.g. 7Q-MWL" />
              <TextField label="Model" value={form.model} onChange={(value) => setForm((f) => ({ ...f, model: value }))} placeholder="e.g. Bombardier CRJ-100" />
              <TextField label="Display name" value={form.displayName} onChange={(value) => setForm((f) => ({ ...f, displayName: value }))} placeholder="e.g. Lilongwe Express" />
            </View>
            <View style={styles.chipRow}>
              <Chip label="Active" active={form.status === "active"} onPress={() => setForm((f) => ({ ...f, status: "active" }))} />
              <Chip label="Inactive" active={form.status === "inactive"} onPress={() => setForm((f) => ({ ...f, status: "inactive" }))} />
            </View>
            {editingId === null ? (
              <>
                <Select
                  label="Cabin class for the first seat map"
                  value={form.cabinClass}
                  options={FLIGHT_CABINS.map((cabin) => ({ value: cabin.value, label: cabin.label }))}
                  onChange={(value) => setForm((f) => ({ ...f, cabinClass: value as FlightCabinClass }))}
                />
                <View style={styles.row}>
                  <TextField label="Rows" value={form.rows} onChange={(value) => setForm((f) => ({ ...f, rows: value }))} numeric />
                  <TextField label="Seats per row" value={form.perRow} onChange={(value) => setForm((f) => ({ ...f, perRow: value }))} numeric />
                </View>
              </>
            ) : null}
            <View style={styles.row}>
              <Btn label={editingId === null ? "Save aircraft" : "Save changes"} icon="save-outline" variant="gold" onPress={() => void save()} busy={busy === "save"} />
              <Btn label="Cancel" variant="outline" onPress={closeForm} disabled={busy === "save"} />
            </View>
          </Card>
        ) : null}

        {loading ? <SkeletonList /> : null}
        {!loading && aircraft.length === 0 ? (
          <EmptyNote>{"No aircraft registered yet. Add your first aircraft to start scheduling flights."}</EmptyNote>
        ) : null}

        {aircraft.map((item) => (
          <Card key={item.id}>
            <View style={styles.between}>
              <View style={{ flex: 1, minWidth: 180 }}>
                <Text style={styles.heading}>{item.registration}</Text>
                <Text style={styles.meta}>
                  {[item.displayName, item.model].filter(Boolean).join(" · ") || "Model and display name not set"}
                </Text>
              </View>
              <Pill label={item.status === "active" ? "Active" : "Inactive"} tone={item.status === "active" ? "success" : "neutral"} />
            </View>
            <View style={styles.factRow}>
              <Fact label="Capacity" value={`${item.capacity} seats`} />
              <Fact label="Cabins" value={cabinSummary(item.cabinCounts ?? {}) || "—"} />
              <Fact label="Seat map" value={`Version ${item.seatsVersion}`} />
            </View>
            <View style={styles.row}>
              <Btn label="Edit aircraft" icon="create-outline" variant="outline" onPress={() => startEdit(item)} />
              <Btn label="Remove" icon="trash-outline" variant="danger" onPress={() => void remove(item)} busy={busy === `delete:${item.id}`} />
            </View>
          </Card>
        ))}
      </View>
  );
}

/* ------------------------------- seat layouts ------------------------------ */

const SEAT_TONE: Record<FlightCabinClass, { bg: string; fg: string }> = {
  economy: { bg: "#eef3fa", fg: ws.navy800 },
  premium_economy: { bg: "rgba(229,161,0,0.22)", fg: ws.gold300 },
  business: { bg: ws.navy950, fg: "#ffffff" },
  first: { bg: ws.gold500, fg: ws.ink },
};

interface LayoutForm {
  rows: string;
  columns: string;
  aisleAfter: string;
}

function emptyLayoutForm(): LayoutForm {
  return { rows: "10", columns: "4", aisleAfter: "2" };
}

export function FlightSeatLayoutsPanel({ session }: { session: WorkspaceSession }) {
  const [aircraft, setAircraft] = useState<FlightAircraftRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [form, setForm] = useState<LayoutForm>(emptyLayoutForm);
  const [seats, setSeats] = useState<FlightSeatRecord[]>([]);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    try {
      const result = await listFlightAircraft();
      const rows = result.aircraft ?? [];
      setAircraft(rows);
      setSelectedId((current) => (current && rows.some((item) => item.id === current) ? current : null));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load your seat layouts.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const summary = useMemo(() => summarizeFlightSeats(seats), [seats]);
  const grid = useMemo(() => {
    const byRow = new Map<number, FlightSeatRecord[]>();
    seats.forEach((seat) => {
      const list = byRow.get(seat.row) ?? [];
      list.push(seat);
      byRow.set(seat.row, list);
    });
    return [...byRow.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([row, list]) => [row, [...list].sort((a, b) => a.column.localeCompare(b.column))] as const);
  }, [seats]);

  function chooseAircraft(value: string) {
    setError("");
    setNotice("");
    const item = aircraft.find((row) => String(row.id) === value) ?? null;
    setSelectedId(item?.id ?? null);
    if (!item) {
      setForm(emptyLayoutForm());
      setSeats([]);
      return;
    }
    const layout = inferFlightLayout(item.seats ?? []);
    setForm({
      rows: String(layout.rows),
      columns: String(layout.columns),
      aisleAfter: String(layout.aisleAfter),
    });
    setSeats(item.seats ?? []);
  }

  function closeEditor() {
    setSelectedId(null);
    setForm(emptyLayoutForm());
    setSeats([]);
  }

  function changeShape(patch: Partial<Pick<LayoutForm, "rows" | "columns" | "aisleAfter">>) {
    const next = { ...form, ...patch };
    const rows = Number(next.rows);
    const columns = Number(next.columns);
    const aisleAfter = Number(next.aisleAfter);
    if (!Number.isInteger(rows) || rows < 1 || rows > 100 || !Number.isInteger(columns) || columns < 1 || columns > 8) {
      setForm(next);
      return;
    }
    if (rows * columns > 1000) {
      setError("An aircraft can have at most 1000 seats.");
      setForm(next);
      return;
    }
    const safeAisle = Number.isFinite(aisleAfter) ? Math.max(0, Math.min(Math.trunc(aisleAfter), columns - 1)) : 0;
    setError("");
    setForm({ ...next, aisleAfter: String(safeAisle) });
    setSeats((previous) => rebuildFlightSeatMap(rows, columns, safeAisle, previous));
  }

  function toggleSeat(index: number) {
    setSeats((current) => current.map((seat, i) => (i === index ? cycleFlightSeat(seat) : seat)));
  }

  async function save() {
    setError("");
    setNotice("");
    const selected = aircraft.find((item) => item.id === selectedId);
    if (!selected) {
      setError("Choose an aircraft first.");
      return;
    }
    if (seats.length === 0) {
      setError("The layout needs at least one seat.");
      return;
    }
    if (seats.length > 1000) {
      setError("An aircraft can have at most 1000 seats.");
      return;
    }
    setBusy("save");
    try {
      const result = await saveFlightAircraft(selected.id, { seats });
      setAircraft((rows) => rows.map((item) => (item.id === result.aircraft.id ? result.aircraft : item)));
      const layout = inferFlightLayout(result.aircraft.seats ?? []);
      setForm({ rows: String(layout.rows), columns: String(layout.columns), aisleAfter: String(layout.aisleAfter) });
      setSeats(result.aircraft.seats ?? seats);
      setNotice(`Seat layout for ${result.aircraft.registration} saved with ${result.aircraft.capacity} seats.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the seat layout.");
    } finally {
      setBusy("");
    }
  }

  const selected = aircraft.find((item) => item.id === selectedId) ?? null;
  const aircraftOptions = aircraft.map((item) => ({
    value: String(item.id),
    label: `${item.registration} · ${item.capacity} seats`,
    hint: `${cabinSummary(item.cabinCounts ?? {}) || "No cabin seats"} · ${item.status === "active" ? "Active" : "Inactive"}`,
  }));

  return (
    <View style={styles.page}>
      <PageHeader
        title="Seat layouts"
        description="Choose an aircraft you added on the Aircraft page. Set rows, columns and the aisle, then tap seats to change their cabin class."
      />
      <Messages error={error} notice={notice} />

      <Card>
        <Select
          label="Aircraft"
          value={selectedId ? String(selectedId) : ""}
          options={aircraftOptions}
          placeholder="Choose an aircraft"
          emptyNote="Add an aircraft first on the Aircraft page."
          onChange={chooseAircraft}
        />
        {!loading && aircraft.length === 0 ? (
          <Text style={styles.meta}>No aircraft yet. Add an aircraft on the Aircraft page, then choose it here.</Text>
        ) : null}
      </Card>

      {selected ? (
        <Card>
          <View style={styles.between}>
            <Text style={styles.heading}>{selected.registration} · {selected.capacity} seats</Text>
            <Btn label="Close" variant="outline" onPress={closeEditor} disabled={busy === "save"} />
          </View>
          <Text style={styles.meta}>Seat labels are unique. Capacity comes from the saved seat map, not a typed number.</Text>
          <View style={styles.row}>
            <TextField label="Rows" value={form.rows} onChange={(value) => changeShape({ rows: value })} numeric />
            <TextField label="Seats per row" value={form.columns} onChange={(value) => changeShape({ columns: value })} numeric />
            <TextField label="Aisle after seat" value={form.aisleAfter} onChange={(value) => changeShape({ aisleAfter: value })} numeric />
          </View>
          <Text style={styles.meta}>Aisle after 0 means no aisle. For 2-2 seating use 2; for 3-3 use 3.</Text>

          <View style={styles.legendRow}>
            {FLIGHT_CABINS.map((cabin) => (
              <View key={cabin.value} style={styles.legendItem}>
                <View style={[styles.legendSwatch, { backgroundColor: SEAT_TONE[cabin.value].bg, borderColor: ws.glassBorder }]} />
                <Text style={styles.meta}>{cabin.label} ({summary[cabin.value] ?? 0})</Text>
              </View>
            ))}
          </View>
          <Text style={styles.meta}>Tap a seat to cycle Economy → Premium Economy → Business → First. Total: {summary.total} seats.</Text>

          <View style={styles.cabin}>
            <View style={styles.cockpit}>
              <Text style={styles.cockpitText}>Front of cabin</Text>
            </View>
            {grid.map(([row, rowSeats]) => (
              <View key={row} style={styles.seatRow}>
                <Text style={styles.rowNumber}>{row}</Text>
                {rowSeats.map((seat) => {
                  const index = seats.findIndex((item) => item.seatNumber === seat.seatNumber);
                  const tone = SEAT_TONE[seat.cabinClass] ?? SEAT_TONE.economy;
                  const columnIndex = rowSeats.indexOf(seat);
                  const aisleAfter = Number(form.aisleAfter) || 0;
                  return (
                    <View key={seat.seatNumber} style={styles.seatWithAisle}>
                      {columnIndex === aisleAfter ? <View style={styles.aisle} /> : null}
                      <Pressable
                        onPress={() => toggleSeat(index)}
                        style={[styles.seat, { backgroundColor: tone.bg }]}
                        accessibilityRole="button"
                        accessibilityLabel={`Seat ${seat.seatNumber}, ${FLIGHT_CABIN_LABEL[seat.cabinClass]}`}
                      >
                        <Text style={[styles.seatText, { color: tone.fg }]}>{seat.seatNumber}</Text>
                        <Text style={[styles.seatCabin, { color: tone.fg }]}>
                          {FLIGHT_CABINS.find((cabin) => cabin.value === seat.cabinClass)?.short ?? "Y"}
                        </Text>
                      </Pressable>
                    </View>
                  );
                })}
              </View>
            ))}
          </View>

          <View style={styles.row}>
            <Btn label="Save changes" icon="save-outline" variant="gold" onPress={() => void save()} busy={busy === "save"} />
          </View>
        </Card>
      ) : null}

      {loading ? <SkeletonList /> : null}

      {aircraft.map((item) => (
        <Card key={item.id}>
          <View style={styles.between}>
            <View style={{ flex: 1, minWidth: 180 }}>
              <Text style={styles.heading}>{item.registration} · {item.capacity} seats</Text>
              <Text style={styles.meta}>
                {cabinSummary(item.cabinCounts ?? {}) || "No cabin seats"} · Seat map version {item.seatsVersion}
              </Text>
            </View>
            <Pill label={item.status === "active" ? "Active" : "Inactive"} tone={item.status === "active" ? "success" : "neutral"} />
          </View>
          <View style={styles.row}>
            <Btn
              label={selectedId === item.id ? "Editing seat layout" : "Edit seat layout"}
              icon="document-text-outline"
              variant={selectedId === item.id ? "gold" : "outline"}
              onPress={() => chooseAircraft(String(item.id))}
            />
          </View>
        </Card>
      ))}
    </View>
  );
}

/* ---------------------------------- routes --------------------------------- */

interface RouteForm {
  routeCode: string;
  originCode: string;
  destinationCode: string;
  durationMinutes: string;
  description: string;
  isActive: boolean;
}

function emptyRouteForm(): RouteForm {
  return {
    routeCode: "",
    originCode: "",
    destinationCode: "",
    durationMinutes: "120",
    description: "",
    isActive: true,
  };
}

export function FlightRoutesPanel({ session }: { session: WorkspaceSession }) {
  const [routes, setRoutes] = useState<FlightRouteRecord[]>([]);
  const [airports, setAirports] = useState<AirportRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState<RouteForm>(emptyRouteForm);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    try {
      const [routeResult, airportResult] = await Promise.all([listFlightRoutes(), listAirports(true)]);
      setRoutes(routeResult.routes ?? []);
      setAirports(airportResult.airports ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load your flight routes.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const activeAirports = useMemo(() => airports.filter((airport) => airport.isActive !== false), [airports]);
  const airportByCode = useMemo(() => new Map(airports.map((airport) => [airport.code, airport])), [airports]);
  const airportOptions = useMemo(
    () => activeAirports.map((airport) => ({ value: airport.code, label: `${airport.code} · ${airport.city} — ${airport.name}` })),
    [activeAirports],
  );

  function startCreate() {
    setError("");
    setNotice("");
    setEditingId(null);
    setForm(emptyRouteForm());
    setOpen(true);
  }

  function startEdit(route: FlightRouteRecord) {
    setError("");
    setNotice("");
    setEditingId(route.id);
    setForm({
      routeCode: route.routeCode ?? "",
      originCode: route.originCode,
      destinationCode: route.destinationCode,
      durationMinutes: String(route.durationMinutes),
      description: route.description ?? "",
      isActive: route.isActive,
    });
    setOpen(true);
  }

  function closeForm() {
    setEditingId(null);
    setForm(emptyRouteForm());
    setOpen(false);
  }

  async function save() {
    setError("");
    setNotice("");
    if (!form.originCode || !form.destinationCode) {
      setError("Choose the origin and destination airports.");
      return;
    }
    if (form.originCode === form.destinationCode) {
      setError("Origin and destination airports must be different.");
      return;
    }
    const duration = Number(form.durationMinutes);
    if (!Number.isFinite(duration) || duration < 10 || duration > 2880) {
      setError("Duration must be between 10 and 2880 minutes.");
      return;
    }
    setBusy("save");
    try {
      await saveFlightRoute(editingId, {
        routeCode: form.routeCode.trim() || null,
        originCode: form.originCode,
        destinationCode: form.destinationCode,
        durationMinutes: duration,
        description: form.description.trim() || null,
        isActive: form.isActive,
      });
      setNotice(editingId === null ? "Flight route saved." : "Flight route updated.");
      closeForm();
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the flight route.");
    } finally {
      setBusy("");
    }
  }

  async function remove(route: FlightRouteRecord) {
    setError("");
    setNotice("");
    setBusy(`delete:${route.id}`);
    try {
      await deleteFlightRoute(route.id);
      setNotice("Flight route removed.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not remove the route. It may be used by a flight.");
    } finally {
      setBusy("");
    }
  }

  return (
    <View style={styles.page}>
      <PageHeader
        title="Flight routes"
        description="Where your aircraft fly and how long each direct route takes. Pick airports from the list of airports you can use."
        action={<Btn label="Add route" icon="add-outline" variant="gold" onPress={startCreate} />}
      />
      <Messages error={error} notice={notice} />

      {open ? (
        <Card>
          <View style={styles.between}>
            <Text style={styles.heading}>{editingId === null ? "Add flight route" : "Edit flight route"}</Text>
            <Btn label="Close" variant="outline" onPress={closeForm} disabled={busy === "save"} />
          </View>
          {activeAirports.length === 0 ? (
            <EmptyNote>{"No active airports are available yet. Add an airport on the Airports & terminals page first."}</EmptyNote>
          ) : null}
          <Select
            label="Origin airport"
            value={form.originCode}
            options={airportOptions}
            placeholder="Choose origin airport"
            onChange={(value) => setForm((f) => ({ ...f, originCode: value }))}
          />
          <Select
            label="Destination airport"
            value={form.destinationCode}
            options={airportOptions.filter((option) => option.value !== form.originCode)}
            placeholder="Choose destination airport"
            onChange={(value) => setForm((f) => ({ ...f, destinationCode: value }))}
          />
          <View style={styles.row}>
            <TextField label="Route code (optional)" value={form.routeCode} onChange={(value) => setForm((f) => ({ ...f, routeCode: value }))} placeholder="e.g. LLW-JNB" />
            <TextField label="Duration (minutes)" value={form.durationMinutes} onChange={(value) => setForm((f) => ({ ...f, durationMinutes: value }))} numeric />
            <TextField label="Description (optional)" value={form.description} onChange={(value) => setForm((f) => ({ ...f, description: value }))} placeholder="e.g. Morning direct service" />
          </View>
          <View style={styles.chipRow}>
            <Chip label="Active" active={form.isActive} onPress={() => setForm((f) => ({ ...f, isActive: true }))} />
            <Chip label="Inactive" active={!form.isActive} onPress={() => setForm((f) => ({ ...f, isActive: false }))} />
          </View>
          <View style={styles.row}>
            <Btn label={editingId === null ? "Save route" : "Save changes"} icon="save-outline" variant="gold" onPress={() => void save()} busy={busy === "save"} />
            <Btn label="Cancel" variant="outline" onPress={closeForm} disabled={busy === "save"} />
          </View>
        </Card>
      ) : null}

      {loading ? <SkeletonList /> : null}
      {!loading && routes.length === 0 && !open ? (
        <EmptyNote>{"No flight route yet. Add your first route between two airports."}</EmptyNote>
      ) : null}

      {routes.map((route) => {
        const origin = route.origin ?? airportByCode.get(route.originCode);
        const destination = route.destination ?? airportByCode.get(route.destinationCode);
        return (
          <Card key={route.id}>
            <View style={styles.between}>
              <View style={{ flex: 1, minWidth: 180 }}>
                <Text style={styles.heading}>
                  {route.originCode} → {route.destinationCode}
                  {route.routeCode ? ` · ${route.routeCode}` : ""}
                </Text>
                <Text style={styles.meta}>
                  {origin ? `${origin.city}${origin.name ? ` — ${origin.name}` : ""}` : route.originCode}
                  {"  →  "}
                  {destination ? `${destination.city}${destination.name ? ` — ${destination.name}` : ""}` : route.destinationCode}
                </Text>
              </View>
              <Pill label={route.isActive ? "Active" : "Inactive"} tone={route.isActive ? "success" : "neutral"} />
            </View>
            <View style={styles.factRow}>
              <Fact label="Duration" value={formatDuration(route.durationMinutes)} />
              <Fact label="Origin timezone" value={origin?.timezone ?? "—"} />
              <Fact label="Destination timezone" value={destination?.timezone ?? "—"} />
            </View>
            {route.description ? <Text style={styles.meta}>{route.description}</Text> : null}
            <View style={styles.row}>
              <Btn label="Edit route" icon="create-outline" variant="outline" onPress={() => startEdit(route)} />
              <Btn label="Remove" icon="trash-outline" variant="danger" onPress={() => void remove(route)} busy={busy === `delete:${route.id}`} />
            </View>
          </Card>
        );
      })}
    </View>
  );
}

/* --------------------------------- bookings -------------------------------- */

export function FlightBookingsPanel({ session }: { session: WorkspaceSession }) {
  const [flights, setFlights] = useState<FlightRecord[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [manifest, setManifest] = useState<FlightManifest | null>(null);
  const [loading, setLoading] = useState(true);
  const [manifestLoading, setManifestLoading] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    try {
      const result = await listFlights();
      const rows = result.flights ?? [];
      setFlights(rows);
      setSelectedId((current) => {
        if (current && rows.some((row) => row.id === current)) return current;
        return rows.find((row) => !["archived", "draft", "pending_payment"].includes(row.status))?.id ?? rows[0]?.id ?? null;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load flight bookings.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!selectedId) {
      setManifest(null);
      return;
    }
    let active = true;
    setManifestLoading(true);
    setError("");
    getFlightManifest(selectedId)
      .then((result) => {
        if (active) setManifest(result);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Could not load the manifest.");
      })
      .finally(() => {
        if (active) setManifestLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedId]);

  async function refreshManifest(id: number) {
    try {
      setManifest(await getFlightManifest(id));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load the manifest.");
    }
  }

  async function checkIn(flightId: number, reference: string, passengerId: number) {
    setBusy(`checkin:${passengerId}`);
    setError("");
    setNotice("");
    try {
      await checkInFlightPassenger(reference, passengerId);
      setNotice("Passenger checked in. Boarding pass issued.");
      await refreshManifest(flightId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not check in this passenger.");
    } finally {
      setBusy("");
    }
  }

  const visibleFlights = flights.filter((flight) => !["archived", "draft", "pending_payment"].includes(flight.status));
  const selected = flights.find((flight) => flight.id === selectedId) ?? null;

  return (
    <View style={styles.page}>
      <PageHeader
        title="Bookings & manifests"
        description="Passengers, seats, payments and check-in for each flight. Check in a paid passenger to issue the boarding pass."
      />
      <Messages error={error} notice={notice} />

      <Card>
        <Text style={styles.heading}>Choose a flight</Text>
        {visibleFlights.length === 0 ? (
          <Text style={styles.meta}>No active flights yet. Create and publish a flight first.</Text>
        ) : (
          <View style={styles.chipRow}>
            {visibleFlights.map((flight) => (
              <Chip
                key={flight.id}
                label={`${flight.flightNumber} ${flight.originCode}→${flight.destinationCode} · ${fmtDateTime(flight.departureAt)}`}
                active={selectedId === flight.id}
                onPress={() => setSelectedId(flight.id)}
              />
            ))}
          </View>
        )}
        {selected ? (
          <Text style={styles.meta}>
            {selected.flightNumber} · {selected.originCode} → {selected.destinationCode} · departs {fmtDateTime(selected.departureAt)}
          </Text>
        ) : null}
      </Card>

      {manifest ? (
        <View style={styles.row}>
          <StatCard label="Booked" value={String(manifest.counts.booked)} icon="document-text-outline" />
          <StatCard label="Checked in" value={String(manifest.counts.checkedIn)} icon="checkmark-circle" />
          <StatCard label="Boarded" value={String(manifest.counts.boarded)} icon="qr-code-outline" />
          <StatCard label="Not boarded" value={String(manifest.counts.notBoarded)} icon="information-circle-outline" />
        </View>
      ) : null}

      {loading || manifestLoading ? <SkeletonList /> : null}
      {!loading && !manifestLoading && selected && manifest && manifest.passengers.length === 0 ? (
        <EmptyNote>{"No passengers have booked this flight yet."}</EmptyNote>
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
                    {passenger.bookingReference} · {FLIGHT_CABIN_LABEL[passenger.cabinClass as FlightCabinClass] ?? passenger.cabinClass} · ticket {passenger.ticketNumber}
                  </Text>
                  <Text style={styles.meta}>
                    {passenger.contactEmail ?? "no email"} · {passenger.contactPhone ?? "no phone"}
                    {passenger.checkedInAt ? ` · checked in ${fmtDateTime(passenger.checkedInAt)}` : ""}
                    {passenger.boardedAt ? ` · boarded ${fmtDateTime(passenger.boardedAt)}` : ""}
                  </Text>
                </View>
                <Pill
                  label={PASSENGER_LABEL[passenger.status] ?? passenger.status}
                  tone={
                    passenger.status === "boarded"
                      ? "success"
                      : passenger.status === "checked_in"
                        ? "info"
                        : passenger.status === "booked"
                          ? "neutral"
                          : "error"
                  }
                />
              </View>
              {passenger.status === "booked" && passenger.bookingStatus === "confirmed" && selected ? (
                <View style={styles.row}>
                  <Btn
                    label="Check in"
                    icon="checkmark-circle"
                    variant="gold"
                    onPress={() => void checkIn(selected.id, passenger.bookingReference, passenger.id)}
                    busy={busy === `checkin:${passenger.id}`}
                  />
                </View>
              ) : null}
            </Card>
          ))
        : null}
    </View>
  );
}

/* -------------------------------- departures ------------------------------- */

export function FlightDeparturesPanel({ session }: { session: WorkspaceSession }) {
  const [flights, setFlights] = useState<FlightRecord[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [reason, setReason] = useState("");
  const [delay, setDelay] = useState("30");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    try {
      const result = await listFlights();
      const rows = (result.flights ?? []).filter((flight) => !["archived", "draft", "pending_payment"].includes(flight.status));
      setFlights(rows);
      setSelectedId((current) => {
        if (current && rows.some((row) => row.id === current)) return current;
        return rows.find((row) => !["completed", "cancelled"].includes(row.operationStatus))?.id ?? rows[0]?.id ?? null;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load departures.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const selected = flights.find((flight) => flight.id === selectedId) ?? null;

  async function operate(
    flightId: number,
    action: "open-boarding" | "close-boarding" | "delay" | "cancel" | "depart" | "arrive" | "complete",
  ) {
    setBusy(`op:${action}`);
    setError("");
    setNotice("");
    try {
      const payload: Record<string, unknown> = {};
      if (action === "delay") {
        payload.delayMinutes = Number(delay || 0);
        payload.reason = reason.trim();
      }
      if (action === "cancel") payload.reason = reason.trim();
      await runFlightOperation(flightId, action, payload);
      setReason("");
      setNotice(`Flight updated: ${action.replace(/-/g, " ")}.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update the flight.");
    } finally {
      setBusy("");
    }
  }

  const scheduled = flights.filter((flight) => ["scheduled", "delayed"].includes(flight.operationStatus)).length;
  const boarding = flights.filter((flight) => flight.operationStatus === "boarding").length;
  const completed = flights.filter((flight) => ["arrived", "completed"].includes(flight.operationStatus)).length;
  const cancelled = flights.filter((flight) => flight.operationStatus === "cancelled").length;

  return (
    <View style={styles.page}>
      <PageHeader
        title="Departures & boarding"
        description="Run each flight in order: open boarding → close boarding → depart → arrive → complete. Delay and cancel need a reason."
      />
      <Messages error={error} notice={notice} />
      <View style={styles.row}>
        <StatCard label="Scheduled" value={String(scheduled)} icon="airplane-outline" />
        <StatCard label="Boarding" value={String(boarding)} icon="qr-code-outline" />
        <StatCard label="Completed" value={String(completed)} icon="checkmark-circle" />
        <StatCard label="Cancelled" value={String(cancelled)} icon="alert-circle-outline" />
      </View>

      <Card>
        <Text style={styles.heading}>Choose a departure</Text>
        {flights.length === 0 ? (
          <Text style={styles.meta}>No active flights yet. Publish a flight to operate it here.</Text>
        ) : (
          <View style={styles.chipRow}>
            {flights.map((flight) => (
              <Chip
                key={flight.id}
                label={`${flight.flightNumber} ${flight.originCode}→${flight.destinationCode} · ${OP_LABEL[flight.operationStatus] ?? flight.operationStatus}`}
                active={selectedId === flight.id}
                onPress={() => setSelectedId(flight.id)}
              />
            ))}
          </View>
        )}
      </Card>

      {selected ? (
        <Card>
          <View style={styles.between}>
            <View style={{ flex: 1, minWidth: 200 }}>
              <Text style={styles.heading}>
                {selected.flightNumber} {selected.originCode} → {selected.destinationCode}
              </Text>
              <Text style={styles.meta}>
                Departs {fmtDateTime(selected.departureAt)} · arrives {fmtDateTime(selected.arrivalAt)}
                {selected.aircraft ? ` · ${selected.aircraft.registration}` : ""}
              </Text>
              {selected.delayMinutes ? (
                <Text style={styles.meta}>
                  Delayed by {selected.delayMinutes} minutes{selected.disruptionReason ? ` · ${selected.disruptionReason}` : ""}
                </Text>
              ) : null}
            </View>
            <Pill label={OP_LABEL[selected.operationStatus] ?? selected.operationStatus} tone={opTone(selected.operationStatus)} />
          </View>
          <View style={styles.row}>
            <TextField label="Reason (delay / cancel)" value={reason} onChange={setReason} placeholder="Weather, technical, operational" />
            <TextField label="Delay minutes" value={delay} onChange={setDelay} numeric />
          </View>
          <View style={styles.row}>
            <Btn label="Open boarding" icon="qr-code-outline" variant="gold" onPress={() => void operate(selected.id, "open-boarding")} busy={busy === "op:open-boarding"} />
            <Btn label="Close boarding" icon="lock-closed" variant="outline" onPress={() => void operate(selected.id, "close-boarding")} busy={busy === "op:close-boarding"} />
            <Btn label="Depart" icon="airplane-outline" variant="gold" onPress={() => void operate(selected.id, "depart")} busy={busy === "op:depart"} />
            <Btn label="Arrive" icon="location-outline" variant="outline" onPress={() => void operate(selected.id, "arrive")} busy={busy === "op:arrive"} />
            <Btn label="Complete" icon="checkmark-circle" variant="outline" onPress={() => void operate(selected.id, "complete")} busy={busy === "op:complete"} />
            <Btn label="Delay" icon="refresh" variant="outline" onPress={() => void operate(selected.id, "delay")} busy={busy === "op:delay"} />
            <Btn label="Cancel flight" icon="close-outline" variant="danger" onPress={() => void operate(selected.id, "cancel")} busy={busy === "op:cancel"} />
          </View>
        </Card>
      ) : null}

      {loading ? <SkeletonList /> : null}
      {!loading && flights.length === 0 ? <EmptyNote>{"No departures to manage yet."}</EmptyNote> : null}

      {flights.map((flight) => (
        <Card key={flight.id}>
          <View style={styles.between}>
            <View style={{ flex: 1, minWidth: 180 }}>
              <Text style={styles.heading}>
                {flight.flightNumber} · {flight.originCode} → {flight.destinationCode}
              </Text>
              <Text style={styles.meta}>
                {fmtDateTime(flight.departureAt)} · {flight.aircraft?.registration ?? "No aircraft"} · {flight.bookedCount ?? 0} booked
              </Text>
            </View>
            <Pill label={OP_LABEL[flight.operationStatus] ?? flight.operationStatus} tone={opTone(flight.operationStatus)} />
          </View>
        </Card>
      ))}
    </View>
  );
}

/* --------------------------------- airports -------------------------------- */

interface AirportForm {
  code: string;
  icao: string;
  name: string;
  city: string;
  country: string;
  timezone: string;
  isActive: boolean;
  terminals: string[];
}

function emptyAirportForm(): AirportForm {
  return {
    code: "",
    icao: "",
    name: "",
    city: "",
    country: "",
    timezone: "Africa/Blantyre",
    isActive: true,
    terminals: [],
  };
}

export function FlightAirportsPanel({ session }: { session: WorkspaceSession }) {
  const [airports, setAirports] = useState<AirportRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [editingCode, setEditingCode] = useState<string | null>(null);
  const [form, setForm] = useState<AirportForm>(emptyAirportForm);
  const [terminalDraft, setTerminalDraft] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    try {
      const result = await listAirports(true);
      setAirports(result.airports ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load the airport directory.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  function startCreate() {
    setError("");
    setNotice("");
    setEditingCode(null);
    setForm(emptyAirportForm());
    setTerminalDraft("");
    setOpen(true);
  }

  function startEdit(airport: AirportRecord) {
    setError("");
    setNotice("");
    setEditingCode(airport.code);
    setForm({
      code: airport.code,
      icao: airport.icao ?? "",
      name: airport.name,
      city: airport.city,
      country: airport.country,
      timezone: airport.timezone,
      isActive: airport.isActive !== false,
      terminals: [...(airport.terminals ?? [])],
    });
    setTerminalDraft("");
    setOpen(true);
  }

  function closeForm() {
    setEditingCode(null);
    setForm(emptyAirportForm());
    setTerminalDraft("");
    setOpen(false);
  }

  function addTerminal() {
    const label = terminalDraft.trim();
    if (!label) {
      setError("Type a terminal name first.");
      return;
    }
    if (form.terminals.some((item) => item.toLowerCase() === label.toLowerCase())) {
      setError("That terminal is already on this airport.");
      return;
    }
    setError("");
    setForm((current) => ({ ...current, terminals: [...current.terminals, label] }));
    setTerminalDraft("");
  }

  function updateTerminal(index: number, value: string) {
    setForm((current) => ({
      ...current,
      terminals: current.terminals.map((item, i) => (i === index ? value : item)),
    }));
  }

  function removeTerminal(index: number) {
    setForm((current) => ({
      ...current,
      terminals: current.terminals.filter((_, i) => i !== index),
    }));
  }

  async function save() {
    setError("");
    setNotice("");
    const code = form.code.trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(code)) {
      setError("Enter the 3-letter IATA code, for example LLW.");
      return;
    }
    if (form.name.trim().length < 2 || form.city.trim().length < 2 || form.country.trim().length < 2) {
      setError("Add the airport name, city and country.");
      return;
    }
    if (form.terminals.some((item) => !item.trim())) {
      setError("Remove empty terminals or give each terminal a name.");
      return;
    }
    setBusy("save");
    try {
      const result = await saveAirport(editingCode, {
        code,
        icao: form.icao.trim().toUpperCase() || null,
        name: form.name.trim(),
        city: form.city.trim(),
        country: form.country.trim(),
        timezone: form.timezone.trim(),
        terminals: form.terminals.map((item) => item.trim()),
        isActive: form.isActive,
      });
      setNotice(
        editingCode === null
          ? `Airport ${result.airport.code} added with ${result.airport.terminals?.length ?? 0} terminal(s).`
          : `Airport ${result.airport.code} and its terminals updated.`,
      );
      closeForm();
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the airport.");
    } finally {
      setBusy("");
    }
  }

  async function remove(airport: AirportRecord) {
    setError("");
    setNotice("");
    setBusy(`delete:${airport.code}`);
    try {
      await deleteAirport(airport.code);
      setNotice(`Airport ${airport.code} removed.`);
      if (editingCode === airport.code) closeForm();
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not remove the airport. It may be used by a route.");
    } finally {
      setBusy("");
    }
  }

  const active = airports.filter((airport) => airport.isActive !== false);
  const countries = new Set(airports.map((airport) => airport.country).filter(Boolean)).size;
  const terminals = airports.reduce((total, airport) => total + (airport.terminals?.length ?? 0), 0);
  const profileId = Number(session.profile?.id);
  const canManage = (airport: AirportRecord) =>
    airport.businessProfileId != null && Number(airport.businessProfileId) === profileId;

  return (
    <View style={styles.page}>
      <PageHeader
        title="Airports & terminals"
        description="Add, edit and delete your airports and their terminals. Shared airports are ready to use but read-only for operators."
        action={<Btn label="Add airport" icon="add-outline" variant="gold" onPress={startCreate} />}
      />
      <Messages error={error} notice={notice} />
      <View style={styles.row}>
        <StatCard label="Airports" value={String(airports.length)} icon="location-outline" />
        <StatCard label="Active" value={String(active.length)} icon="checkmark-circle" />
        <StatCard label="Countries" value={String(countries)} icon="location-outline" />
        <StatCard label="Terminals" value={String(terminals)} icon="document-text-outline" />
      </View>

      {open ? (
        <Card>
          <View style={styles.between}>
            <Text style={styles.heading}>{editingCode === null ? "Add airport" : `Edit airport ${editingCode}`}</Text>
            <Btn label="Close" variant="outline" onPress={closeForm} disabled={busy === "save"} />
          </View>
          <Text style={styles.meta}>
            {editingCode === null
              ? "Use a unique 3-letter IATA code. Add terminals below; they can be changed later."
              : "Change the airport details and terminal names. The IATA code stays the same so routes keep working."}
          </Text>
          <View style={styles.row}>
            {editingCode === null ? (
              <TextField label="IATA code" value={form.code} onChange={(value) => setForm((f) => ({ ...f, code: value.toUpperCase() }))} placeholder="e.g. LLW" />
            ) : null}
            <TextField label="ICAO code (optional)" value={form.icao} onChange={(value) => setForm((f) => ({ ...f, icao: value.toUpperCase() }))} placeholder="e.g. FWKI" />
            <TextField label="Airport name" value={form.name} onChange={(value) => setForm((f) => ({ ...f, name: value }))} placeholder="e.g. Kamuzu International Airport" />
            <TextField label="City" value={form.city} onChange={(value) => setForm((f) => ({ ...f, city: value }))} placeholder="e.g. Lilongwe" />
            <TextField label="Country" value={form.country} onChange={(value) => setForm((f) => ({ ...f, country: value }))} placeholder="e.g. Malawi" />
            <TextField label="Timezone" value={form.timezone} onChange={(value) => setForm((f) => ({ ...f, timezone: value }))} placeholder="e.g. Africa/Blantyre" />
          </View>
          <View style={styles.chipRow}>
            <Chip label="Active" active={form.isActive} onPress={() => setForm((f) => ({ ...f, isActive: true }))} />
            <Chip label="Inactive" active={!form.isActive} onPress={() => setForm((f) => ({ ...f, isActive: false }))} />
          </View>

          <Text style={styles.label}>Terminals</Text>
          {form.terminals.length === 0 ? (
            <Text style={styles.meta}>No terminal added yet. Add one below.</Text>
          ) : null}
          {form.terminals.map((terminal, index) => (
            <View key={index} style={styles.row}>
              <TextField label={`Terminal ${index + 1}`} value={terminal} onChange={(value) => updateTerminal(index, value)} />
              <Btn label="Remove" icon="trash-outline" variant="danger" onPress={() => removeTerminal(index)} />
            </View>
          ))}
          <View style={styles.row}>
            <TextField label="New terminal" value={terminalDraft} onChange={setTerminalDraft} placeholder="e.g. Terminal 1" />
            <Btn label="Add terminal" icon="add-outline" variant="outline" onPress={addTerminal} />
          </View>

          <View style={styles.row}>
            <Btn label={editingCode === null ? "Save airport" : "Save changes"} icon="save-outline" variant="gold" onPress={() => void save()} busy={busy === "save"} />
            <Btn label="Cancel" variant="outline" onPress={closeForm} disabled={busy === "save"} />
          </View>
        </Card>
      ) : null}

      {loading ? <SkeletonList /> : null}
      {!loading && airports.length === 0 && !open ? (
        <EmptyNote>{"No airports yet. Add your first airport to start creating flight routes."}</EmptyNote>
      ) : null}

      {airports.map((airport) => {
        const owned = canManage(airport);
        return (
          <Card key={airport.code}>
            <View style={styles.between}>
              <View style={{ flex: 1, minWidth: 180 }}>
                <Text style={styles.heading}>
                  {airport.code}
                  {airport.icao ? ` / ${airport.icao}` : ""} · {airport.city}
                </Text>
                <Text style={styles.meta}>{airport.name} · {airport.country}</Text>
              </View>
              <View style={styles.chipRow}>
                <Pill label={airport.isActive === false ? "Inactive" : "Active"} tone={airport.isActive === false ? "neutral" : "success"} />
                <Pill label={owned ? "My airport" : "Shared"} tone={owned ? "info" : "neutral"} />
              </View>
            </View>
            <View style={styles.factRow}>
              <Fact label="Timezone" value={airport.timezone || "—"} />
              <Fact label="Terminals" value={airport.terminals?.length ? airport.terminals.join(", ") : "No terminals yet"} />
            </View>
            {owned ? (
              <View style={styles.row}>
                <Btn label="Edit airport & terminals" icon="create-outline" variant="outline" onPress={() => startEdit(airport)} />
                <Btn label="Remove" icon="trash-outline" variant="danger" onPress={() => void remove(airport)} busy={busy === `delete:${airport.code}`} />
              </View>
            ) : null}
          </Card>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { gap: 14 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 10, alignItems: "flex-end" },
  field: { flexGrow: 1, flexBasis: 160, minWidth: 140 },
  multiline: { minHeight: 76, textAlignVertical: "top" },
  between: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 10, flexWrap: "wrap" },
  heading: { color: ws.ink, fontSize: 15, fontWeight: "600" },
  label: { color: ws.inkMuted, fontSize: 12, marginTop: 4 },
  meta: { color: ws.inkMuted, fontSize: 12, lineHeight: 18 },
  error: {
    color: ws.error,
    backgroundColor: ws.errorSurface,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 12,
    lineHeight: 18,
  },
  notice: {
    color: ws.success,
    backgroundColor: ws.successSurface,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 12,
    lineHeight: 18,
  },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 4 },
  factRow: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 2 },
  fact: {
    flexGrow: 1,
    flexBasis: 130,
    minWidth: 120,
    backgroundColor: "#f7f9fc",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    gap: 2,
  },
  factLabel: { color: ws.inkMuted, fontSize: 10, textTransform: "uppercase", letterSpacing: 0.4 },
  factValue: { color: ws.ink, fontSize: 12, fontWeight: "600" },

  legendRow: { flexDirection: "row", flexWrap: "wrap", gap: 12, marginTop: 8 },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 6 },
  legendSwatch: { width: 16, height: 16, borderRadius: 5, borderWidth: 1 },

  cabin: {
    backgroundColor: "#f7f9fc",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: ws.glassBorder,
    padding: 12,
    gap: 7,
    marginTop: 4,
  },
  cockpit: {
    alignSelf: "center",
    borderRadius: 999,
    backgroundColor: ws.navy950,
    paddingHorizontal: 16,
    paddingVertical: 5,
    marginBottom: 4,
  },
  cockpitText: { color: "#ffffff", fontSize: 10, fontWeight: "600" },
  seatRow: { flexDirection: "row", alignItems: "center", gap: 5 },
  rowNumber: { width: 22, color: ws.inkMuted, fontSize: 10, textAlign: "center" },
  seatWithAisle: { flexDirection: "row", alignItems: "center" },
  aisle: { width: 16, height: 34 },
  seat: {
    width: 38,
    height: 34,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: ws.glassBorder,
    alignItems: "center",
    justifyContent: "center",
  },
  seatText: { fontSize: 10, fontWeight: "700" },
  seatCabin: { fontSize: 9, fontWeight: "600", marginTop: -1 },
});
