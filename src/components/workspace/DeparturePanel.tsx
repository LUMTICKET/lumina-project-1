import { useCallback, useMemo, useState } from "react";
import { useFocusEffect } from "expo-router";
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import { Text } from "./AppText";
import type { WorkspaceSession } from "../../hooks/useWorkspaceSession";
import {
  DEPARTURE_STATUS_LABEL,
  INCIDENT_KINDS,
  boardPassenger,
  buildDepartureRows,
  buildManifest,
  closeBoarding,
  missingPassengers,
  openBoarding,
  recordArrival,
  recordDeparture,
  recordIncident,
  type Booking,
  type DepartureRow,
  type IncidentKind,
} from "../../lib/operations";
import { formatShortDate } from "../../lib/format";
import { EmptyNote, PageHeader, Pill, StatCard } from "./ui";
import { ChoiceRow, Field, Notice } from "./transport-form";
import { useTransportData } from "./TransportPanels";
import { useOperationsData, tripLabel } from "./OperationsPanels";
import { ws } from "./theme";
import { SkeletonList } from "./Skeleton";

function timeOf(iso?: string | null) {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
}

function isToday(iso: string) {
  const date = new Date(iso);
  const now = new Date();
  return (
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate()
  );
}

/**
 * The departure and boarding board. One row per scheduled trip, with its bus,
 * driver, passenger counts, boarding actions and the actual departure times.
 */
