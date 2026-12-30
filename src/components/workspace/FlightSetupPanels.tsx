import { useCallback, useEffect, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import {
  deleteFlightAircraft,
  deleteFlightRoute,
  listAirports,
  listFlightAircraft,
  listFlightRoutes,
  saveFlightAircraft,
  saveFlightRoute,
  type AirportRecord,
  type FlightAircraftRecord,
  type FlightCabinClass,
  type FlightRouteRecord,
  type FlightSeatRecord,
} from "../../lib/api";
import { Text } from "./AppText";
import { SkeletonList } from "./Skeleton";
import { ws } from "./theme";
import { Btn, Card, Chip, EmptyNote, FieldBox, FieldInput, PageHeader, Pill } from "./ui";

/* Flight versions of the bus Fleet, Seat layouts and Routes pages. */

type SeatKey = FlightCabinClass | "blocked";

const SEAT_KEYS: SeatKey[] = ["economy", "premium_economy", "business", "first", "blocked"];

const SEAT_LOOK: Record<SeatKey, { label: string; bg: string; fg: string }> = {
  economy: { label: "Economy", bg: "#eef2f7", fg: ws.navy950 },
  premium_economy: { label: "Premium Economy", bg: "#dbeafe", fg: ws.navy950 },
  business: { label: "Business", bg: ws.gold400, fg: ws.navy950 },
  first: { label: "First", bg: ws.navy950, fg: "#ffffff" },
  blocked: { label: "Blocked", bg: ws.errorSurface, fg: ws.error },
};

const seatKey = (seat: FlightSeatRecord): SeatKey => (seat.blocked ? "blocked" : seat.cabinClass);

function withKey(seat: FlightSeatRecord, key: SeatKey): FlightSeatRecord {
  return key === "blocked" ? { ...seat, blocked: true } : { ...seat, blocked: false, cabinClass: key };
}

const nextKey = (seat: FlightSeatRecord) => SEAT_KEYS[(SEAT_KEYS.indexOf(seatKey(seat)) + 1) % SEAT_KEYS.length];

function buildAircraftSeats(rows: number, perRow: number): FlightSeatRecord[] {
  const letters = "ABCDEFGH".slice(0, perRow).split("");
  return Array.from({ length: rows }, (_, r) =>
    letters.map((column, i): FlightSeatRecord => ({
      seatNumber: `${r + 1}${column}`,
      row: r + 1,
      column,
      cabinClass: "economy",
      position: i === 0 || i === letters.length - 1 ? "window" : "aisle",
    })),
  ).flat();
}

function message(err: unknown, fallback: string) {
  return err instanceof Error ? err.message : fallback;
}

/** Loads one list and keeps the busy, error and notice state every page here needs. */
function usePage<T>(fetcher: () => Promise<T>, initial: T) {
  const [data, setData] = useState<T>(initial);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const reload = useCallback(async () => {
    try {
      setData(await fetcher());
    } catch (err) {
      setError(message(err, "Could not load this page."));
    } finally {
      setLoading(false);
    }
  }, [fetcher]);

  useEffect(() => {
    void reload();
  }, [reload]);

  async function run(action: () => Promise<unknown>, success: string, after?: () => void) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await action();
      setNotice(success);
      after?.();
      await reload();
    } catch (err) {
      setError(message(err, "That did not work. Try again."));
    } finally {
      setBusy(false);
    }
  }

  const messages = (
    <>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {notice ? <Text style={styles.notice}>{notice}</Text> : null}
    </>
  );

  return { data, loading, busy, run, setError, messages };
}

function Field({ label, value, onChange, placeholder, numeric }: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  numeric?: boolean;
}) {
  return (
    <FieldBox label={label} style={styles.field}>
      <FieldInput
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        keyboardType={numeric ? "numeric" : "default"}
        accessibilityLabel={label}
      />
    </FieldBox>
  );
}

/** Asks before removing something. */
function DeleteButton({ onConfirm }: { onConfirm: () => void }) {
  const [asking, setAsking] = useState(false);
  if (!asking) return <Btn label="Delete" icon="trash-outline" variant="danger" onPress={() => setAsking(true)} />;
  return (
    <>
      <Btn label="Yes, delete" icon="trash-outline" variant="danger" onPress={() => { setAsking(false); onConfirm(); }} />
      <Btn label="Cancel" icon="close-outline" variant="outline" onPress={() => setAsking(false)} />
    </>
  );
}

/* ── Aircraft (bus: Fleet) ── */

const fetchAircraft = async () => (await listFlightAircraft()).aircraft ?? [];

