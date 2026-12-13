import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View, useWindowDimensions } from "react-native";
import type { WorkspaceSession } from "../../hooks/useWorkspaceSession";
import { useDashboardData } from "../../lib/useDashboardData";
import { formatPrice, formatShortDate } from "../../lib/format";
import { DonutCard } from "./Chart";
import {
  BOOKING_STATUS_LABEL,
  STAFF_STATUS_LABEL,
  bookingStats,
  buildManifest,
  cancelBooking,
  completeAssignment,
  confirmBookingPayment,
  createBooking,
  createStaff,
  createTerminal,
  deleteStaff,
  deleteTerminal,
  updateStaff,
  updateTerminal,
  expiredHolds,
  findSeatConflicts,
  licenceAlert,
  listAssignments,
  listBookings,
  listRefunds,
  listReconciliation,
  listStaff,
  listTerminals,
  listTripOperations,
  releaseExpiredHolds,
  validateStaff,
  type Booking,
  type BookingChannel,
  type BookingPaymentStatus,
  type BookingStatus,
  type RefundRow,
  type StaffAssignment,
  type StaffInput,
  type StaffMember,
  type StaffRole,
  type StaffStatus,
  type Terminal,
  type TerminalInput,
  type TripOperation,
} from "../../lib/operations";
import type { Schedule } from "../../lib/transport";
import { EmptyNote, PageHeader, Pill, StatCard } from "./ui";
import { ChoiceRow, Field, FormSection, Notice } from "./transport-form";
import { useTransportData } from "./TransportPanels";
import { ws } from "./theme";

/* ------------------------------ shared data ----------------------------- */

export interface OperationsData {
  bookings: Booking[];
  staff: StaffMember[];
  assignments: StaffAssignment[];
  terminals: Terminal[];
  operations: TripOperation[];
  refunds: RefundRow[];
  reconciliation: unknown[];
  loading: boolean;
  errors: Partial<Record<"bookings" | "staff" | "terminals" | "operations", string>>;
  reload: () => void;
}

