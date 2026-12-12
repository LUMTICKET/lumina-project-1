import { useMemo, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import type { WorkspaceSession } from "../../hooks/useWorkspaceSession";
import {
  SCHEDULE_STATUS_LABEL,
  WEEKDAYS,
  WEEKDAY_LABEL,
  checkAvailability,
  createRoute,
  createSchedule,
  deleteRoute,
  deleteSchedule,
  estimateArrival,
  findScheduleConflicts,
  publishTripFromSchedule,
  updateRoute,
  updateSchedule,
  validateRoute,
  validateSchedule,
  type Bus,
  type Recurrence,
  type Route,
  type RouteInput,
  type RouteStop,
  type Schedule,
  type ScheduleInput,
  type ScheduleStatus,
  type Weekday,
} from "../../lib/transport";
import { getPublishingFee, startPublishingPayment, waitForPayment, type PaymentMethod } from "../../lib/api";
import { formatPrice } from "../../lib/format";
import { EmptyNote, PageHeader, Pill, Select } from "./ui";
import { ChoiceRow, DayPicker, Field, FormSection, Notice } from "./transport-form";
import { useTransportData } from "./TransportPanels";
import { ws } from "./theme";

/* -------------------------------- routes --------------------------------- */

function emptyRoute(profileId: number | string): RouteInput {
  return {
    businessProfileId: profileId,
    name: "",
    origin: "",
    destination: "",
    departureTime: "07:00",
    durationMinutes: 240,
    baseFare: 0,
    currency: "MWK",
    operatingDays: ["mon", "tue", "wed", "thu", "fri"],
    stops: [],
    status: "active",
  };
}

function emptyStop(): RouteStop {
  return { name: "", arrivalOffsetMinutes: 60, fareFromOrigin: 0, pickup: true, dropOff: true };
}

export function RoutesPanel({ session }: { session: WorkspaceSession }) {
  const data = useTransportData(session);
  const profileId = session.profile?.id;
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<RouteInput>(() => emptyRoute(profileId ?? ""));
  const [editingId, setEditingId] = useState<number | string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  function startEdit(route: Route) {
    setError("");
    setNotice("");
    setEditingId(route.id);
    setForm({
      businessProfileId: profileId ?? route.businessProfileId ?? "",
      name: route.name,
      origin: route.origin,
      destination: route.destination,
      departureTime: route.departureTime,
      durationMinutes: Number(route.durationMinutes),
      baseFare: Number(route.baseFare),
      currency: route.currency,
      operatingDays: route.operatingDays ?? [],
      stops: route.stops ?? [],
      status: route.status ?? "active",
    });
    setOpen(true);
  }

  function closeForm() {
    setEditingId(null);
    setForm(emptyRoute(profileId ?? ""));
    setOpen(false);
  }

  function patch(next: Partial<RouteInput>) {
    setForm((current) => ({ ...current, ...next }));
  }

  function patchStop(index: number, next: Partial<RouteStop>) {
    setForm((current) => ({
      ...current,
      stops: current.stops.map((stop, i) => (i === index ? { ...stop, ...next } : stop)),
    }));
  }

  async function removeRoute(id: number | string) {
    setError("");
    setNotice("");
    try {
      await deleteRoute(id);
      setNotice("Route removed.");
      data.reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not remove this route.");
    }
  }

  async function save() {
    if (!profileId) return;
    setError("");
    setNotice("");
    const problems = validateRoute(form);
    if (problems.length) {
      setError(problems.join(" "));
      return;
    }
    setBusy(true);
    try {
      const payload = {
        ...form,
        businessProfileId: profileId,
        name: form.name.trim(),
        origin: form.origin.trim(),
        destination: form.destination.trim(),
        baseFare: Number(form.baseFare),
        durationMinutes: Number(form.durationMinutes),
      };
      if (editingId !== null) {
        await updateRoute(editingId, payload);
        setNotice(`Route "${form.name.trim()}" updated.`);
      } else {
        await createRoute(payload);
        setNotice(`Route "${form.name.trim()}" saved.`);
      }
      setEditingId(null);
      setForm(emptyRoute(profileId));
      setOpen(false);
      data.reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save this route.");
    } finally {
      setBusy(false);
    }
  }

  if (!profileId) {
    return (
      <View style={{ gap: 16 }}>
        <PageHeader title="Routes" description="Where your buses travel and what each stop costs." />
        <EmptyNote>{"Complete your business profile before adding routes."}</EmptyNote>
      </View>
    );
  }

  return (
    <View style={{ gap: 16 }}>
      <PageHeader
        title="Routes"
        description="Departure and destination terminals, intermediate stops, fares and operating days."
        action={
          <Pressable onPress={() => (open ? closeForm() : setOpen(true))} style={styles.headerBtn}>
            <Text style={styles.headerBtnText}>{open ? "Close form" : "+ New route"}</Text>
          </Pressable>
        }
      />

      {open ? (
        <FormSection
          title={editingId !== null ? "Edit route" : "New route"}
          description="Stops are optional. Each stop can offer pickup, drop-off, or both."
        >
          <Field label="Route name" value={form.name} onChangeText={(value) => patch({ name: value })} placeholder="Lilongwe → Blantyre express" />
          <View style={styles.twoCol}>
            <View style={{ flex: 1, minWidth: 150 }}>
              <Field label="Departure terminal" value={form.origin} onChangeText={(value) => patch({ origin: value })} placeholder="Lilongwe" />
            </View>
            <View style={{ flex: 1, minWidth: 150 }}>
              <Field label="Destination terminal" value={form.destination} onChangeText={(value) => patch({ destination: value })} placeholder="Blantyre" />
            </View>
          </View>

          <View style={styles.twoCol}>
            <View style={{ flex: 1, minWidth: 130 }}>
              <Field label="Departure time" value={form.departureTime} onChangeText={(value) => patch({ departureTime: value })} placeholder="07:30" />
            </View>
            <View style={{ flex: 1, minWidth: 130 }}>
              <Field
                label="Duration (minutes)"
                value={form.durationMinutes ? String(form.durationMinutes) : ""}
                onChangeText={(value) => patch({ durationMinutes: Number(value) || 0 })}
                keyboardType="numeric"
                placeholder="240"
                hint={`Arrives about ${estimateArrival(form.departureTime, form.durationMinutes) || "—"}`}
              />
            </View>
          </View>

          <View style={styles.twoCol}>
            <View style={{ flex: 1, minWidth: 130 }}>
              <Field
                label="Base fare"
                value={form.baseFare ? String(form.baseFare) : ""}
                onChangeText={(value) => patch({ baseFare: Number(value) || 0 })}
                keyboardType="numeric"
                placeholder="15000"
              />
            </View>
            <View style={{ flex: 1, minWidth: 130 }}>
              <Field label="Currency" value={form.currency} onChangeText={(value) => patch({ currency: value.toUpperCase() })} placeholder="MWK" autoCapitalize="none" />
            </View>
          </View>

          <DayPicker
            value={form.operatingDays}
            onChange={(days) => patch({ operatingDays: days as Weekday[] })}
            options={WEEKDAYS}
            labels={WEEKDAY_LABEL}
          />

          <View style={styles.stopsHead}>
            <Text style={styles.sectionLabel}>Intermediate stops</Text>
            <Pressable onPress={() => patch({ stops: [...form.stops, emptyStop()] })} style={styles.smallBtn}>
              <Text style={styles.smallBtnText}>+ Add stop</Text>
            </Pressable>
          </View>

          {form.stops.length === 0 ? (
            <Text style={styles.hint}>No stop added. The bus runs from origin to destination only.</Text>
          ) : null}

          {form.stops.map((stop, index) => (
            <View key={index} style={styles.stopCard}>
              <Field
                label={`Stop ${index + 1}`}
                value={stop.name}
                onChangeText={(value) => patchStop(index, { name: value })}
                placeholder="Dedza"
              />
              <View style={styles.twoCol}>
                <View style={{ flex: 1, minWidth: 110 }}>
                  <Field
                    label="Minutes from start"
                    value={stop.arrivalOffsetMinutes ? String(stop.arrivalOffsetMinutes) : ""}
                    onChangeText={(value) => patchStop(index, { arrivalOffsetMinutes: Number(value) || 0 })}
                    keyboardType="numeric"
                  />
                </View>
                <View style={{ flex: 1, minWidth: 110 }}>
                  <Field
                    label={`Fare from ${form.origin || "origin"}`}
                    value={stop.fareFromOrigin ? String(stop.fareFromOrigin) : ""}
                    onChangeText={(value) => patchStop(index, { fareFromOrigin: Number(value) || 0 })}
                    keyboardType="numeric"
                  />
                </View>
              </View>
              <View style={styles.inlineChoices}>
                <Pressable
                  onPress={() => patchStop(index, { pickup: !stop.pickup })}
                  style={[styles.toggle, stop.pickup && styles.toggleActive]}
                >
                  <Text style={[styles.toggleText, stop.pickup && styles.toggleTextActive]}>
                    {stop.pickup ? "✓ " : ""}Pickup
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => patchStop(index, { dropOff: !stop.dropOff })}
                  style={[styles.toggle, stop.dropOff && styles.toggleActive]}
                >
                  <Text style={[styles.toggleText, stop.dropOff && styles.toggleTextActive]}>
                    {stop.dropOff ? "✓ " : ""}Drop-off
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => patch({ stops: form.stops.filter((_, i) => i !== index) })}
                  style={styles.removeBtn}
                >
                  <Text style={styles.removeText}>Remove</Text>
                </Pressable>
              </View>
            </View>
          ))}

          {error ? <Notice tone="error">{error}</Notice> : null}
          <Pressable onPress={save} disabled={busy} style={[styles.primaryBtn, busy && { opacity: 0.6 }]}>
            {busy ? <ActivityIndicator color={ws.navy950} /> : <Text style={styles.primaryText}>{editingId !== null ? "Save changes" : "Save route"}</Text>}
          </Pressable>
        </FormSection>
      ) : null}

      {notice && !open ? <Notice tone="success">{notice}</Notice> : null}
      {data.errors.routes ? <Notice tone="error">{data.errors.routes}</Notice> : null}
      {data.loading ? <Text style={styles.muted}>Loading routes…</Text> : null}
      {!data.loading && data.routes.length === 0 ? (
        <EmptyNote>{"No route yet. Add one so schedules have a path and a fare."}</EmptyNote>
      ) : null}

      <View style={{ gap: 10 }}>
        {data.routes.map((route) => (
          <RouteRow
            key={String(route.id)}
            route={route}
            onEdit={() => startEdit(route)}
            onDelete={() => removeRoute(route.id)}
          />
        ))}
      </View>
    </View>
  );
}