export function FlightFleetPanel() {
  const page = usePage<FlightAircraftRecord[]>(fetchAircraft, []);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<FlightAircraftRecord | null>(null);
  const [registration, setRegistration] = useState("");
  const [model, setModel] = useState("");
  const [name, setName] = useState("");
  const [rows, setRows] = useState("10");
  const [perRow, setPerRow] = useState("4");
  const [active, setActive] = useState(true);

  function show(item: FlightAircraftRecord | null) {
    setEditing(item);
    setRegistration(item?.registration ?? "");
    setModel(item?.model ?? "");
    setName(item?.displayName ?? "");
    setActive(item ? item.status === "active" : true);
    setOpen(true);
  }

  function save() {
    const rowCount = Number(rows);
    const seatCount = Number(perRow);
    if (!editing && !(Number.isInteger(rowCount) && rowCount >= 1 && rowCount <= 100 && Number.isInteger(seatCount) && seatCount >= 1 && seatCount <= 8)) {
      page.setError("Enter rows (1-100) and seats per row (1-8).");
      return;
    }
    void page.run(
      () =>
        saveFlightAircraft(editing?.id ?? null, {
          registration: registration.trim().toUpperCase(),
          model: model.trim() || null,
          displayName: name.trim() || null,
          status: active ? "active" : "inactive",
          // An edit keeps the existing seat map; change it on the Seat layouts page.
          ...(editing ? {} : { seats: buildAircraftSeats(rowCount, seatCount) }),
        }),
      editing ? "Aircraft updated." : "Aircraft saved. Set its cabins on the Seat layouts page.",
      () => setOpen(false),
    );
  }

  return (
    <View style={styles.page}>
      <PageHeader
        title="Aircraft"
        description="Your fleet. Each aircraft carries its own seat layout."
        action={<Btn label={open ? "Close form" : "New aircraft"} icon={open ? "close-outline" : "add-outline"} variant="gold" onPress={() => (open ? setOpen(false) : show(null))} />}
      />
      {page.messages}
      {open ? (
        <Card>
          <Text style={styles.heading}>{editing ? `Edit ${editing.registration}` : "New aircraft"}</Text>
          <View style={styles.row}>
            <Field label="Registration" value={registration} onChange={setRegistration} placeholder="7Q-MWL" />
            <Field label="Model" value={model} onChange={setModel} placeholder="Bombardier CRJ-100" />
            <Field label="Display name" value={name} onChange={setName} placeholder="Lilongwe Express" />
          </View>
          {editing ? (
            <View style={styles.row}>
              <Chip label={active ? "Active" : "Inactive"} active={active} onPress={() => setActive(!active)} />
            </View>
          ) : (
            <View style={styles.row}>
              <Field label="Rows" value={rows} onChange={setRows} numeric />
              <Field label="Seats per row" value={perRow} onChange={setPerRow} numeric />
            </View>
          )}
          <View style={styles.row}>
            <Btn label={editing ? "Save changes" : "Save aircraft"} icon="save-outline" variant="gold" onPress={save} busy={page.busy} />
          </View>
        </Card>
      ) : null}
      {page.loading ? <SkeletonList /> : null}
      {!page.loading && page.data.length === 0 ? <EmptyNote>No aircraft yet. Add one so flights have seats to sell.</EmptyNote> : null}
      {page.data.map((item) => (
        <Card key={item.id}>
          <View style={styles.between}>
            <Text style={styles.heading}>{item.registration}{item.displayName ? ` · ${item.displayName}` : ""}</Text>
            <Pill label={`${item.capacity} seats`} tone={item.status === "active" ? "info" : "neutral"} />
          </View>
          <Text style={styles.meta}>{item.model || "Model not set"} · {item.status === "active" ? "Active" : "Inactive"}</Text>
          <View style={styles.row}>
            <Btn label="Edit" icon="create-outline" variant="outline" onPress={() => show(item)} />
            <DeleteButton onConfirm={() => void page.run(() => deleteFlightAircraft(item.id), "Aircraft removed.")} />
          </View>
        </Card>
      ))}
    </View>
  );
}

/* ── Seat layouts ── */