export function useOperationsData(session: WorkspaceSession): OperationsData {
  const profileId = session.profile?.id ?? null;
  const [state, setState] = useState<Omit<OperationsData, "loading" | "reload">>({
    bookings: [],
    staff: [],
    assignments: [],
    terminals: [],
    operations: [],
    refunds: [],
    reconciliation: [],
    errors: {},
  });
  const [loading, setLoading] = useState(Boolean(profileId));
  const [nonce, setNonce] = useState(0);
  const reload = useCallback(() => setNonce((n) => n + 1), []);

  useEffect(() => {
    if (!profileId) {
      setLoading(false);
      setState({
        bookings: [],
        staff: [],
        assignments: [],
        terminals: [],
        operations: [],
        refunds: [],
        reconciliation: [],
        errors: {},
      });
      return;
    }
    let cancelled = false;
    setLoading(true);

    async function pick<T>(key: keyof OperationsData["errors"], load: () => Promise<T[]>) {
      try {
        return { key, value: await load(), error: undefined as string | undefined };
      } catch (error) {
        return {
          key,
          value: [] as T[],
          error: error instanceof Error ? error.message : "Request failed.",
        };
      }
    }

    (async () => {
      const [bookings, staff, assignments, terminals, operations, refunds, reconciliation] = await Promise.all([
        pick("bookings", () => listBookings(profileId)),
        pick("staff", () => listStaff(profileId)),
        pick("bookings", () => listAssignments(profileId)),
        pick("terminals", () => listTerminals(profileId)),
        pick("operations", () => listTripOperations(profileId)),
        pick("bookings", () => listRefunds(profileId)),
        pick("bookings", () => listReconciliation(profileId) as unknown as Promise<never[]>),
      ]);
      if (cancelled) return;
      setState({
        bookings: bookings.value,
        staff: staff.value,
        assignments: assignments.value,
        terminals: terminals.value,
        operations: operations.value,
        refunds: refunds.value,
        reconciliation: reconciliation.value,
        errors: Object.fromEntries(
          [bookings, staff, terminals, operations]
            .filter((result) => result.error)
            .map((result) => [result.key, result.error]),
        ),
      });
      setLoading(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [profileId, nonce]);

  return { ...state, loading, reload };
}

export function tripLabel(schedule: Schedule | undefined, schedules: Schedule[], routes: { id: number | string; origin: string; destination: string }[]) {
  const route = schedule ? routes.find((item) => String(item.id) === String(schedule.routeId)) : undefined;
  if (route) return `${route.origin} → ${route.destination}`;
  if (schedule) {
    const routeMatch = routes.find((item) => String(item.id) === String(schedule.routeId));
    if (routeMatch) return `${routeMatch.origin} → ${routeMatch.destination}`;
  }
  const found = schedule ?? schedules[0];
  return found ? `Trip ${found.id}` : "Trip";
}

function bookingTone(status: BookingStatus) {
  return status === "confirmed" || status === "completed"
    ? "success"
    : status === "cancelled" || status === "expired"
      ? "error"
      : "gold";
}

function paymentTone(status: BookingPaymentStatus) {
  return status === "paid" ? "success" : status === "failed" ? "error" : "gold";
}

/* -------------------------------- bookings -------------------------------- */

export function BookingsPanel({ session }: { session: WorkspaceSession }) {
  const data = useOperationsData(session);
  const transport = useTransportData(session);
  const profileId = session.profile?.id;
  const currency = data.bookings.find((booking) => booking.currency)?.currency ?? "MWK";
  const { width } = useWindowDimensions();

  const [tripFilter, setTripFilter] = useState("");
  const [openForm, setOpenForm] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [manifestTrip, setManifestTrip] = useState<string | null>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [tripId, setTripId] = useState("");
  const [contactName, setContactName] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [channel, setChannel] = useState<BookingChannel>("counter");
  const [paymentStatus, setPaymentStatus] = useState<BookingPaymentStatus>("paid");
  const [paymentMethod, setPaymentMethod] = useState("cash");
  const [notes, setNotes] = useState("");
  const [rows, setRows] = useState<{ name: string; seatNumber: string }[]>([]);
  const [holdMinutes, setHoldMinutes] = useState("30");

  const scheduleById = useMemo(() => {
    const map = new Map<string, Schedule>();
    transport.schedules.forEach((schedule) => map.set(String(schedule.id), schedule));
    return map;
  }, [transport.schedules]);

  const stats = useMemo(() => bookingStats(data.bookings), [data.bookings]);
  const expired = useMemo(() => expiredHolds(data.bookings), [data.bookings]);

  const trips = useMemo(() => {
    const ids = new Set<string>();
    data.bookings.forEach((booking) => ids.add(String(booking.scheduleId)));
    transport.schedules.forEach((schedule) => ids.add(String(schedule.id)));
    return [...ids]
      .map((id) => scheduleById.get(id))
      .filter((schedule): schedule is Schedule => Boolean(schedule))
      .sort((a, b) => new Date(b.departAt).getTime() - new Date(a.departAt).getTime());
  }, [data.bookings, transport.schedules, scheduleById]);

  const visibleBookings = useMemo(
    () =>
      data.bookings
        .filter((booking) => (tripFilter ? String(booking.scheduleId) === tripFilter : true))
        .sort((a, b) => new Date(b.createdAt ?? 0).getTime() - new Date(a.createdAt ?? 0).getTime()),
    [data.bookings, tripFilter],
  );

  const selectedSchedule = tripId ? scheduleById.get(tripId) : undefined;
  const selectedBus = selectedSchedule
    ? transport.buses.find((bus) => String(bus.id) === String(selectedSchedule.busId))
    : undefined;
  const seatTemplate = selectedBus?.seatTemplateId
    ? transport.templates.find((template) => String(template.id) === String(selectedBus.seatTemplateId))
    : undefined;
  const takenSeats = useMemo(() => {
    const taken = new Set<string>();
    data.bookings
      .filter((booking) => booking.status !== "cancelled" && booking.status !== "expired")
      .forEach((booking) => booking.passengers?.forEach((passenger) => taken.add(passenger.seatNumber.toUpperCase())));
    return taken;
  }, [data.bookings]);

  function chooseTrip(id: string) {
    setTripId(id);
    setRows([]);
  }

  function toggleSeat(seatNumber: string) {
    const value = seatNumber.toUpperCase();
    setRows((current) => {
      if (current.some((row) => row.seatNumber === value)) {
        return current.filter((row) => row.seatNumber !== value);
      }
      return [...current, { name: "", seatNumber: value }];
    });
  }

  function resetForm() {
    setTripId("");
    setContactName("");
    setContactPhone("");
    setRows([]);
    setNotes("");
    setHoldMinutes("30");
    setPaymentStatus("paid");
  }

  async function saveBooking() {
    if (!profileId) return;
    setError("");
    setNotice("");
    if (!tripId) {
      setError("Choose the trip this booking is for.");
      return;
    }
    if (!contactName.trim()) {
      setError("Add the customer's name.");
      return;
    }
    if (!rows.length || rows.some((row) => !row.name.trim())) {
      setError("Add at least one passenger, with a name for each seat.");
      return;
    }
    const conflicts = findSeatConflicts(rows.map((row) => row.seatNumber), data.bookings);
    if (conflicts.length) {
      setError(`These seats are already booked: ${conflicts.join(", ")}.`);
      return;
    }
    const amount = Number(selectedSchedule?.price ?? 0) * rows.length;
    const holdExpiresAt =
      paymentStatus === "unpaid" && Number(holdMinutes) > 0
        ? new Date(Date.now() + Number(holdMinutes) * 60_000).toISOString()
        : null;
    setBusy("save");
    try {
      await createBooking({
        businessProfileId: profileId,
        scheduleId: tripId,
        contactName: contactName.trim(),
        contactPhone: contactPhone.trim() || undefined,
        passengers: rows.map((row) => ({ name: row.name.trim(), seatNumber: row.seatNumber })),
        amount,
        currency: selectedSchedule?.currency ?? currency,
        paymentStatus,
        paymentMethod: paymentStatus === "paid" ? paymentMethod : undefined,
        channel,
        holdExpiresAt,
        notes: notes.trim() || undefined,
      });
      setNotice(`Booking saved for ${rows.length} passenger${rows.length === 1 ? "" : "s"}.`);
      resetForm();
      setOpenForm(false);
      data.reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save this booking.");
    } finally {
      setBusy("");
    }
  }

  async function run(action: string, task: () => Promise<unknown>, message: string) {
    setError("");
    setNotice("");
    setBusy(action);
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

  if (!profileId) {
    return (
      <View style={{ gap: 16 }}>
        <PageHeader title="Bookings" description="Every booking, passenger and seat for your trips." />
        <EmptyNote>{"Complete your business profile before you manage bookings."}</EmptyNote>
      </View>
    );
  }

  const manifestRows = manifestTrip ? buildManifest(manifestTrip, data.bookings) : [];

  return (
    <View style={{ gap: 16 }}>
      <PageHeader
        title="Bookings"
        description="Bookings per trip, passenger seats, payments and manifests."
        action={<Pill label="Operations" tone="gold" />}
      />

      <View style={styles.statsRow}>
        <StatCard label="Live bookings" value={String(stats.live)} hint={`${stats.passengers} passengers`} />
        <StatCard label="Unpaid" value={String(stats.unpaid)} warning={stats.unpaid > 0} hint={`${expired.length} hold${expired.length === 1 ? "" : "s"} expired`} />
        <StatCard label="Paid" value={String(stats.paid)} />
        <StatCard label="Revenue" value={formatPrice(stats.revenue, currency)} featured />
      </View>

      {width < 1024 ? (
        <DonutCard
          title="Bookings split"
          hint={`${stats.total} booking${stats.total === 1 ? "" : "s"} in total`}
          slices={[
            { label: "Paid", value: stats.paid },
            { label: "Unpaid", value: stats.unpaid },
            { label: "Cancelled", value: stats.cancelled },
            { label: "Expired", value: stats.expired },
          ]}
          centerValue={String(stats.total)}
          centerLabel="bookings"
        />
      ) : null}

      {expired.length > 0 ? (
        <View style={styles.actionBanner}>
          <View style={{ flex: 1, minWidth: 180 }}>
            <Text style={styles.bannerTitle}>
              {expired.length} unpaid reservation{expired.length === 1 ? "" : "s"} expired
            </Text>
            <Text style={styles.bannerText}>Release them to put the seats back on sale.</Text>
          </View>
          <Pressable
            onPress={() =>
              run(
                "release",
                () => releaseExpiredHolds(profileId),
                "Expired reservations released. The seats are on sale again.",
              )
            }
            style={styles.headerBtn}
          >
            {busy === "release" ? <ActivityIndicator color={ws.navy950} /> : <Text style={styles.headerBtnText}>Release seats</Text>}
          </Pressable>
        </View>
      ) : null}

      {error ? <Notice tone="error">{error}</Notice> : null}
      {notice ? <Notice tone="success">{notice}</Notice> : null}
      {data.errors.bookings ? <Notice tone="warning">{data.errors.bookings}</Notice> : null}

      <View style={styles.headRow}>
        <Text style={styles.sectionTitle}>Trips</Text>
        <Pressable onPress={() => setOpenForm((value) => !value)} style={styles.headerBtn}>
          <Text style={styles.headerBtnText}>{openForm ? "Close form" : "+ Manual booking"}</Text>
        </Pressable>
      </View>

      <View style={styles.chipWrap}>
        <Pressable onPress={() => setTripFilter("")} style={[styles.chip, !tripFilter && styles.chipActive]}>
          <Text style={[styles.chipText, !tripFilter && styles.chipTextActive]}>All trips</Text>
        </Pressable>
        {trips.map((schedule) => {
          const active = tripFilter === String(schedule.id);
          return (
            <Pressable
              key={String(schedule.id)}
              onPress={() => setTripFilter(String(schedule.id))}
              style={[styles.chip, active && styles.chipActive]}
            >
              <Text style={[styles.chipText, active && styles.chipTextActive]}>
                {tripLabel(schedule, transport.schedules, transport.routes)} · {formatShortDate(schedule.departAt)}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {openForm ? (
        <FormSection
          title="Manual booking"
          description="For walk-in and phone bookings. Seats already taken by another live booking are blocked."
        >
          <Text style={styles.label}>Trip</Text>
          <View style={styles.chipWrap}>
            {transport.schedules.map((schedule) => {
              const active = tripId === String(schedule.id);
              return (
                <Pressable
                  key={String(schedule.id)}
                  onPress={() => chooseTrip(String(schedule.id))}
                  style={[styles.chip, active && styles.chipActive]}
                >
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>
                    {tripLabel(schedule, transport.schedules, transport.routes)}
                  </Text>
                </Pressable>
              );
            })}
            {transport.schedules.length === 0 ? <Text style={styles.hint}>No scheduled trip yet. Create one first.</Text> : null}
          </View>

          <View style={styles.twoCol}>
            <View style={{ flex: 1, minWidth: 150 }}>
              <Field label="Customer name" value={contactName} onChangeText={setContactName} placeholder="Full name" />
            </View>
            <View style={{ flex: 1, minWidth: 150 }}>
              <Field label="Phone" value={contactPhone} onChangeText={setContactPhone} placeholder="+265…" keyboardType="phone-pad" />
            </View>
          </View>

          <Text style={styles.label}>Seats</Text>
          {seatTemplate ? (
            <View style={styles.seatGrid}>
              {seatTemplate.seats.map((seat) => {
                const taken = takenSeats.has(seat.number.toUpperCase());
                const chosen = rows.some((row) => row.seatNumber === seat.number.toUpperCase());
                const blocked = !seat.available;
                return (
                  <Pressable
                    key={seat.id}
                    disabled={taken || blocked}
                    onPress={() => toggleSeat(seat.number)}
                    style={[
                      styles.seatBtn,
                      taken && styles.seatTaken,
                      blocked && styles.seatTaken,
                      chosen && styles.seatChosen,
                    ]}
                  >
                    <Text style={[styles.seatBtnText, (taken || blocked) && { color: ws.inkFaint }]}>
                      {seat.number}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          ) : (
            <Text style={styles.hint}>
              {selectedBus ? "This bus has no seat layout. Type the seat numbers below." : "Choose a trip to see its seat map."}
            </Text>
          )}

          {rows.map((row, index) => (
            <View key={row.seatNumber} style={styles.passengerRow}>
              <Text style={styles.seatBadge}>{row.seatNumber}</Text>
              <TextInput
                value={row.name}
                onChangeText={(value) =>
                  setRows((current) => current.map((item, i) => (i === index ? { ...item, name: value } : item)))
                }
                placeholder="Passenger name"
                placeholderTextColor="#8a97a8"
                style={styles.inlineInput}
              />
              <Pressable onPress={() => setRows((current) => current.filter((_, i) => i !== index))}>
                <Text style={styles.removeText}>Remove</Text>
              </Pressable>
            </View>
          ))}
          {rows.length === 0 ? <Text style={styles.hint}>Tap a seat above, or add one by hand.</Text> : null}

          <View style={styles.inlineRow}>
            <Text style={styles.inlineLabel}>Seat number</Text>
            <SeatAdder
              onAdd={(seatNumber) => {
                if (!rows.some((row) => row.seatNumber === seatNumber.toUpperCase())) {
                  setRows((current) => [...current, { name: "", seatNumber: seatNumber.toUpperCase() }]);
                }
              }}
            />
          </View>

          <ChoiceRow
            label="Payment"
            options={["paid", "pending", "unpaid"] as const}
            value={paymentStatus}
            onChange={setPaymentStatus}
            renderLabel={(value) => (value === "paid" ? "Paid" : value === "pending" ? "Pending" : "Unpaid hold")}
          />

          <ChoiceRow
            label="Channel"
            options={["counter", "phone", "agent", "online"] as const}
            value={channel}
            onChange={setChannel}
          />

          {paymentStatus === "paid" ? (
            <View style={styles.twoCol}>
              <View style={{ flex: 1, minWidth: 140 }}>
                <Field label="Paid with" value={paymentMethod} onChangeText={setPaymentMethod} placeholder="cash / tnm / airtel" />
              </View>
            </View>
          ) : (
            <Field
              label="Hold for (minutes)"
              value={holdMinutes}
              onChangeText={setHoldMinutes}
              keyboardType="numeric"
              hint="The seats return to sale when the hold expires."
            />
          )}

          <Field label="Notes (optional)" value={notes} onChangeText={setNotes} placeholder="Anything the crew should know" />

          <Text style={styles.totalLine}>
            {rows.length} passenger{rows.length === 1 ? "" : "s"} ·{" "}
            {formatPrice(Number(selectedSchedule?.price ?? 0) * rows.length, selectedSchedule?.currency ?? currency)}
          </Text>

          <Pressable onPress={saveBooking} disabled={busy === "save"} style={[styles.primaryBtn, busy === "save" && { opacity: 0.6 }]}>
            {busy === "save" ? <ActivityIndicator color={ws.navy950} /> : <Text style={styles.primaryText}>Save booking</Text>}
          </Pressable>
        </FormSection>
      ) : null}

      {data.loading ? <Text style={styles.muted}>Loading bookings…</Text> : null}
      {!data.loading && visibleBookings.length === 0 ? <EmptyNote>{"No booking for this trip yet."}</EmptyNote> : null}

      <View style={{ gap: 10 }}>
        {visibleBookings.map((booking) => {
          const schedule = scheduleById.get(String(booking.scheduleId));
          const open = expanded === String(booking.id);
          const live = booking.status !== "cancelled" && booking.status !== "expired";
          return (
            <View key={String(booking.id)} style={styles.row}>
              <Pressable onPress={() => setExpanded(open ? null : String(booking.id))} style={styles.rowHead}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.rowTitle}>{booking.reference}</Text>
                  <Text style={styles.rowMeta}>
                    {booking.contactName} · {schedule ? `${tripLabel(schedule, transport.schedules, transport.routes)} · ${formatShortDate(schedule.departAt)}` : "Trip removed"}
                  </Text>
                </View>
                <View style={{ alignItems: "flex-end", gap: 5 }}>
                  <Text style={styles.rowAmount}>{formatPrice(Number(booking.amount || 0), booking.currency)}</Text>
                  <Pill label={BOOKING_STATUS_LABEL[booking.status]} tone={bookingTone(booking.status)} />
                </View>
              </Pressable>

              <View style={styles.factRow}>
                <Fact label="Seats" value={(booking.passengers ?? []).map((p) => p.seatNumber).join(", ") || "—"} />
                <Fact label="Payment" value={booking.paymentStatus} />
                <Fact label="Channel" value={booking.channel} />
                <Fact label="Booked" value={formatShortDate(booking.createdAt)} />
              </View>

              {open ? (
                <View style={{ gap: 8 }}>
                  {(booking.passengers ?? []).map((passenger) => (
                    <View key={String(passenger.id)} style={styles.passengerRow}>
                      <Text style={styles.seatBadge}>{passenger.seatNumber}</Text>
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={styles.passengerName}>{passenger.name}</Text>
                        <Text style={styles.rowMeta}>{passenger.ticketCode}</Text>
                      </View>
                      <Pill label={passenger.boardedAt ? "Boarded" : "Not boarded"} tone={passenger.boardedAt ? "success" : "neutral"} />
                    </View>
                  ))}

                  <View style={styles.inlineChoices}>
                    {booking.paymentStatus !== "paid" && live ? (
                      <Pressable
                        onPress={() =>
                          run(
                            `pay-${booking.id}`,
                            () => confirmBookingPayment(booking.id, { paymentMethod }),
                            "Payment marked as received.",
                          )
                        }
                        style={styles.smallPrimary}
                      >
                        <Text style={styles.smallPrimaryText}>Confirm payment</Text>
                      </Pressable>
                    ) : null}
                    {live ? (
                      <Pressable
                        onPress={() =>
                          run(
                            `cancel-${booking.id}`,
                            () => cancelBooking(booking.id, { reason: "Cancelled by the operator" }),
                            "Booking cancelled. The seats are free again.",
                          )
                        }
                        style={styles.smallDanger}
                      >
                        <Text style={styles.smallDangerText}>Cancel booking</Text>
                      </Pressable>
                    ) : null}
                    <Pressable
                      onPress={() => setManifestTrip(manifestTrip === String(booking.scheduleId) ? null : String(booking.scheduleId))}
                      style={styles.smallBtn}
                    >
                      <Text style={styles.smallBtnText}>Manifest</Text>
                    </Pressable>
                  </View>
                </View>
              ) : null}
            </View>
          );
        })}
      </View>

      {manifestTrip ? (
        <FormSection
          title="Passenger manifest"
          description={`${manifestRows.length} passenger${manifestRows.length === 1 ? "" : "s"}, ordered by seat.`}
          action={
            <Pressable onPress={() => setManifestTrip(null)} style={styles.smallBtn}>
              <Text style={styles.smallBtnText}>Close</Text>
            </Pressable>
          }
        >
          {manifestRows.length === 0 ? <EmptyNote>{"No passenger on this trip yet."}</EmptyNote> : null}
          {manifestRows.map((row) => (
            <View key={`${row.seatNumber}-${row.ticketCode}`} style={styles.manifestRow}>
              <Text style={styles.seatBadge}>{row.seatNumber}</Text>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.passengerName}>{row.passengerName}</Text>
                <Text style={styles.rowMeta}>{row.phone || "No phone"} · {row.reference}</Text>
              </View>
              <Pill label={row.boardedAt ? "Boarded" : "Waiting"} tone={row.boardedAt ? "success" : "gold"} />
            </View>
          ))}
        </FormSection>
      ) : null}
    </View>
  );
}

function SeatAdder({ onAdd }: { onAdd: (seatNumber: string) => void }) {
  const [value, setValue] = useState("");
  return (
    <View style={styles.seatAdder}>
      <TextInput
        value={value}
        onChangeText={setValue}
        placeholder="e.g. 12C"
        placeholderTextColor="#8a97a8"
        autoCapitalize="characters"
        style={styles.seatAdderInput}
      />
      <Pressable
        onPress={() => {
          if (!value.trim()) return;
          onAdd(value.trim());
          setValue("");
        }}
        style={styles.smallBtn}
      >
        <Text style={styles.smallBtnText}>Add</Text>
      </Pressable>
    </View>
  );
}

/* --------------------------------- staff --------------------------------- */

function emptyStaff(profileId: number | string, terminals: Terminal[]): StaffInput {
  return {
    businessProfileId: profileId,
    name: "",
    role: "driver",
    phone: "",
    licenceNumber: "",
    licenceExpiry: "",
    terminal: terminals[0]?.name ?? "",
    status: "available",
  };
}

export function StaffPanel({ session }: { session: WorkspaceSession }) {
  const data = useOperationsData(session);
  const transport = useTransportData(session);
  const profileId = session.profile?.id;
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<StaffInput>(() => emptyStaff(profileId ?? "", []));
  const [editingId, setEditingId] = useState<number | string | null>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  function startEdit(member: StaffMember) {
    setError("");
    setNotice("");
    setEditingId(member.id);
    setForm({
      businessProfileId: profileId ?? member.businessProfileId ?? "",
      name: member.name,
      role: member.role,
      phone: member.phone ?? "",
      licenceNumber: member.licenceNumber ?? "",
      licenceExpiry: member.licenceExpiry ?? "",
      terminal: member.terminal ?? "",
      status: member.status,
    });
    setOpen(true);
  }

  async function remove(member: StaffMember) {
    setError("");
    setNotice("");
    setBusy(`del-${member.id}`);
    try {
      await deleteStaff(member.id);
      setNotice(`${member.name} removed from the crew.`);
      data.reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not remove this crew member.");
    } finally {
      setBusy("");
    }
  }

  const scheduleById = useMemo(() => {
    const map = new Map<string, Schedule>();
    transport.schedules.forEach((schedule) => map.set(String(schedule.id), schedule));
    return map;
  }, [transport.schedules]);

  const alerts = data.staff.map((member) => licenceAlert(member)).filter((text): text is string => Boolean(text));

  function patch(next: Partial<StaffInput>) {
    setForm((current) => ({ ...current, ...next }));
  }

  async function save() {
    if (!profileId) return;
    setError("");
    setNotice("");
    const problems = validateStaff(form);
    if (problems.length) {
      setError(problems.join(" "));
      return;
    }
    setBusy("save");
    try {
      if (editingId !== null) {
        await updateStaff(editingId, form);
        setNotice(`${form.name.trim()} updated.`);
      } else {
        await createStaff({ ...form, businessProfileId: profileId });
        setNotice(`${form.name.trim()} added to your team.`);
      }
      setEditingId(null);
      setForm(emptyStaff(profileId, data.terminals));
      setOpen(false);
      data.reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save this staff member.");
    } finally {
      setBusy("");
    }
  }

  async function complete(assignment: StaffAssignment) {
    setError("");
    setBusy(`complete-${assignment.id}`);
    try {
      await completeAssignment(assignment.id);
      setNotice("Trip completion recorded. The crew member is available again.");
      data.reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not record the trip completion.");
    } finally {
      setBusy("");
    }
  }

  if (!profileId) {
    return (
      <View style={{ gap: 16 }}>
        <PageHeader title="Drivers & conductors" description="Crew profiles, licences and trip assignments." />
        <EmptyNote>{"Complete your business profile before you add a crew."}</EmptyNote>
      </View>
    );
  }

  return (
    <View style={{ gap: 16 }}>
      <PageHeader
        title="Drivers & conductors"
        description="Licences, availability and the trips each crew member has worked."
        action={<Pill label="Operations" tone="gold" />}
      />

      {alerts.map((text) => (
        <Notice key={text} tone="warning">{text}</Notice>
      ))}
      {error ? <Notice tone="error">{error}</Notice> : null}
      {notice ? <Notice tone="success">{notice}</Notice> : null}
      {data.errors.staff ? <Notice tone="warning">{data.errors.staff}</Notice> : null}

      <View style={styles.headRow}>
        <Text style={styles.sectionTitle}>Crew list</Text>
        <Pressable
          onPress={() => {
            if (open) {
              setOpen(false);
              setEditingId(null);
              setForm(emptyStaff(profileId, data.terminals));
            } else {
              setOpen(true);
            }
          }}
          style={styles.headerBtn}
        >
          <Text style={styles.headerBtnText}>{open ? "Close form" : "+ Add crew"}</Text>
        </Pressable>
      </View>

      {open ? (
        <FormSection
          title={editingId !== null ? "Edit crew member" : "New crew member"}
          description="Drivers need a licence number. Conductors do not."
        >
          <Field label="Full name" value={form.name} onChangeText={(value) => patch({ name: value })} placeholder="Full name" />
          <ChoiceRow
            label="Role"
            options={["driver", "conductor"] as const}
            value={form.role}
            onChange={(value: StaffRole) => patch({ role: value })}
          />
          <View style={styles.twoCol}>
            <View style={{ flex: 1, minWidth: 150 }}>
              <Field label="Phone" value={form.phone} onChangeText={(value) => patch({ phone: value })} placeholder="+265…" keyboardType="phone-pad" />
            </View>
            <View style={{ flex: 1, minWidth: 150 }}>
              <Field label="Terminal" value={form.terminal ?? ""} onChangeText={(value) => patch({ terminal: value })} placeholder="Lilongwe" />
            </View>
          </View>
          {form.role === "driver" ? (
            <View style={styles.twoCol}>
              <View style={{ flex: 1, minWidth: 150 }}>
                <Field
                  label="Licence number"
                  value={form.licenceNumber ?? ""}
                  onChangeText={(value) => patch({ licenceNumber: value })}
                  placeholder="DL-123456"
                />
              </View>
              <View style={{ flex: 1, minWidth: 150 }}>
                <Field
                  label="Licence expiry"
                  value={form.licenceExpiry ?? ""}
                  onChangeText={(value) => patch({ licenceExpiry: value })}
                  placeholder="2030-06-30"
                />
              </View>
            </View>
          ) : null}
          <ChoiceRow
            label="Availability"
            options={["available", "on-trip", "off-duty", "suspended"] as const}
            value={form.status}
            onChange={(value: StaffStatus) => patch({ status: value })}
            renderLabel={(value) => STAFF_STATUS_LABEL[value]}
          />
          {error ? <Notice tone="error">{error}</Notice> : null}
          <Pressable onPress={save} disabled={busy === "save"} style={[styles.primaryBtn, busy === "save" && { opacity: 0.6 }]}>
            {busy === "save" ? (
              <ActivityIndicator color={ws.navy950} />
            ) : (
              <Text style={styles.primaryText}>{editingId !== null ? "Save changes" : "Add crew member"}</Text>
            )}
          </Pressable>
        </FormSection>
      ) : null}

      {data.loading ? <Text style={styles.muted}>Loading crew…</Text> : null}
      {!data.loading && data.staff.length === 0 ? <EmptyNote>{"No driver or conductor yet."}</EmptyNote> : null}

      <View style={{ gap: 10 }}>
        {data.staff.map((member) => {
          const trips = data.assignments.filter((assignment) => String(assignment.staffId) === String(member.id));
          return (
            <View key={String(member.id)} style={styles.row}>
              <View style={styles.rowHead}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.rowTitle}>{member.name}</Text>
                  <Text style={styles.rowMeta}>
                    {member.role} · {member.phone} · {member.terminal || "No terminal"}
                  </Text>
                </View>
                <Pill
                  label={STAFF_STATUS_LABEL[member.status] ?? member.status}
                  tone={member.status === "available" ? "success" : member.status === "suspended" ? "error" : "gold"}
                />
              </View>
              <View style={styles.factRow}>
                <Fact label="Licence" value={member.licenceNumber || "—"} />
                <Fact label="Licence expiry" value={member.licenceExpiry || "—"} />
                <Fact label="Trips" value={String(trips.length)} />
              </View>
              <View style={styles.rowActions}>
                <Pressable onPress={() => startEdit(member)} style={styles.smallBtn}>
                  <Text style={styles.smallBtnText}>Edit</Text>
                </Pressable>
                <Pressable onPress={() => remove(member)} disabled={busy === `del-${member.id}`} style={styles.smallBtn}>
                  <Text style={styles.removeText}>Remove</Text>
                </Pressable>
              </View>
            </View>
          );
        })}
      </View>

      <FormSection
        title="Trip assignments"
        description="Crew members assigned to trips. Completing a trip frees the person for the next one."
      >
        {data.assignments.length === 0 ? <EmptyNote>{"No crew assignment yet. Assign drivers in Schedules."}</EmptyNote> : null}
        <View style={{ gap: 8 }}>
          {data.assignments.map((assignment) => {
            const member = data.staff.find((item) => String(item.id) === String(assignment.staffId));
            const schedule = scheduleById.get(String(assignment.scheduleId));
            return (
              <View key={String(assignment.id)} style={styles.assignmentRow}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.passengerName}>{member?.name ?? `Staff ${assignment.staffId}`}</Text>
                  <Text style={styles.rowMeta}>
                    {assignment.role} · {schedule ? `${tripLabel(schedule, transport.schedules, transport.routes)} · ${formatShortDate(schedule.departAt)}` : `Trip ${assignment.scheduleId}`}
                  </Text>
                </View>
                {assignment.status === "completed" ? (
                  <Pill label="Completed" tone="success" />
                ) : (
                  <Pressable
                    onPress={() => complete(assignment)}
                    disabled={busy === `complete-${assignment.id}`}
                    style={styles.smallBtn}
                  >
                    {busy === `complete-${assignment.id}` ? (
                      <ActivityIndicator color={ws.gold300} />
                    ) : (
                      <Text style={styles.smallBtnText}>Complete trip</Text>
                    )}
                  </Pressable>
                )}
              </View>
            );
          })}
        </View>
      </FormSection>
    </View>
  );
}

/* ------------------------------- terminals ------------------------------- */

function emptyTerminal(profileId: number | string): TerminalInput {
  return {
    businessProfileId: profileId,
    name: "",
    city: "",
    address: "",
    phone: "",
    status: "active",
  };
}

export function TerminalsPanel({ session }: { session: WorkspaceSession }) {
  const data = useOperationsData(session);
  const transport = useTransportData(session);
  const profileId = session.profile?.id;
  const [form, setForm] = useState<TerminalInput>(() => emptyTerminal(profileId ?? ""));
  const [editingId, setEditingId] = useState<number | string | null>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  function startEdit(terminal: Terminal) {
    setError("");
    setNotice("");
    setEditingId(terminal.id);
    setForm({
      businessProfileId: profileId ?? terminal.businessProfileId ?? "",
      name: terminal.name,
      city: terminal.city,
      address: terminal.address ?? "",
      phone: terminal.phone ?? "",
      status: terminal.status ?? "active",
    });
  }

  async function remove(terminal: Terminal) {
    setError("");
    setNotice("");
    setBusy(`del-${terminal.id}`);
    try {
      await deleteTerminal(terminal.id);
      setNotice(`${terminal.name} removed.`);
      data.reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not remove this terminal.");
    } finally {
      setBusy("");
    }
  }

  function patch(next: Partial<TerminalInput>) {
    setForm((current) => ({ ...current, ...next }));
  }

  async function save() {
    if (!profileId) return;
    setError("");
    setNotice("");
    if (!form.name.trim() || !form.city.trim()) {
      setError("Add the terminal name and city.");
      return;
    }
    setBusy("save");
    try {
      const payload = { ...form, businessProfileId: profileId, name: form.name.trim(), city: form.city.trim() };
      if (editingId !== null) {
        await updateTerminal(editingId, payload);
        setNotice(`${form.name.trim()} updated.`);
      } else {
        await createTerminal(payload);
        setNotice(`${form.name.trim()} added.`);
      }
      setEditingId(null);
      setForm(emptyTerminal(profileId));
      data.reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save this terminal.");
    } finally {
      setBusy("");
    }
  }

  if (!profileId) {
    return (
      <View style={{ gap: 16 }}>
        <PageHeader title="Terminals & branches" description="Every terminal your company runs." />
        <EmptyNote>{"Complete your business profile before you add a terminal."}</EmptyNote>
      </View>
    );
  }

  const names = new Set<string>([
    ...data.terminals.map((terminal) => terminal.name),
    ...transport.buses.map((bus) => bus.terminal).filter(Boolean),
  ]);

  return (
    <View style={{ gap: 16 }}>
      <PageHeader
        title="Terminals & branches"
        description="Terminals, the buses and staff placed there, and their departures."
        action={<Pill label="Operations" tone="gold" />}
      />

      {error ? <Notice tone="error">{error}</Notice> : null}
      {notice ? <Notice tone="success">{notice}</Notice> : null}
      {data.errors.terminals ? <Notice tone="warning">{data.errors.terminals}</Notice> : null}

      <FormSection
        title={editingId !== null ? "Edit terminal" : "New terminal"}
        description="Add a branch, then place buses and staff there."
      >
        <View style={styles.twoCol}>
          <View style={{ flex: 1, minWidth: 150 }}>
            <Field label="Terminal name" value={form.name} onChangeText={(value) => patch({ name: value })} placeholder="Lilongwe main" />
          </View>
          <View style={{ flex: 1, minWidth: 150 }}>
            <Field label="City" value={form.city} onChangeText={(value) => patch({ city: value })} placeholder="Lilongwe" />
          </View>
        </View>
        <View style={styles.twoCol}>
          <View style={{ flex: 1, minWidth: 150 }}>
            <Field label="Address" value={form.address ?? ""} onChangeText={(value) => patch({ address: value })} placeholder="Street" />
          </View>
          <View style={{ flex: 1, minWidth: 150 }}>
            <Field label="Phone" value={form.phone ?? ""} onChangeText={(value) => patch({ phone: value })} placeholder="+265…" keyboardType="phone-pad" />
          </View>
        </View>
        <ChoiceRow
          label="Status"
          options={["active", "inactive"] as const}
          value={form.status}
          onChange={(value) => patch({ status: value })}
        />
        <Pressable onPress={save} disabled={busy === "save"} style={[styles.primaryBtn, busy === "save" && { opacity: 0.6 }]}>
          {busy === "save" ? (
            <ActivityIndicator color={ws.navy950} />
          ) : (
            <Text style={styles.primaryText}>{editingId !== null ? "Save changes" : "Add terminal"}</Text>
          )}
        </Pressable>
      </FormSection>

      <View style={{ gap: 10 }}>
        {data.terminals.map((terminal) => {
          const buses = transport.buses.filter((bus) => bus.terminal === terminal.name);
          const staff = data.staff.filter((member) => member.terminal === terminal.name);
          const departures = transport.schedules.filter((schedule) => {
            const route = transport.routes.find((item) => String(item.id) === String(schedule.routeId));
            return route?.origin === terminal.name || route?.origin === terminal.city;
          });
          return (
            <View key={String(terminal.id)} style={styles.row}>
              <View style={styles.rowHead}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.rowTitle}>{terminal.name}</Text>
                  <Text style={styles.rowMeta}>{[terminal.city, terminal.address].filter(Boolean).join(" · ")}</Text>
                </View>
                <Pill label={terminal.status} tone={terminal.status === "active" ? "success" : "neutral"} />
              </View>
              <View style={styles.factRow}>
                <Fact label="Buses" value={String(buses.length)} />
                <Fact label="Staff" value={String(staff.length)} />
                <Fact label="Departures" value={String(departures.length)} />
                <Fact label="Phone" value={terminal.phone || "—"} />
              </View>
              <View style={styles.rowActions}>
                <Pressable onPress={() => startEdit(terminal)} style={styles.smallBtn}>
                  <Text style={styles.smallBtnText}>Edit</Text>
                </Pressable>
                <Pressable onPress={() => remove(terminal)} disabled={busy === `del-${terminal.id}`} style={styles.smallBtn}>
                  <Text style={styles.removeText}>Remove</Text>
                </Pressable>
              </View>
            </View>
          );
        })}
      </View>

      {names.size === 0 ? <EmptyNote>{"No terminal yet. Add your first branch."}</EmptyNote> : null}
    </View>
  );
}

/* -------------------------------- pieces --------------------------------- */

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

const styles = StyleSheet.create({
  muted: { color: ws.inkMuted, fontSize: 12 },
  hint: { color: ws.inkMuted, fontSize: 11, marginTop: 8, lineHeight: 16 },
  label: { color: ws.navy300, fontSize: 11, fontWeight: "600", marginTop: 14, marginBottom: 6 },
  sectionTitle: { color: ws.ink, fontSize: 15, fontWeight: "700" },
  statsRow: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  headRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  headerBtn: {
    borderRadius: ws.radiusFull,
    backgroundColor: ws.gold500,
    paddingHorizontal: 18,
    paddingVertical: 11,
    alignItems: "center",
    justifyContent: "center",
  },
  headerBtnText: { color: ws.navy950, fontSize: 13, fontWeight: "700" },
  actionBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    flexWrap: "wrap",
    backgroundColor: ws.warningSurface,
    borderWidth: 1,
    borderColor: "rgba(204,159,47,0.45)",
    borderRadius: ws.radiusLg,
    padding: 14,
  },
  bannerTitle: { color: ws.ink, fontSize: 13, fontWeight: "700" },
  bannerText: { color: ws.inkMuted, fontSize: 11, marginTop: 3 },
  chipWrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    borderRadius: ws.radiusFull,
    borderWidth: 1,
    borderColor: ws.glassBorder,
    backgroundColor: "#ffffff",
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  chipActive: { backgroundColor: ws.gold500, borderColor: ws.gold500 },
  chipText: { color: ws.ink, fontSize: 12, fontWeight: "600" },
  chipTextActive: { color: ws.navy950 },
  twoCol: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  primaryBtn: {
    backgroundColor: ws.gold500,
    borderRadius: ws.radiusFull,
    paddingVertical: 13,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 18,
  },
  primaryText: { color: ws.navy950, fontSize: 13, fontWeight: "700" },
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
  rowAmount: { color: ws.ink, fontSize: 14, fontWeight: "700" },
  factRow: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  fact: { flexGrow: 1, flexBasis: 80, minWidth: 70 },
  factLabel: { color: ws.navy300, fontSize: 10, fontWeight: "600" },
  factValue: { color: ws.ink, fontSize: 12, fontWeight: "600", marginTop: 2 },
  seatGrid: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 4 },
  seatBtn: {
    width: 44,
    height: 34,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: ws.glassBorder,
    backgroundColor: "#ffffff",
    alignItems: "center",
    justifyContent: "center",
  },
  seatTaken: { backgroundColor: "#f1f1f1", borderStyle: "dashed" },
  seatChosen: { backgroundColor: ws.gold500, borderColor: ws.gold500 },
  seatBtnText: { color: ws.ink, fontSize: 10, fontWeight: "700" },
  passengerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 8,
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
  inlineInput: {
    flex: 1,
    minWidth: 0,
    height: 36,
    borderRadius: ws.radiusSm,
    borderWidth: 1,
    borderColor: ws.glassBorder,
    backgroundColor: "#ffffff",
    paddingHorizontal: 10,
    color: ws.ink,
    fontSize: 12,
  },
  removeText: { color: ws.error, fontSize: 11, fontWeight: "700" },
  rowActions: { flexDirection: "row", alignItems: "center", gap: 8 },
  inlineRow: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 10 },
  inlineLabel: { color: ws.navy300, fontSize: 11, fontWeight: "600" },
  seatAdder: { flexDirection: "row", alignItems: "center", gap: 6, flex: 1 },
  seatAdderInput: {
    flex: 1,
    minWidth: 0,
    height: 36,
    borderRadius: ws.radiusSm,
    borderWidth: 1,
    borderColor: ws.glassBorder,
    backgroundColor: "#ffffff",
    paddingHorizontal: 10,
    color: ws.ink,
    fontSize: 12,
  },
  inlineChoices: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 6 },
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
    paddingVertical: 8,
  },
  smallPrimaryText: { color: "#ffffff", fontSize: 11, fontWeight: "700" },
  smallDanger: {
    borderRadius: ws.radiusFull,
    backgroundColor: ws.errorSurface,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  smallDangerText: { color: ws.error, fontSize: 11, fontWeight: "700" },
  totalLine: { color: ws.ink, fontSize: 13, fontWeight: "700", marginTop: 14 },
  manifestRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: "#f8fafc",
    borderRadius: ws.radiusMd,
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginTop: 6,
  },
  assignmentRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: "#f8fafc",
    borderRadius: ws.radiusMd,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
});