function RouteRow({ route, onEdit, onDelete }: { route: Route; onEdit: () => void; onDelete: () => void }) {
  return (
    <View style={styles.row}>
      <View style={styles.rowHead}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.rowTitle}>{route.name}</Text>
          <Text style={styles.rowMeta}>
            {route.origin} → {route.destination} · departs {route.departureTime} · arrives{" "}
            {estimateArrival(route.departureTime, route.durationMinutes) || "—"}
          </Text>
        </View>
        <Pill label={formatPrice(Number(route.baseFare), route.currency)} tone="gold" />
      </View>
      <Text style={styles.rowMeta}>
        {(route.operatingDays ?? []).map((day) => WEEKDAY_LABEL[day]).join(", ") || "No operating day set"} ·{" "}
        {(route.stops ?? []).length} stop{(route.stops ?? []).length === 1 ? "" : "s"}
      </Text>
      {(route.stops ?? []).length > 0 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.stopChips}>
          {(route.stops ?? []).map((stop, index) => (
            <View key={`${stop.name}-${index}`} style={styles.stopChip}>
              <Text style={styles.stopChipText}>
                {stop.name} +{stop.arrivalOffsetMinutes}m · {formatPrice(Number(stop.fareFromOrigin), route.currency)}
                {stop.pickup ? " · P" : ""}
                {stop.dropOff ? " · D" : ""}
              </Text>
            </View>
          ))}
        </ScrollView>
      ) : null}
      <View style={styles.rowActions}>
        <Pressable onPress={onEdit} style={styles.editBtn}>
          <Text style={styles.editText}>Edit</Text>
        </Pressable>
        <Pressable onPress={onDelete} style={styles.removeBtn}>
          <Text style={styles.removeText}>Delete route</Text>
        </Pressable>
      </View>
    </View>
  );
}