export function FlightSeatLayoutsPanel() {
  const page = usePage<FlightAircraftRecord[]>(fetchAircraft, []);
  const [editing, setEditing] = useState<FlightAircraftRecord | null>(null);
  const [seats, setSeats] = useState<FlightSeatRecord[]>([]);

  const rows = [...new Set(seats.map((seat) => seat.row))].sort((a, b) => a - b);
  const columns = [...new Set(seats.map((seat) => seat.column))].sort();
  const aisleColumn = columns[Math.ceil(columns.length / 2) - 1];
  const counts = (list: FlightSeatRecord[]) =>
    SEAT_KEYS.map((key) => ({ key, n: list.filter((seat) => seatKey(seat) === key).length }))
      .filter((item) => item.n > 0)
      .map((item) => `${item.n} ${SEAT_LOOK[item.key].label}`)
      .join(" · ");

  /** Tapping a row number moves the whole row on together. */
  function cycleRow(row: number) {
    const first = seats.find((seat) => seat.row === row);
    if (!first) return;
    const key = nextKey(first);
    setSeats((current) => current.map((seat) => (seat.row === row ? withKey(seat, key) : seat)));
  }

  return (
    <View style={styles.page}>
      <PageHeader
        title="Seat layouts"
        description="Seat maps for your aircraft. Tap a seat to change its cabin or block it, or tap a row number to change the whole row."
        action={<Pill label="Seating" tone="gold" />}
      />
      {page.messages}
      {editing ? (
        <Card>
          <Text style={styles.heading}>{editing.registration}</Text>
          <View style={styles.row}>
            {SEAT_KEYS.map((key) => (
              <View key={key} style={styles.legend}>
                <View style={[styles.swatch, { backgroundColor: SEAT_LOOK[key].bg }]} />
                <Text style={styles.meta}>{SEAT_LOOK[key].label}</Text>
              </View>
            ))}
          </View>
          <View style={styles.cabin}>
            <Text style={styles.front}>Front</Text>
            {rows.map((row) => (
              <View key={row} style={styles.seatRow}>
                <Pressable onPress={() => cycleRow(row)} accessibilityLabel={`Change row ${row}`} style={styles.rowNumber}>
                  <Text style={styles.meta}>{row}</Text>
                </Pressable>
                {seats.filter((seat) => seat.row === row).sort((a, b) => a.column.localeCompare(b.column)).map((seat) => {
                  const look = SEAT_LOOK[seatKey(seat)];
                  return (
                    <Pressable
                      key={seat.seatNumber}
                      onPress={() => setSeats((current) => current.map((s) => (s.seatNumber === seat.seatNumber ? withKey(s, nextKey(s)) : s)))}
                      accessibilityLabel={`Seat ${seat.seatNumber}, ${look.label}`}
                      style={[styles.seat, { backgroundColor: look.bg }, seat.column === aisleColumn && { marginRight: 18 }]}
                    >
                      <Text style={[styles.seatText, { color: look.fg }]}>{seat.seatNumber}</Text>
                    </Pressable>
                  );
                })}
              </View>
            ))}
          </View>
          <Text style={styles.meta}>{counts(seats)}</Text>
          <View style={styles.row}>
            <Btn
              label="Save layout"
              icon="save-outline"
              variant="gold"
              busy={page.busy}
              onPress={() => void page.run(() => saveFlightAircraft(editing.id, { seats }), "Seat layout saved.", () => setEditing(null))}
            />
            <Btn label="Cancel" icon="close-outline" variant="outline" onPress={() => setEditing(null)} />
          </View>
        </Card>
      ) : null}
      {page.loading ? <SkeletonList /> : null}
      {!page.loading && page.data.length === 0 ? <EmptyNote>No seat layout yet. Add an aircraft first.</EmptyNote> : null}
      {page.data.map((item) => (
        <Card key={item.id}>
          <View style={styles.between}>
            <Text style={styles.heading}>{item.registration}</Text>
            <Pill label={`${item.capacity} seats`} tone="info" />
          </View>
          <Text style={styles.meta}>{counts(item.seats)}</Text>
          <View style={styles.row}>
            <Btn label="Edit layout" icon="create-outline" variant="outline" onPress={() => { setEditing(item); setSeats(item.seats); }} />
          </View>
        </Card>
      ))}
    </View>
  );
}

/* ── Routes ── */

const fetchRoutes = async () => {
  const [routes, airports] = await Promise.all([listFlightRoutes(), listAirports()]);
  return { routes: routes.routes ?? [], airports: airports.airports ?? [] };
};