export function DeparturesPanel({ session }: { session: WorkspaceSession }) {
  const router = useRouter();
  const data = useOperationsData(session);
  useFocusEffect(useCallback(() => { data.reload(); }, [data]));
  const transport = useTransportData(session);
  const [onlyToday, setOnlyToday] = useState(true);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [scan, setScan] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [incidentKind, setIncidentKind] = useState<IncidentKind>("delay");
  const [incidentMinutes, setIncidentMinutes] = useState("15");
  const [incidentNote, setIncidentNote] = useState("");

  const rows = useMemo(
    () =>
      buildDepartureRows({
        schedules: transport.schedules,
        bookings: data.bookings,
        buses: transport.buses,
        routes: transport.routes,
        drivers: transport.drivers,
        operations: data.operations,
      }),
    [transport.schedules, transport.buses, transport.routes, transport.drivers, data.bookings, data.operations],
  );

  const visible = useMemo(
    () => (onlyToday ? rows.filter((row) => isToday(row.schedule.departAt)) : rows),
    [rows, onlyToday],
  );

  const stats = useMemo(() => {
    const today = rows.filter((row) => isToday(row.schedule.departAt));
    return {
      departures: today.length,
      boarding: today.filter((row) => row.operation?.status === "boarding").length,
      departed: today.filter((row) => row.operation?.status === "departed" || row.operation?.status === "arrived").length,
      passengers: today.reduce((total, row) => total + row.passengers, 0),
      checkedIn: today.reduce((total, row) => total + row.checkedIn, 0),
    };
  }, [rows]);

  async function run(key: string, task: () => Promise<unknown>, message: string) {
    setError("");
    setNotice("");
    setBusy(key);
    try {
      await task();
      setNotice(message);
      data.reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "The action did not complete.");
    } finally {
      setBusy("");
    }
  }

  async function boardByCode(row: DepartureRow, codeOverride?: string) {
    const code = (codeOverride ?? scan).trim().toUpperCase();
    if (!code) {
      setError("Type or scan a ticket code first.");
      return;
    }
    const booking = data.bookings.find(
      (item: Booking) =>
        String(item.scheduleId) === String(row.schedule.id) &&
        (item.passengers ?? []).some((passenger) => passenger.ticketCode.toUpperCase() === code),
    );
    const passenger = booking?.passengers?.find((item) => item.ticketCode.toUpperCase() === code);
    if (!booking || !passenger) {
      setError(`No passenger with ticket ${code} on this trip.`);
      return;
    }
    if (passenger.boardedAt) {
      setError(`${passenger.name} is already on board.`);
      return;
    }
    await run(
      `scan-${row.schedule.id}`,
      () => boardPassenger(booking.id, passenger.id),
      `${passenger.name} (seat ${passenger.seatNumber}) is on board.`,
    );
    setScan("");
  }

  if (!session.profile?.id) {
    return (
      <View style={{ gap: 16 }}>
        <PageHeader title="Departures & boarding" description="Board passengers and record each trip." />
        <EmptyNote>{"Complete your business profile before you manage departures."}</EmptyNote>
      </View>
    );
  }

  return (
    <View style={{ gap: 16 }}>
      <PageHeader
        title="Departures & boarding"
        description="Passenger counts, boarding, actual times, delays and incidents for every trip."
        action={<Pill label="Operations" tone="gold" />}
      />

      <View style={styles.statsRow}>
        <StatCard label="Today's departures" value={String(stats.departures)} />
        <StatCard label="Boarding now" value={String(stats.boarding)} warning={stats.boarding > 0} />
        <StatCard label="Departed" value={String(stats.departed)} />
        <StatCard label="Checked in" value={`${stats.checkedIn} / ${stats.passengers}`} featured />
      </View>

      {error ? <Notice tone="error">{error}</Notice> : null}
      {notice ? <Notice tone="success">{notice}</Notice> : null}
      {data.errors.bookings ? <Notice tone="warning">{data.errors.bookings}</Notice> : null}
      {data.errors.operations ? <Notice tone="warning">{data.errors.operations}</Notice> : null}

      {Platform.OS !== "web" ? (
        <Pressable
          onPress={() => router.push({ pathname: "/scan", params: { kind: "bus" } })}
          style={styles.topScanBtn}
        >
          <Text style={styles.topScanBtnText}>📷 Scan ticket with camera</Text>
        </Pressable>
      ) : null}

      <View style={styles.filterRow}>
        <Pressable onPress={() => setOnlyToday(true)} style={[styles.chip, onlyToday && styles.chipActive]}>
          <Text style={[styles.chipText, onlyToday && styles.chipTextActive]}>Today</Text>
        </Pressable>
        <Pressable onPress={() => setOnlyToday(false)} style={[styles.chip, !onlyToday && styles.chipActive]}>
          <Text style={[styles.chipText, !onlyToday && styles.chipTextActive]}>All trips</Text>
        </Pressable>
      </View>

      {transport.loading || data.loading ? <SkeletonList /> : null}
      {!transport.loading && !data.loading && visible.length === 0 ? (
        <EmptyNote>{onlyToday ? "No departure today. Create a schedule for today." : "No scheduled trip yet."}</EmptyNote>
      ) : null}

      <View style={{ gap: 10 }}>
        {visible.map((row) => {
          const open = expanded === String(row.schedule.id);
          const operation = row.operation;
          const status = operation?.status ?? "scheduled";
          const manifest = buildManifest(row.schedule.id, data.bookings);
          const missing = missingPassengers(row.schedule.id, data.bookings);
          const capacity = row.bus?.capacity ?? 0;
          return (
            <View key={String(row.schedule.id)} style={styles.row}>
              <Pressable onPress={() => setExpanded(open ? null : String(row.schedule.id))} style={styles.rowHead}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.rowTitle}>
                    {tripLabel(row.schedule, transport.schedules, transport.routes)}
                  </Text>
                  <Text style={styles.rowMeta}>
                    {row.bus?.registrationNumber ?? "No bus"} · {row.driverName} · departs{" "}
                    {timeOf(row.schedule.departAt)} · {formatShortDate(row.schedule.departAt)}
                  </Text>
                </View>
                <Pill
                  label={DEPARTURE_STATUS_LABEL[status]}
                  tone={status === "arrived" ? "success" : status === "cancelled" ? "error" : status === "boarding" ? "gold" : "neutral"}
                />
              </Pressable>

              <View style={styles.countRow}>
                <Count label="Passengers" value={`${row.passengers} / ${capacity || "—"}`} strong />
                <Count label="Checked in" value={String(row.checkedIn)} />
                <Count label="Remaining" value={String(row.remaining)} warn={row.remaining > 0} />
                <Count label="Delay" value={operation?.delayMinutes ? `${operation.delayMinutes} min` : "—"} warn={Boolean(operation?.delayMinutes)} />
              </View>

              <View style={styles.timeRow}>
                <Text style={styles.timeText}>Actual departure: {timeOf(operation?.actualDepartureAt)}</Text>
                <Text style={styles.timeText}>Arrival: {timeOf(operation?.actualArrivalAt)}</Text>
              </View>

              {open ? (
                <View style={{ gap: 12 }}>
                  <View>
                    <Text style={styles.sectionTitle}>Board a passenger</Text>
                    {Platform.OS !== "web" ? (
                      <Pressable
                        onPress={() =>
                          router.push({
                            pathname: "/scan",
                            params: { kind: "bus", scheduleId: String(row.schedule.id) },
                          })
                        }
                        style={styles.cameraBtn}
                      >
                        <Text style={styles.cameraBtnText}>📷 Open camera scanner</Text>
                      </Pressable>
                    ) : null}

                    <View style={styles.scanRow}>
                      <TextInput
                        value={scan}
                        onChangeText={setScan}
                        placeholder="Scan or type the ticket code"
                        placeholderTextColor="#8a97a8"
                        autoCapitalize="characters"
                        style={styles.scanInput}
                      />
                      <Pressable
                        onPress={() => boardByCode(row)}
                        disabled={busy === `scan-${row.schedule.id}`}
                        style={styles.smallPrimary}
                      >
                        {busy === `scan-${row.schedule.id}` ? (
                          <ActivityIndicator color="#ffffff" />
                        ) : (
                          <Text style={styles.smallPrimaryText}>Board</Text>
                        )}
                      </Pressable>
                    </View>
                  </View>

                  <View>
                    <Text style={styles.sectionTitle}>Missing passengers ({missing.length})</Text>
                    {missing.length === 0 ? (
                      <Text style={styles.muted}>Everyone is on board.</Text>
                    ) : (
                      missing.map((passenger) => {
                        const booking = data.bookings.find((item) => item.reference === passenger.reference);
                        const record = booking?.passengers?.find(
                          (item) => item.ticketCode === passenger.ticketCode,
                        );
                        return (
                          <View key={passenger.ticketCode} style={styles.passengerRow}>
                            <Text style={styles.seatBadge}>{passenger.seatNumber}</Text>
                            <View style={{ flex: 1, minWidth: 0 }}>
                              <Text style={styles.passengerName}>{passenger.passengerName}</Text>
                              <Text style={styles.rowMeta}>{passenger.phone || "No phone"}</Text>
                            </View>
                            {booking && record ? (
                              <Pressable
                                onPress={() =>
                                  run(
                                    `board-${record.id}`,
                                    () => boardPassenger(booking.id, record.id),
                                    `${record.name} boarded.`,
                                  )
                                }
                                style={styles.smallBtn}
                              >
                                <Text style={styles.smallBtnText}>Mark boarded</Text>
                              </Pressable>
                            ) : null}
                          </View>
                        );
                      })
                    )}
                  </View>

                  <View style={styles.actionsWrap}>
                    {status !== "boarding" && status !== "departed" && status !== "arrived" && status !== "cancelled" ? (
                      <Action
                        label="Open boarding"
                        loading={busy === `open-${row.schedule.id}`}
                        onPress={() => run(`open-${row.schedule.id}`, () => openBoarding(row.schedule.id), "Boarding opened.")}
                      />
                    ) : null}
                    {status === "boarding" ? (
                      <Action
                        label="Close boarding"
                        loading={busy === `close-${row.schedule.id}`}
                        onPress={() => run(`close-${row.schedule.id}`, () => closeBoarding(row.schedule.id), "Boarding closed.")}
                      />
                    ) : null}
                    {status !== "departed" && status !== "arrived" && status !== "cancelled" ? (
                      <Action
                        label="Record departure"
                        loading={busy === `depart-${row.schedule.id}`}
                        onPress={() =>
                          run(
                            `depart-${row.schedule.id}`,
                            () => recordDeparture(row.schedule.id),
                            "Departure recorded. The trip is on the road.",
                          )
                        }
                      />
                    ) : null}
                    {status === "departed" ? (
                      <Action
                        label="Record arrival"
                        loading={busy === `arrive-${row.schedule.id}`}
                        onPress={() => run(`arrive-${row.schedule.id}`, () => recordArrival(row.schedule.id), "Arrival recorded.")}
                      />
                    ) : null}
                  </View>

                  {status !== "arrived" && status !== "cancelled" ? (
                    <View>
                      <Text style={styles.sectionTitle}>Record an incident</Text>
                      <ChoiceRow
                        options={INCIDENT_KINDS}
                        value={incidentKind}
                        onChange={setIncidentKind}
                      />
                      <View style={styles.scanRow}>
                        <TextInput
                          value={incidentMinutes}
                          onChangeText={setIncidentMinutes}
                          placeholder="Minutes"
                          placeholderTextColor="#8a97a8"
                          keyboardType="numeric"
                          style={[styles.scanInput, { flex: 0, width: 90 }]}
                        />
                        <TextInput
                          value={incidentNote}
                          onChangeText={setIncidentNote}
                          placeholder="What happened?"
                          placeholderTextColor="#8a97a8"
                          style={styles.scanInput}
                        />
                      </View>
                      <Pressable
                        onPress={() =>
                          run(
                            `incident-${row.schedule.id}`,
                            () =>
                              recordIncident(row.schedule.id, {
                                kind: incidentKind,
                                minutes: Number(incidentMinutes) || 0,
                                note: incidentNote.trim() || incidentKind,
                              }),
                            "Incident recorded on this trip.",
                          )
                        }
                        style={styles.smallPrimary}
                      >
                        <Text style={styles.smallPrimaryText}>Save incident</Text>
                      </Pressable>
                      {(operation?.incidents ?? []).length > 0 ? (
                        <View style={{ marginTop: 8, gap: 6 }}>
                          {(operation?.incidents ?? []).map((incident, index) => (
                            <View key={`${incident.kind}-${index}`} style={styles.incidentRow}>
                              <Pill label={incident.kind} tone="gold" />
                              <Text style={styles.incidentText}>
                                {incident.note}
                                {incident.minutes ? ` · ${incident.minutes} min` : ""}
                              </Text>
                            </View>
                          ))}
                        </View>
                      ) : null}
                    </View>
                  ) : null}

                  <Text style={styles.hint}>
                    {manifest.length} passengers on the manifest.{" "}
                    {row.bus ? `Seat layout: ${row.bus.registrationNumber}.` : "No bus assigned yet."}
                  </Text>
                </View>
              ) : null}
            </View>
          );
        })}
      </View>
    </View>
  );
}