/* ------------------------------- schedules -------------------------------- */

function emptySchedule(profileId: number | string): ScheduleInput {
  const now = new Date();
  now.setDate(now.getDate() + 1);
  now.setHours(7, 0, 0, 0);
  return {
    businessProfileId: profileId,
    routeId: "",
    busId: "",
    driverId: null,
    conductorId: null,
    recurrence: "once",
    departAt: now.toISOString(),
    operatingDays: [],
    durationMinutes: 240,
    price: 0,
    currency: "MWK",
    seatTemplateId: null,
  };
}

function inputDate(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function inputTime(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

function combine(date: string, time: string) {
  const value = new Date(`${date}T${time || "00:00"}:00`);
  return Number.isNaN(value.getTime()) ? "" : value.toISOString();
}

function scheduleTone(status: ScheduleStatus) {
  return status === "published" ? "success" : status === "cancelled" ? "error" : status === "draft" ? "neutral" : "gold";
}

export function SchedulesPanel({ session }: { session: WorkspaceSession }) {
  const data = useTransportData(session);
  const profileId = session.profile?.id;
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<ScheduleInput>(() => emptySchedule(profileId ?? ""));
  const [date, setDate] = useState(() => inputDate(emptySchedule(profileId ?? "").departAt));
  const [time, setTime] = useState(() => inputTime(emptySchedule(profileId ?? "").departAt));
  const [editingId, setEditingId] = useState<number | string | null>(null);
  const [busy, setBusy] = useState(false);
  const [publishing, setPublishing] = useState<string | null>(null);
  const [payFor, setPayFor] = useState<string | null>(null);
  const [payMethod, setPayMethod] = useState<PaymentMethod>("tnm");
  const [payPhone, setPayPhone] = useState("");
  const [fee, setFee] = useState(2000);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const routeById = useMemo(() => {
    const map = new Map<string, Route>();
    data.routes.forEach((route) => map.set(String(route.id), route));
    return map;
  }, [data.routes]);
  const busById = useMemo(() => {
    const map = new Map<string, Bus>();
    data.buses.forEach((bus) => map.set(String(bus.id), bus));
    return map;
  }, [data.buses]);

  const conflicts = useMemo(() => {
    const departAt = combine(date, time);
    if (!departAt || !form.busId) return [];
    return findScheduleConflicts({ ...form, departAt }, data.schedules);
  }, [form, date, time, data.schedules]);

  function patch(next: Partial<ScheduleInput>) {
    setForm((current) => ({ ...current, ...next }));
  }

  function startEdit(schedule: Schedule) {
    setError("");
    setNotice("");
    setEditingId(schedule.id);
    setForm({
      businessProfileId: profileId ?? schedule.businessProfileId ?? "",
      routeId: schedule.routeId,
      busId: schedule.busId,
      driverId: schedule.driverId ?? null,
      conductorId: schedule.conductorId ?? null,
      recurrence: schedule.recurrence,
      departAt: schedule.departAt,
      operatingDays: schedule.operatingDays ?? [],
      durationMinutes: Number(schedule.durationMinutes),
      price: Number(schedule.price),
      currency: schedule.currency,
      seatTemplateId: schedule.seatTemplateId ?? null,
    });
    setDate(inputDate(schedule.departAt));
    setTime(inputTime(schedule.departAt));
    setOpen(true);
  }

  function closeForm() {
    setEditingId(null);
    setForm(emptySchedule(profileId ?? ""));
    setDate(inputDate(emptySchedule(profileId ?? "").departAt));
    setTime(inputTime(emptySchedule(profileId ?? "").departAt));
    setOpen(false);
  }

  function chooseRoute(routeId: string) {
    const route = routeById.get(routeId);
    patch({
      routeId,
      durationMinutes: route?.durationMinutes ?? form.durationMinutes,
      price: route?.baseFare ?? form.price,
      currency: route?.currency ?? form.currency,
      operatingDays: route?.operatingDays ?? form.operatingDays,
    });
  }

  function chooseBus(busId: string) {
    const bus = busById.get(busId);
    patch({ busId, seatTemplateId: bus?.seatTemplateId ?? null });
  }

  async function save() {
    if (!profileId) return;
    setError("");
    setNotice("");
    const departAt = combine(date, time);
    const candidate: ScheduleInput = { ...form, businessProfileId: profileId, departAt };
    const problems = validateSchedule(candidate);
    if (problems.length) {
      setError(problems.join(" "));
      return;
    }
    if (conflicts.length) {
      setError("Resolve the bus or driver clash before saving.");
      return;
    }
    setBusy(true);
    try {
      const check = await checkAvailability({
        businessProfileId: profileId,
        busId: candidate.busId,
        driverId: candidate.driverId,
        departAt,
        durationMinutes: candidate.durationMinutes,
      }).catch(() => null);
      if (check && check.available === false) {
        setError(check.conflicts?.join(" ") || "The API reports a clash for this bus or driver.");
        return;
      }
      if (editingId !== null) {
        await updateSchedule(editingId, { ...candidate, price: Number(candidate.price) });
        setNotice("Schedule updated. Publish the trip when you are ready.");
      } else {
        await createSchedule({ ...candidate, price: Number(candidate.price) });
        setNotice("Schedule saved. Publish the trip when you are ready.");
      }
      closeForm();
      data.reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save this schedule.");
    } finally {
      setBusy(false);
    }
  }

  async function removeSchedule(id: number | string) {
    setError("");
    setNotice("");
    try {
      await deleteSchedule(id);
      setNotice("Schedule removed.");
      data.reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not remove this schedule.");
    }
  }

  async function openPayment(schedule: Schedule) {
    setError("");
    setNotice("");
    setPayFor(String(schedule.id));
    try {
      const price = await getPublishingFee();
      if (Number(price?.amount) > 0) setFee(Number(price.amount));
    } catch {
      // Keep the last known fee.
    }
  }

  /** The publishing fee goes to Lumticket's own PayChangu account (key in the API .env). */
  async function payAndPublish(schedule: Schedule) {
    if (!profileId || !session.token) return;
    setError("");
    setNotice("");
    if (payMethod !== "card" && !payPhone.trim()) {
      setError("Add the mobile money number that will pay the publishing fee.");
      return;
    }
    setPublishing(String(schedule.id));
    try {
      const payment = await startPublishingPayment(session.token, {
        businessProfileId: profileId,
        amount: fee,
        method: payMethod,
        phone: payMethod === "card" ? undefined : payPhone.trim(),
        description: "Publishing fee - bus trip",
      });
      if (!payment?.id) throw new Error("The publishing-fee payment was not created.");
      const result = await waitForPayment(session.token, profileId, payment.id, {
        timeoutMs: 180_000,
        intervalMs: 3_000,
      });
      if (result !== "succeeded") {
        throw new Error(
          result === "timeout"
            ? "The fee payment is still pending. Try publish again after PayChangu confirms it."
            : `The fee payment ${result}. Please try again.`,
        );
      }
      await publishTripFromSchedule(schedule.id, { businessProfileId: profileId, paymentId: payment.id });
      setNotice("Publishing fee paid. Trip published - customers can now book seats.");
      setPayFor(null);
      setPayPhone("");
      data.reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not pay and publish this trip.");
    } finally {
      setPublishing(null);
    }
  }

  if (!profileId) {
    return (
      <View style={{ gap: 16 }}>
        <PageHeader title="Schedules" description="Assign buses and drivers to departures." />
        <EmptyNote>{"Complete your business profile before creating schedules."}</EmptyNote>
      </View>
    );
  }

  if (data.routes.length === 0 && !data.loading) {
    return (
      <View style={{ gap: 16 }}>
        <PageHeader title="Schedules" description="Assign buses and drivers to departures." />
        <EmptyNote>{"Add a route and a bus first. A schedule needs both."}</EmptyNote>
      </View>
    );
  }

  return (
    <View style={{ gap: 16 }}>
      <PageHeader
        title="Schedules"
        description="Recurring and one-time departures with a bus, a driver and a seat layout."
        action={
          <Pressable onPress={() => (open ? closeForm() : setOpen(true))} style={styles.headerBtn}>
            <Text style={styles.headerBtnText}>{open ? "Close form" : "+ New schedule"}</Text>
          </Pressable>
        }
      />

      {error ? <Notice tone="error">{error}</Notice> : null}
      {notice ? <Notice tone="success">{notice}</Notice> : null}
      {data.errors.schedules ? <Notice tone="error">{data.errors.schedules}</Notice> : null}

      {open ? (
        <FormSection
          title={editingId !== null ? "Edit schedule" : "New schedule"}
          description="Bus availability is checked against your other schedules before this is saved."
        >
          <Select
            label="Route"
            value={String(form.routeId ?? "")}
            placeholder="Choose a saved route"
            emptyNote="Add a route first under Transport setup."
            options={data.routes.map((route) => ({
              value: String(route.id),
              label: `${route.origin} → ${route.destination}`,
              hint: `${route.durationMinutes} min · ${formatPrice(route.baseFare, route.currency)}`,
            }))}
            onChange={(value) => chooseRoute(value)}
          />

          <Select
            label="Bus"
            value={String(form.busId ?? "")}
            placeholder="Choose a bus from your fleet"
            emptyNote="Register a bus first under Fleet."
            options={data.buses.map((bus) => ({
              value: String(bus.id),
              label: `${bus.registrationNumber} · ${bus.capacity} seats`,
              hint: bus.seatTemplateId ? "Seat layout set" : "No seat layout",
            }))}
            onChange={(value) => chooseBus(value)}
          />

          <Select
            label="Driver (optional)"
            value={String(form.driverId ?? "")}
            placeholder="Not assigned"
            emptyNote="Add a driver first under Drivers & conductors."
            options={[
              { value: "", label: "Not assigned" },
              ...data.drivers.map((driver) => ({
                value: String(driver.id),
                label: driver.name,
                hint: driver.phone ?? undefined,
              })),
            ]}
            onChange={(value) => patch({ driverId: value ? value : null })}
          />

          <ChoiceRow
            label="Repeats"
            options={["once", "daily", "weekly"] as const}
            value={form.recurrence}
            onChange={(value: Recurrence) => patch({ recurrence: value })}
            renderLabel={(value) => (value === "once" ? "One trip" : value === "daily" ? "Every day" : "Weekly")}
          />

          <View style={styles.twoCol}>
            <View style={{ flex: 1, minWidth: 140 }}>
              <Field label="First departure date" value={date} onChangeText={setDate} placeholder="2026-09-20" />
            </View>
            <View style={{ flex: 1, minWidth: 120 }}>
              <Field label="Departure time" value={time} onChangeText={setTime} placeholder="07:30" />
            </View>
          </View>

          {form.recurrence !== "once" ? (
            <DayPicker
              value={form.operatingDays ?? []}
              onChange={(days) => patch({ operatingDays: days as Weekday[] })}
              options={WEEKDAYS}
              labels={WEEKDAY_LABEL}
            />
          ) : null}

          <Field
            label="Ticket price (base seat)"
            value={form.price ? String(form.price) : ""}
            onChangeText={(value) => patch({ price: Number(value) || 0 })}
            keyboardType="numeric"
            placeholder="15000"
            hint="Premium and VIP seats use a higher price from the layout."
          />

          {conflicts.length > 0 ? (
            <View style={{ gap: 6, marginTop: 12 }}>
              {conflicts.map((conflict) => (
                <Notice key={`${conflict.kind}-${conflict.scheduleId}`} tone="warning">
                  {conflict.reason}
                </Notice>
              ))}
            </View>
          ) : form.busId ? (
            <Notice tone="success">{"No bus or driver clash for this time."}</Notice>
          ) : null}

          <Pressable onPress={save} disabled={busy} style={[styles.primaryBtn, busy && { opacity: 0.6 }]}>
            {busy ? <ActivityIndicator color={ws.navy950} /> : <Text style={styles.primaryText}>{editingId !== null ? "Save changes" : "Save schedule"}</Text>}
          </Pressable>
        </FormSection>
      ) : null}

      {data.loading ? <Text style={styles.muted}>Loading schedules…</Text> : null}
      {!data.loading && data.schedules.length === 0 ? (
        <EmptyNote>{"No schedule yet. Add a departure, then publish it as a trip."}</EmptyNote>
      ) : null}

      <View style={{ gap: 10 }}>
        {data.schedules.map((schedule) => {
          const route = routeById.get(String(schedule.routeId));
          const bus = busById.get(String(schedule.busId));
          const driver = data.drivers.find((item) => String(item.id) === String(schedule.driverId ?? ""));
          const departAt = new Date(schedule.departAt);
          return (
            <View key={String(schedule.id)} style={styles.row}>
              <View style={styles.rowHead}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.rowTitle}>
                    {route ? `${route.origin} → ${route.destination}` : "Route not found"}
                  </Text>
                  <Text style={styles.rowMeta}>
                    {Number.isNaN(departAt.getTime())
                      ? "Date not set"
                      : departAt.toLocaleString()}{" "}
                    · {schedule.recurrence === "once" ? "one trip" : schedule.recurrence}
                  </Text>
                </View>
                <Pill label={SCHEDULE_STATUS_LABEL[schedule.status]} tone={scheduleTone(schedule.status)} />
              </View>
              <View style={styles.factRow}>
                <Fact label="Bus" value={bus ? bus.registrationNumber : "Not set"} />
                <Fact label="Driver" value={driver?.name ?? "Not assigned"} />
                <Fact label="Seats" value={bus ? `${bus.capacity}` : "—"} />
                <Fact label="Price" value={formatPrice(Number(schedule.price), schedule.currency)} />
              </View>
              {payFor === String(schedule.id) ? (
                <View style={styles.payBox}>
                  <Text style={styles.payTitle}>Publishing fee</Text>
                  <Text style={styles.payNote}>
                    Pay {formatPrice(fee, "MWK")} to Lumticket before this trip goes live. Ticket money
                    still goes to your own merchant account.
                  </Text>
                  <View style={styles.inlineChoices}>
                    {(["tnm", "airtel", "card"] as PaymentMethod[]).map((item) => (
                      <Pressable
                        key={item}
                        onPress={() => setPayMethod(item)}
                        style={[styles.toggle, payMethod === item && styles.toggleActive]}
                      >
                        <Text style={[styles.toggleText, payMethod === item && styles.toggleTextActive]}>
                          {item === "tnm" ? "TNM Mpamba" : item === "airtel" ? "Airtel Money" : "Card"}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                  {payMethod !== "card" ? (
                    <Field
                      label="Mobile money number"
                      value={payPhone}
                      onChangeText={setPayPhone}
                      placeholder="0991234567"
                      keyboardType="phone-pad"
                    />
                  ) : null}
                  <View style={styles.inlineChoices}>
                    <Pressable
                      onPress={() => payAndPublish(schedule)}
                      disabled={publishing === String(schedule.id)}
                      style={[styles.publishBtn, publishing === String(schedule.id) && { opacity: 0.6 }]}
                    >
                      {publishing === String(schedule.id) ? (
                        <ActivityIndicator color={ws.navy950} />
                      ) : (
                        <Text style={styles.publishText}>Pay fee & publish</Text>
                      )}
                    </Pressable>
                    <Pressable onPress={() => setPayFor(null)} style={styles.removeBtn}>
                      <Text style={styles.removeText}>Cancel</Text>
                    </Pressable>
                  </View>
                </View>
              ) : (
                <View style={styles.scheduleActions}>
                  {schedule.status !== "published" && schedule.status !== "cancelled" ? (
                    <Pressable onPress={() => openPayment(schedule)} style={styles.publishBtn}>
                      <Text style={styles.publishText}>Publish trip</Text>
                    </Pressable>
                  ) : schedule.status === "published" ? (
                    <Text style={styles.publishedNote}>{"Live in My trips. Customers can book seats."}</Text>
                  ) : null}
                  <Pressable onPress={() => startEdit(schedule)} style={styles.editBtn}>
                    <Text style={styles.editText}>Edit</Text>
                  </Pressable>
                  <Pressable onPress={() => removeSchedule(schedule.id)} style={styles.removeBtn}>
                    <Text style={styles.removeText}>Delete</Text>
                  </Pressable>
                </View>
              )}
            </View>
          );
        })}
      </View>
    </View>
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

/* -------------------------------- styles --------------------------------- */

const styles = StyleSheet.create({
  muted: { color: ws.inkMuted, fontSize: 12 },
  hint: { color: ws.inkMuted, fontSize: 11, marginTop: 8, lineHeight: 16 },
  label: { color: ws.navy300, fontSize: 11, fontWeight: "600", marginTop: 14, marginBottom: 6 },
  sectionLabel: { color: ws.ink, fontSize: 13, fontWeight: "700", marginTop: 18 },
  twoCol: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  headerBtn: {
    borderRadius: ws.radiusFull,
    backgroundColor: ws.gold500,
    paddingHorizontal: 18,
    paddingVertical: 11,
  },
  headerBtnText: { color: ws.navy950, fontSize: 13, fontWeight: "700" },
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
  rowMeta: { color: ws.navy300, fontSize: 11, marginTop: 4, lineHeight: 15 },
  factRow: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  fact: { flexGrow: 1, flexBasis: 90, minWidth: 80 },
  factLabel: { color: ws.navy300, fontSize: 10, fontWeight: "600" },
  factValue: { color: ws.ink, fontSize: 12, fontWeight: "600", marginTop: 2 },
  stopsHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  smallBtn: {
    marginTop: 14,
    borderRadius: ws.radiusFull,
    borderWidth: 1,
    borderColor: ws.glassBorder,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  smallBtnText: { color: ws.gold300, fontSize: 11, fontWeight: "700" },
  payBox: {
    backgroundColor: "#fffdf5",
    borderWidth: 1,
    borderColor: "rgba(204,159,47,0.4)",
    borderRadius: ws.radiusLg,
    padding: 14,
    gap: 6,
  },
  payTitle: { color: ws.ink, fontSize: 13, fontWeight: "700" },
  payNote: { color: ws.navy300, fontSize: 11, lineHeight: 16 },
  stopCard: {
    marginTop: 10,
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: ws.glassBorderSoft,
    borderRadius: ws.radiusLg,
    padding: 12,
  },
  inlineChoices: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8, marginTop: 10 },
  toggle: {
    borderRadius: ws.radiusFull,
    borderWidth: 1,
    borderColor: ws.glassBorder,
    backgroundColor: "#ffffff",
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  toggleActive: { backgroundColor: ws.gold500, borderColor: ws.gold500 },
  toggleText: { color: ws.ink, fontSize: 11, fontWeight: "600" },
  toggleTextActive: { color: ws.navy950 },
  removeBtn: { paddingHorizontal: 10, paddingVertical: 6 },
  removeText: { color: ws.error, fontSize: 11, fontWeight: "700" },
  rowActions: { flexDirection: "row", alignItems: "center", gap: 6 },
  editBtn: { paddingHorizontal: 10, paddingVertical: 6 },
  editText: { color: ws.navy800, fontSize: 11, fontWeight: "700" },
  stopChips: { flexDirection: "row", gap: 6, paddingVertical: 2 },
  stopChip: {
    borderRadius: ws.radiusFull,
    backgroundColor: "#f1f4f9",
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  stopChipText: { color: ws.navy200, fontSize: 10, fontWeight: "600" },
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
  publishBtn: {
    alignSelf: "flex-start",
    borderRadius: ws.radiusFull,
    backgroundColor: ws.navy950,
    paddingHorizontal: 18,
    paddingVertical: 9,
  },
  publishText: { color: ws.white, fontSize: 12, fontWeight: "700" },
  scheduleActions: { flexDirection: "row", alignItems: "center", gap: 10, flexWrap: "wrap" },
  publishedNote: { color: ws.success, fontSize: 11, fontWeight: "600" },
});