export function FlightRoutesPanel() {
  const page = usePage<{ routes: FlightRouteRecord[]; airports: AirportRecord[] }>(fetchRoutes, { routes: [], airports: [] });
  const [open, setOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [code, setCode] = useState("");
  const [origin, setOrigin] = useState("");
  const [destination, setDestination] = useState("");
  const [minutes, setMinutes] = useState("120");
  const [description, setDescription] = useState("");
  const [active, setActive] = useState(true);

  function show(route: FlightRouteRecord | null) {
    setEditingId(route?.id ?? null);
    setCode(route?.routeCode ?? "");
    setOrigin(route?.originCode ?? "");
    setDestination(route?.destinationCode ?? "");
    setMinutes(String(route?.durationMinutes ?? 120));
    setDescription(route?.description ?? "");
    setActive(route?.isActive ?? true);
    setOpen(true);
  }

  function save() {
    void page.run(
      () =>
        saveFlightRoute(editingId, {
          routeCode: code.trim() || null,
          originCode: origin,
          destinationCode: destination,
          durationMinutes: Number(minutes),
          description: description.trim() || null,
          isActive: active,
        }),
      editingId ? "Route updated." : "Route saved.",
      () => setOpen(false),
    );
  }

  const airportChips = (selected: string, onPick: (value: string) => void) => (
    <View style={styles.row}>
      {page.data.airports.map((airport) => (
        <Chip key={airport.code} label={`${airport.code} ${airport.city}`} active={selected === airport.code} onPress={() => onPick(airport.code)} />
      ))}
    </View>
  );

  return (
    <View style={styles.page}>
      <PageHeader
        title="Routes"
        description="Departure and destination airports and flying time."
        action={<Btn label={open ? "Close form" : "New route"} icon={open ? "close-outline" : "add-outline"} variant="gold" onPress={() => (open ? setOpen(false) : show(null))} />}
      />
      {page.messages}
      {open ? (
        <Card>
          <Text style={styles.heading}>{editingId ? "Edit route" : "New route"}</Text>
          <View style={styles.row}>
            <Field label="Route code (optional)" value={code} onChange={setCode} placeholder="LLW-JNB" />
            <Field label="Duration (minutes)" value={minutes} onChange={setMinutes} numeric />
            <Field label="Description (optional)" value={description} onChange={setDescription} />
          </View>
          <Text style={styles.label}>Departure airport</Text>
          {airportChips(origin, setOrigin)}
          <Text style={styles.label}>Destination airport</Text>
          {airportChips(destination, setDestination)}
          <View style={styles.row}>
            <Chip label={active ? "Active" : "Inactive"} active={active} onPress={() => setActive(!active)} />
          </View>
          <View style={styles.row}>
            <Btn label={editingId ? "Save changes" : "Save route"} icon="save-outline" variant="gold" onPress={save} busy={page.busy} />
          </View>
        </Card>
      ) : null}
      {page.loading ? <SkeletonList /> : null}
      {!page.loading && page.data.routes.length === 0 ? <EmptyNote>No route yet. Add one so flights have a path.</EmptyNote> : null}
      {page.data.routes.map((route) => (
        <Card key={route.id}>
          <View style={styles.between}>
            <Text style={styles.heading}>{route.originCode} → {route.destinationCode}</Text>
            <Pill label={route.isActive ? "Active" : "Inactive"} tone={route.isActive ? "success" : "neutral"} />
          </View>
          <Text style={styles.meta}>{route.routeCode ? `${route.routeCode} · ` : ""}{route.durationMinutes} minutes{route.description ? ` · ${route.description}` : ""}</Text>
          <View style={styles.row}>
            <Btn label="Edit" icon="create-outline" variant="outline" onPress={() => show(route)} />
            <DeleteButton onConfirm={() => void page.run(() => deleteFlightRoute(route.id), "Route removed.")} />
          </View>
        </Card>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { gap: 14 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 10, alignItems: "center", marginTop: 8 },
  between: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" },
  field: { flexGrow: 1, flexBasis: 220 },
  heading: { color: ws.ink, fontSize: 15, fontWeight: "700" },
  meta: { color: ws.inkMuted, fontSize: 12, marginTop: 4 },
  label: { color: ws.inkMuted, fontSize: 12, fontWeight: "600", marginTop: 10 },
  error: { color: ws.error, backgroundColor: ws.errorSurface, borderRadius: 12, padding: 10, fontSize: 13 },
  notice: { color: ws.success, backgroundColor: ws.successSurface, borderRadius: 12, padding: 10, fontSize: 13 },
  legend: { flexDirection: "row", alignItems: "center", gap: 6 },
  swatch: { width: 12, height: 12, borderRadius: 4, borderWidth: 1, borderColor: ws.glassBorder },
  cabin: { alignSelf: "center", marginTop: 12, padding: 16, gap: 8, borderWidth: 2, borderColor: ws.glassBorder, borderRadius: 26, backgroundColor: "#f8fafc" },
  front: { color: ws.inkFaint, fontSize: 10, letterSpacing: 1, textAlign: "center", textTransform: "uppercase" },
  seatRow: { flexDirection: "row", justifyContent: "center", alignItems: "center", gap: 6 },
  rowNumber: { width: 26, alignItems: "center" },
  seat: { width: 38, height: 34, borderRadius: 9, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: ws.glassBorderSoft },
  seatText: { fontSize: 10, fontWeight: "700" },
});