/**
 * Ticket scanning page: board passengers by camera (mobile app) or by typing
 * the ticket code. Works for any trip or one chosen trip.
 */
export function BusScanPanel({ session }: { session: WorkspaceSession }) {
  const router = useRouter();
  const data = useOperationsData(session);
  useFocusEffect(useCallback(() => { data.reload(); }, [data]));
  const transport = useTransportData(session);
  const [scheduleId, setScheduleId] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [recent, setRecent] = useState<{ name: string; seat: string; trip: string; at: string }[]>([]);

  const rows = useMemo(
    () =>
      buildDepartureRows({
        schedules: transport.schedules,
        bookings: data.bookings,
        buses: transport.buses,
        routes: transport.routes,
        drivers: transport.drivers,
        operations: data.operations,
      }),
    [transport.schedules, transport.buses, transport.routes, transport.drivers, data.bookings, data.operations],
  );

  async function board(raw: string) {
    const trimmed = raw.trim().toUpperCase();
    setError("");
    setNotice("");
    if (!trimmed) {
      setError("Type the ticket code first.");
      return;
    }
    if (!scheduleId) {
      setError("Choose the trip first.");
      return;
    }
    const booking = data.bookings.find(
      (item: Booking) =>
        String(item.scheduleId) === String(scheduleId) &&
        (item.passengers ?? []).some((passenger) => passenger.ticketCode.toUpperCase() === trimmed),
    );
    const passenger = booking?.passengers?.find((item) => item.ticketCode.toUpperCase() === trimmed);
    if (!booking || !passenger) {
      setError(`No passenger with ticket ${trimmed} on this trip.`);
      return;
    }
    if (passenger.boardedAt) {
      setError(`${passenger.name} is already on board.`);
      return;
    }
    setBusy(true);
    try {
      await boardPassenger(booking.id, passenger.id);
      const row = rows.find((item) => String(item.schedule.id) === String(scheduleId));
      const trip = row ? tripLabel(row.schedule, transport.schedules, transport.routes) : "Trip";
      setNotice(`${passenger.name} (seat ${passenger.seatNumber}) is on board.`);
      setRecent((existing) =>
        [
          {
            name: passenger.name,
            seat: passenger.seatNumber,
            trip,
            at: new Date().toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" }),
          },
          ...existing,
        ].slice(0, 10),
      );
      setCode("");
      data.reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "The ticket could not be boarded.");
    } finally {
      setBusy(false);
    }
  }

  if (!session.profile?.id) {
    return (
      <View style={{ gap: 16 }}>
        <PageHeader title="Ticket scanning" description="Board passengers with tickets." />
        <EmptyNote>{"Complete your business profile before you scan tickets."}</EmptyNote>
      </View>
    );
  }

  return (
    <View style={{ gap: 16 }}>
      <PageHeader
        title="Ticket scanning"
        description="Scan a ticket with the camera or type the ticket code to board a passenger."
        action={<Pill label="Boarding" tone="gold" />}
      />

      {error ? <Notice tone="error">{error}</Notice> : null}
      {notice ? <Notice tone="success">{notice}</Notice> : null}

      {Platform.OS !== "web" ? (
        <Pressable
          onPress={() =>
            router.push({
              pathname: "/scan",
              params: { kind: "bus", ...(scheduleId ? { scheduleId } : {}) },
            })
          }
          style={styles.topScanBtn}
        >
          <Text style={styles.topScanBtnText}>📷 Scan ticket with camera</Text>
        </Pressable>
      ) : null}

      <View>
        <Text style={styles.sectionTitle}>Trip</Text>
        {transport.loading || data.loading ? <SkeletonList /> : null}
        {!transport.loading && !data.loading && rows.length === 0 ? (
          <Text style={styles.muted}>No scheduled trip yet.</Text>
        ) : null}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {rows.map((row) => {
            const value = String(row.schedule.id);
            const active = scheduleId === value;
            return (
              <Pressable
                key={value}
                onPress={() => setScheduleId(value)}
                style={[styles.chip, active && styles.chipActive]}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>
                  {tripLabel(row.schedule, transport.schedules, transport.routes)} ·{" "}
                  {formatShortDate(row.schedule.departAt)}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      <View style={styles.row}>
        <Text style={styles.sectionTitle}>Enter ticket code</Text>
        <View style={styles.scanRow}>
          <TextInput
            value={code}
            onChangeText={setCode}
            placeholder="Type the ticket code"
            placeholderTextColor="#8a97a8"
            autoCapitalize="characters"
            autoCorrect={false}
            style={styles.scanInput}
          />
          <Pressable
            onPress={() => void board(code)}
            disabled={busy}
            style={[styles.smallPrimary, busy && { opacity: 0.6 }]}
          >
            {busy ? <ActivityIndicator color="#ffffff" /> : <Text style={styles.smallPrimaryText}>Board</Text>}
          </Pressable>
        </View>
        <Text style={styles.hint}>
          Choose the trip above, then type the ticket code and press Board.
        </Text>
      </View>

      {recent.length > 0 ? (
        <View style={styles.row}>
          <Text style={styles.sectionTitle}>Boarded in this session</Text>
          {recent.map((item, index) => (
            <View key={`${item.name}-${index}`} style={styles.passengerRow}>
              <Text style={styles.seatBadge}>{item.seat}</Text>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.passengerName}>{item.name}</Text>
                <Text style={styles.rowMeta}>
                  {item.trip} · {item.at}
                </Text>
              </View>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

function Action({ label, onPress, loading }: { label: string; onPress: () => void; loading: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={loading} style={[styles.smallPrimary, loading && { opacity: 0.6 }]}>
      {loading ? <ActivityIndicator color="#ffffff" /> : <Text style={styles.smallPrimaryText}>{label}</Text>}
    </Pressable>
  );
}

function Count({ label, value, strong, warn }: { label: string; value: string; strong?: boolean; warn?: boolean }) {
  return (
    <View style={styles.count}>
      <Text style={styles.countLabel}>{label}</Text>
      <Text style={[styles.countValue, strong && styles.countStrong, warn && { color: ws.warning }]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  muted: { color: ws.inkMuted, fontSize: 12, marginTop: 6 },
  hint: { color: ws.inkMuted, fontSize: 11, lineHeight: 16 },
  statsRow: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  filterRow: { flexDirection: "row", gap: 8 },
  chip: {
    borderRadius: ws.radiusFull,
    borderWidth: 1,
    borderColor: ws.glassBorder,
    backgroundColor: "#ffffff",
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  chipActive: { backgroundColor: ws.gold500, borderColor: ws.gold500 },
  chipText: { color: ws.ink, fontSize: 12, fontWeight: "600" },
  chipTextActive: { color: ws.navy950 },
  row: {
    gap: 10,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: ws.glassBorderSoft,
    borderRadius: ws.radiusLg,
    padding: 16,
  },
  rowHead: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  rowTitle: { color: ws.ink, fontSize: 15, fontWeight: "700" },
  rowMeta: { color: ws.navy300, fontSize: 11, marginTop: 4 },
  countRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  count: {
    flexGrow: 1,
    flexBasis: 80,
    minWidth: 72,
    backgroundColor: "#f8fafc",
    borderRadius: ws.radiusMd,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  countLabel: { color: ws.navy300, fontSize: 10, fontWeight: "600" },
  countValue: { color: ws.ink, fontSize: 15, fontWeight: "700", marginTop: 3 },
  countStrong: { color: ws.gold300 },
  timeRow: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  timeText: { color: ws.inkMuted, fontSize: 11 },
  sectionTitle: { color: ws.ink, fontSize: 13, fontWeight: "700", marginBottom: 8 },
  topScanBtn: {
    minHeight: 48,
    borderRadius: 24,
    backgroundColor: "#002868",
    paddingHorizontal: 22,
    paddingVertical: 12,
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "stretch",
  },
  topScanBtnText: { color: "#ffffff", fontSize: 14, fontWeight: "700" },
  cameraBtn: {
    minHeight: 40,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: "#d5dbe6",
    backgroundColor: "#ffffff",
    paddingHorizontal: 16,
    paddingVertical: 8,
    alignSelf: "flex-start",
    alignItems: "center",
    justifyContent: "center",
  },
  cameraBtnText: { color: "#14213d", fontSize: 13, fontWeight: "600" },
  scanRow: { flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" },
  scanInput: {
    fontFamily: "Poppins_400Regular",
    flex: 1,
    minWidth: 140,
    height: 40,
    borderRadius: ws.radiusSm,
    borderWidth: 1,
    borderColor: ws.glassBorder,
    backgroundColor: "#ffffff",
    paddingHorizontal: 10,
    color: ws.ink,
    fontSize: 12,
  },
  smallBtn: {
    borderRadius: ws.radiusFull,
    borderWidth: 1,
    borderColor: ws.glassBorder,
    paddingHorizontal: 12,
    paddingVertical: 7,
    backgroundColor: "#ffffff",
  },
  smallBtnText: { color: ws.gold300, fontSize: 11, fontWeight: "700" },
  smallPrimary: {
    borderRadius: ws.radiusFull,
    backgroundColor: ws.navy950,
    paddingHorizontal: 14,
    paddingVertical: 9,
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "flex-start",
    marginTop: 8,
  },
  smallPrimaryText: { color: "#ffffff", fontSize: 11, fontWeight: "700" },
  actionsWrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  passengerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 6,
    backgroundColor: "#f8fafc",
    borderRadius: ws.radiusMd,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  seatBadge: {
    minWidth: 42,
    borderRadius: ws.radiusFull,
    backgroundColor: ws.navy950,
    color: "#ffffff",
    fontSize: 10,
    fontWeight: "700",
    textAlign: "center",
    paddingHorizontal: 8,
    paddingVertical: 5,
    overflow: "hidden",
  },
  passengerName: { color: ws.ink, fontSize: 12, fontWeight: "600" },
  incidentRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#f8fafc",
    borderRadius: ws.radiusSm,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  incidentText: { flex: 1, color: ws.navy200, fontSize: 11 },
});
