import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { Text } from "./AppText";
import type { WorkspaceSession } from "../../hooks/useWorkspaceSession";
import {
  BUS_STATUS_LABEL,
  SEAT_CATEGORY_LABEL,
  WEEKDAYS,
  WEEKDAY_LABEL,
  buildSeatMap,
  cycleSeat,
  createSeatTemplate,
  createBus,
  deleteBus,
  deleteSeatTemplate,
  updateBus,
  updateSeatTemplate,
  listBuses,
  listDrivers,
  listRoutes,
  listSchedules,
  listSeatTemplates,
  seatState,
  summarizeSeats,
  validateBus,
  type Bus,
  type BusInput,
  type BusStatus,
  type Driver,
  type Route,
  type Schedule,
  type Seat,
  type SeatCategory,
  type SeatTemplate,
} from "../../lib/transport";
import { ImageField, resolveImageSrc } from "./ImageField";
import { listTerminals, type Terminal } from "../../lib/operations";
import { DeleteAction, EditAction } from "./RowActions";
import { EmptyNote, PageHeader, Pill, Select } from "./ui";
import { ChoiceRow, DayPicker, Field, FormSection, Notice } from "./transport-form";
import { DateField } from "./DateTimeFields";
import { ws } from "./theme";
import { SkeletonList, useSkeletonOnce } from "./Skeleton";

/* ------------------------------ shared data ----------------------------- */

export interface TransportData {
  buses: Bus[];
  templates: SeatTemplate[];
  routes: Route[];
  schedules: Schedule[];
  drivers: Driver[];
  terminals: Terminal[];
  loading: boolean;
  errors: Partial<Record<"buses" | "templates" | "routes" | "schedules" | "drivers" | "terminals", string>>;
  reload: () => void;
}

/** Loads every transport source in parallel; one failing endpoint does not hide the rest. */
export function useTransportData(session: WorkspaceSession): TransportData {
  const profileId = session.profile?.id ?? null;
  const [state, setState] = useState<Omit<TransportData, "loading" | "reload">>({
    buses: [],
    templates: [],
    routes: [],
    schedules: [],
    drivers: [],
    terminals: [],
    errors: {},
  });
  const [loading, setLoading] = useState(Boolean(profileId));
  const loadedFor = useRef<string | null>(null);
  const [nonce, setNonce] = useState(0);
  const reload = useCallback(() => setNonce((n) => n + 1), []);

  useEffect(() => {
    if (!profileId) {
      setLoading(false);
      loadedFor.current = null;
      setState({ buses: [], templates: [], routes: [], schedules: [], drivers: [], terminals: [], errors: {} });
      return;
    }
    let cancelled = false;
    const key = String(profileId);
    if (loadedFor.current !== key) setLoading(true);

    async function pick<T>(key: keyof TransportData["errors"], load: () => Promise<T[]>) {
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
      const [buses, templates, routes, schedules, drivers, terminals] = await Promise.all([
        pick("buses", () => listBuses(profileId)),
        pick("templates", () => listSeatTemplates(profileId)),
        pick("routes", () => listRoutes(profileId)),
        pick("schedules", () => listSchedules(profileId)),
        pick("drivers", () => listDrivers(profileId)),
        pick("terminals", () => listTerminals(profileId)),
      ]);
      if (cancelled) return;
      setState({
        buses: buses.value,
        templates: templates.value,
        routes: routes.value,
        schedules: schedules.value,
        drivers: drivers.value,
        terminals: terminals.value,
        errors: Object.fromEntries(
          [buses, templates, routes, schedules, drivers, terminals]
            .filter((result) => result.error)
            .map((result) => [result.key, result.error]),
        ),
      });
      loadedFor.current = key;
      setLoading(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [profileId, nonce]);

  const showSkeleton = useSkeletonOnce(loading);
  return { ...state, loading: showSkeleton, reload };
}

function statusTone(status: BusStatus) {
  return status === "active" ? "success" : status === "maintenance" ? "error" : "neutral";
}

function daysUntil(date?: string | null) {
  if (!date) return null;
  const time = new Date(date).getTime();
  if (Number.isNaN(time)) return null;
  return Math.ceil((time - Date.now()) / 86_400_000);
}

function expiryText(label: string, date?: string | null) {
  const days = daysUntil(date);
  if (days === null) return null;
  if (days < 0) return `${label} expired`;
  if (days <= 30) return `${label} in ${days} day${days === 1 ? "" : "s"}`;
  return null;
}

/* --------------------------------- fleet --------------------------------- */

const TERMINALS = ["Lilongwe", "Blantyre", "Mzuzu", "Zomba", "Kasungu", "Mangochi"];

function emptyBus(profileId: number | string): BusInput {
  return {
    businessProfileId: profileId,
    registrationNumber: "",
    make: "",
    model: "",
    year: null,
    capacity: 0,
    status: "active",
    terminal: TERMINALS[0],
    seatTemplateId: null,
    photoUrl: "",
    insuranceExpiry: "",
    roadworthyExpiry: "",
    registrationExpiry: "",
  };
}

export function FleetPanel({ session }: { session: WorkspaceSession }) {
  const data = useTransportData(session);
  const profileId = session.profile?.id;
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<BusInput>(() => emptyBus(profileId ?? ""));
  const [editingId, setEditingId] = useState<number | string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  function startEdit(bus: Bus) {
    setError("");
    setNotice("");
    setEditingId(bus.id);
    setForm({
      businessProfileId: profileId ?? bus.businessProfileId ?? "",
      registrationNumber: bus.registrationNumber,
      make: bus.make ?? "",
      model: bus.model ?? "",
      year: bus.year ?? null,
      capacity: Number(bus.capacity),
      status: bus.status,
      terminal: bus.terminal ?? TERMINALS[0],
      seatTemplateId: bus.seatTemplateId ?? null,
      photoUrl: bus.photoUrl ?? "",
      insuranceExpiry: bus.insuranceExpiry ?? "",
      roadworthyExpiry: bus.roadworthyExpiry ?? "",
      registrationExpiry: bus.registrationExpiry ?? "",
    });
    setOpen(true);
  }

  function closeForm() {
    setEditingId(null);
    setForm(emptyBus(profileId ?? ""));
    setOpen(false);
  }

  const templateById = useMemo(() => {
    const map = new Map<string, SeatTemplate>();
    data.templates.forEach((template) => map.set(String(template.id), template));
    return map;
  }, [data.templates]);

  const documents = useMemo(
    () =>
      data.buses
        .flatMap((bus) => [
          { bus, text: expiryText("Insurance", bus.insuranceExpiry) },
          { bus, text: expiryText("Roadworthiness", bus.roadworthyExpiry) },
          { bus, text: expiryText("Registration", bus.registrationExpiry) },
        ])
        .filter((row): row is { bus: Bus; text: string } => Boolean(row.text)),
    [data.buses],
  );

  function patch(next: Partial<BusInput>) {
    setForm((current) => ({ ...current, ...next }));
  }

  function chooseTemplate(templateId: string) {
    if (!templateId) {
      patch({ seatTemplateId: null });
      return;
    }
    const template = templateById.get(templateId);
    patch({
      seatTemplateId: templateId,
      capacity: template ? template.seats.length : form.capacity,
    });
  }

  async function removeBus(id: number | string) {
    setError("");
    setNotice("");
    try {
      await deleteBus(id);
      setNotice("Bus removed from the fleet.");
      data.reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not remove this bus.");
    }
  }

  async function register() {
    if (!profileId) return;
    setError("");
    setNotice("");
    const problems = validateBus(form);
    if (problems.length) {
      setError(problems.join(" "));
      return;
    }
    setBusy(true);
    try {
      const payload = {
        ...form,
        businessProfileId: profileId,
        capacity: Number(form.capacity),
      };
      if (editingId !== null) {
        await updateBus(editingId, payload);
        setNotice(`${form.registrationNumber.trim().toUpperCase()} updated.`);
      } else {
        await createBus(payload);
        setNotice(`${form.registrationNumber.trim().toUpperCase()} added to your fleet.`);
      }
      closeForm();
      data.reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add this bus.");
    } finally {
      setBusy(false);
    }
  }

  if (!profileId) {
    return (
      <View style={{ gap: 16 }}>
        <PageHeader title="Fleet" description="Register the buses you run." />
        <EmptyNote>{"Complete your business profile before adding buses."}</EmptyNote>
      </View>
    );
  }

  return (
    <View style={{ gap: 16 }}>
      <PageHeader
        title="Fleet"
        description="Every bus you run, with its documents, terminal and seat layout."
        action={
          <Pressable onPress={() => (open ? closeForm() : setOpen(true))} style={styles.headerBtn}>
            <Text style={styles.headerBtnText}>{open ? "Close form" : "+ Register a bus"}</Text>
          </Pressable>
        }
      />

      {documents.length > 0 ? (
        <View style={{ gap: 6 }}>
          {documents.map(({ bus, text }) => (
            <Notice key={`${bus.id}-${text}`} tone="warning">
              {`${bus.registrationNumber}: ${text}.`}
            </Notice>
          ))}
        </View>
      ) : null}

      {open ? (
        <FormSection
          title={editingId !== null ? "Edit bus" : "Register a bus"}
          description="One record per vehicle. You can assign a seat layout and track document dates here."
        >
          <View style={styles.twoCol}>
            <View style={styles.twoColChild}>
              <Field
                label="Registration number"
                value={form.registrationNumber}
                onChangeText={(value) => patch({ registrationNumber: value })}
                placeholder="BT 1234"
                autoCapitalize="words"
              />
            </View>
            <View style={styles.twoColChild}>
              <Select
                label="Terminal / branch"
                value={form.terminal}
                placeholder="Choose a terminal"
                options={
                  data.terminals.length > 0
                    ? data.terminals.map((terminal) => ({ value: terminal.name, label: terminal.name, hint: terminal.city }))
                    : TERMINALS.map((name) => ({ value: name, label: name }))
                }
                onChange={(value) => patch({ terminal: value })}
              />
            </View>
          </View>

          <View style={styles.twoCol}>
            <View style={styles.twoColChild}>
              <Field label="Make" value={form.make} onChangeText={(value) => patch({ make: value })} placeholder="Toyota" />
            </View>
            <View style={styles.twoColChild}>
              <Field label="Model" value={form.model} onChangeText={(value) => patch({ model: value })} placeholder="Coaster" />
            </View>
          </View>

          <View style={styles.twoCol}>
            <View style={styles.twoColChild}>
              <Field
                label="Year"
                value={form.year ? String(form.year) : ""}
                onChangeText={(value) => patch({ year: Number(value) || null })}
                placeholder="2019"
                keyboardType="numeric"
              />
            </View>
            <View style={styles.twoColChild}>
              <Field
                label="Passenger capacity"
                value={form.capacity ? String(form.capacity) : ""}
                onChangeText={(value) => patch({ capacity: Number(value) || 0 })}
                placeholder="30"
                keyboardType="numeric"
                hint={form.seatTemplateId ? "Set by the seat layout." : undefined}
              />
            </View>
          </View>

          <ChoiceRow
            label="Status"
            options={["active", "inactive", "maintenance"] as const}
            value={form.status}
            onChange={(value) => patch({ status: value })}
            renderLabel={(value) => BUS_STATUS_LABEL[value]}
          />

          <Text style={styles.label}>Seat layout</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
            <Pressable
              onPress={() => chooseTemplate("")}
              style={[styles.chip, !form.seatTemplateId && styles.chipActive]}
            >
              <Text style={[styles.chipText, !form.seatTemplateId && styles.chipTextActive]}>Not set</Text>
            </Pressable>
            {data.templates.map((template) => {
              const active = String(form.seatTemplateId ?? "") === String(template.id);
              return (
                <Pressable
                  key={String(template.id)}
                  onPress={() => chooseTemplate(String(template.id))}
                  style={[styles.chip, active && styles.chipActive]}
                >
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>
                    {template.name} · {template.seats.length} seats
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
          {data.templates.length === 0 ? (
            <Text style={styles.hint}>
              No seat layout yet. Add one on the Seat layouts page, then come back.
            </Text>
          ) : null}

          <ImageField
            label="Bus photo"
            hint="Stored in the database and used on tickets when a trip has no photo of its own. You can also paste a photo link below."
            value={form.photoUrl ?? null}
            onChange={(value) => patch({ photoUrl: value ?? "" })}
            onError={setError}
          />

          <Field
            label="Photo URL (optional)"
            value={form.photoUrl ?? ""}
            onChangeText={(value) => patch({ photoUrl: value })}
            placeholder="https://…"
            autoCapitalize="none"
          />

          <Text style={styles.sectionLabel}>Documents</Text>
          <View style={styles.threeCol}>
            <View style={styles.threeColChild}>
              <DateField
                label="Insurance expiry"
                value={form.insuranceExpiry ?? ""}
                onChange={(value) => patch({ insuranceExpiry: value })}
                placeholder="Select date"
              />
            </View>
            <View style={styles.threeColChild}>
              <DateField
                label="Roadworthy expiry"
                value={form.roadworthyExpiry ?? ""}
                onChange={(value) => patch({ roadworthyExpiry: value })}
                placeholder="Select date"
              />
            </View>
            <View style={styles.threeColChild}>
              <DateField
                label="Registration expiry"
                value={form.registrationExpiry ?? ""}
                onChange={(value) => patch({ registrationExpiry: value })}
                placeholder="Select date"
              />
            </View>
          </View>

          {error ? <Notice tone="error">{error}</Notice> : null}
          {notice ? <Notice tone="success">{notice}</Notice> : null}

          <Pressable onPress={register} disabled={busy} style={[styles.primaryBtn, busy && { opacity: 0.6 }]}>
            {busy ? <ActivityIndicator color={ws.navy950} /> : <Text style={styles.primaryText}>{editingId !== null ? "Save changes" : "Add bus"}</Text>}
          </Pressable>
        </FormSection>
      ) : null}

      {notice && !open ? <Notice tone="success">{notice}</Notice> : null}
      {data.errors.buses ? <Notice tone="error">{data.errors.buses}</Notice> : null}
      { data.loading ? <SkeletonList /> : null }
      {!data.loading && data.buses.length === 0 ? (
        <EmptyNote>{"No bus registered yet. Add your first bus to start scheduling."}</EmptyNote>
      ) : null}

      <View style={{ gap: 10 }}>
        {data.buses.map((bus) => {
          const template = bus.seatTemplateId ? templateById.get(String(bus.seatTemplateId)) : undefined;
          return (
            <View key={String(bus.id)} style={styles.row}>
              {resolveImageSrc(bus.photoUrl) ? (
                <Image source={{ uri: resolveImageSrc(bus.photoUrl) as string }} style={styles.thumb} resizeMode="contain" />
              ) : null}
              <View style={styles.rowHead}>
                <View style={styles.threeColChild}>
                  <Text style={styles.rowTitle}>{bus.registrationNumber}</Text>
                  <Text style={styles.rowMeta}>
                    {[bus.make, bus.model, bus.year].filter(Boolean).join(" · ") || "Make and model not set"}
                  </Text>
                </View>
                <Pill label={BUS_STATUS_LABEL[bus.status]} tone={statusTone(bus.status)} />
              </View>
              <View style={styles.factRow}>
                <Fact label="Terminal" value={bus.terminal || "—"} />
                <Fact label="Capacity" value={`${bus.capacity} seats`} />
                <Fact label="Seat layout" value={template ? template.name : "Not set"} />
              </View>
              <View style={styles.factRow}>
                <Fact label="Insurance" value={bus.insuranceExpiry || "—"} />
                <Fact label="Roadworthy" value={bus.roadworthyExpiry || "—"} />
                <Fact label="Registration" value={bus.registrationExpiry || "—"} />
              </View>
              <View style={styles.rowActions}>
                <EditAction onPress={() => startEdit(bus)} label="Edit bus" />
                <DeleteAction onPress={() => removeBus(bus.id)} label="Delete bus" />
              </View>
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

/* ------------------------------ seat layouts ------------------------------ */

const SEAT_TONE: Record<SeatStateKey, { bg: string; fg: string }> = {
  standard: { bg: "#eef3fa", fg: ws.navy800 },
  premium: { bg: "rgba(204,159,47,0.22)", fg: ws.gold300 },
  vip: { bg: ws.navy950, fg: "#ffffff" },
  blocked: { bg: "#f1f1f1", fg: ws.inkFaint },
};

type SeatStateKey = SeatCategory | "blocked";

export function SeatLayoutsPanel({ session }: { session: WorkspaceSession }) {
  const data = useTransportData(session);
  const profileId = session.profile?.id;
  const [name, setName] = useState("");
  const [rows, setRows] = useState("10");
  const [columns, setColumns] = useState("4");
  const [aisleAfter, setAisleAfter] = useState("2");
  const [seats, setSeats] = useState<Seat[]>(() => buildSeatMap(10, 4, 2));
  const [editingId, setEditingId] = useState<number | string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  // Rebuild the preview when the shape changes; categories reset with it.
  useEffect(() => {
    setSeats(buildSeatMap(Number(rows) || 1, Number(columns) || 1, Number(aisleAfter) || 0));
  }, [rows, columns, aisleAfter]);

  const summary = summarizeSeats(seats);
  const grid = useMemo(() => {
    const byRow = new Map<number, Seat[]>();
    seats.forEach((seat) => {
      const list = byRow.get(seat.row) ?? [];
      list.push(seat);
      byRow.set(seat.row, list);
    });
    return [...byRow.entries()].sort((a, b) => a[0] - b[0]);
  }, [seats]);

  async function save() {
    if (!profileId) return;
    setError("");
    setNotice("");
    if (!name.trim()) {
      setError("Give the seat layout a name.");
      return;
    }
    if (summary.total === 0) {
      setError("The layout needs at least one seat.");
      return;
    }
    setBusy(true);
    try {
      const payload = {
        businessProfileId: profileId,
        name: name.trim(),
        rows: Number(rows) || 1,
        columns: Number(columns) || 1,
        aisleAfter: Number(aisleAfter) || 0,
        seats,
      };
      if (editingId !== null) {
        await updateSeatTemplate(editingId, payload);
        setNotice(`Seat layout "${name.trim()}" updated.`);
      } else {
        await createSeatTemplate(payload);
        setNotice(`Seat layout "${name.trim()}" saved.`);
      }
      setEditingId(null);
      setName("");
      data.reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save this seat layout.");
    } finally {
      setBusy(false);
    }
  }

  function startEdit(template: SeatTemplate) {
    setError("");
    setNotice("");
    setEditingId(template.id);
    setName(template.name);
    setRows(String(template.rows));
    setColumns(String(template.columns));
    setAisleAfter(String(template.aisleAfter ?? 0));
    setSeats(template.seats ?? []);
  }

  async function remove(id: number | string) {
    setError("");
    try {
      await deleteSeatTemplate(id);
      data.reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete this layout.");
    }
  }

  return (
    <View style={{ gap: 16 }}>
      <PageHeader
        title="Seat layouts"
        description="Reusable seat maps for your buses. Tap a seat to change its category, or to block it."
        action={<Pill label="Seating" tone="gold" />}
      />

      {error ? <Notice tone="error">{error}</Notice> : null}
      {notice ? <Notice tone="success">{notice}</Notice> : null}
      {data.errors.templates ? <Notice tone="error">{data.errors.templates}</Notice> : null}

      <FormSection
        title={editingId !== null ? "Edit layout" : "New layout"}
        description="Rows and seats per row define the map. Choose where the aisle sits."
      >
        <Field label="Layout name" value={name} onChangeText={setName} placeholder="30-seat executive" />
        <View style={styles.threeCol}>
          <View style={styles.threeColChild}>
            <Field label="Rows" value={rows} onChangeText={setRows} placeholder="10" keyboardType="numeric" />
          </View>
          <View style={styles.threeColChild}>
            <Field label="Seats per row" value={columns} onChangeText={setColumns} placeholder="4" keyboardType="numeric" />
          </View>
          <View style={styles.threeColChild}>
            <Field label="Aisle after seat" value={aisleAfter} onChangeText={setAisleAfter} placeholder="2" keyboardType="numeric" />
          </View>
        </View>

        <View style={styles.seatLegend}>
          {(["standard", "premium", "vip", "blocked"] as SeatStateKey[]).map((key) => (
            <View key={key} style={styles.legendItem}>
              <View style={[styles.legendSwatch, { backgroundColor: SEAT_TONE[key].bg }]} />
              <Text style={styles.legendText}>{key === "blocked" ? "Blocked" : SEAT_CATEGORY_LABEL[key]}</Text>
            </View>
          ))}
          <Text style={styles.legendHint}>Tap a seat to cycle</Text>
        </View>

        <View style={styles.busShell}>
          <View style={styles.driverRow}>
            <Text style={styles.driverText}>Front</Text>
          </View>
          {grid.map(([row, rowSeats]) => (
            <View key={row} style={styles.seatRow}>
              {rowSeats.map((seat) => {
                const state = seatState(seat) as SeatStateKey;
                const tone = SEAT_TONE[state];
                const aisle = Number(aisleAfter) > 0 && seat.column === Number(aisleAfter);
                return (
                  <View key={seat.id} style={[styles.seatCell, aisle && { marginRight: 18 }]}>
                    <Pressable
                      onPress={() =>
                        setSeats((current) => current.map((item) => (item.id === seat.id ? cycleSeat(item) : item)))
                      }
                      accessibilityLabel={`Seat ${seat.number}, ${state}`}
                      style={[styles.seat, { backgroundColor: tone.bg }]}
                    >
                      <Text style={[styles.seatText, { color: tone.fg }]}>{seat.number}</Text>
                    </Pressable>
                  </View>
                );
              })}
            </View>
          ))}
        </View>

        <Text style={styles.hint}>
          {summary.total} seats · {summary.standard} standard · {summary.premium} premium · {summary.vip} VIP ·{" "}
          {summary.blocked} blocked
        </Text>

        <Pressable onPress={save} disabled={busy} style={[styles.primaryBtn, busy && { opacity: 0.6 }]}>
          {busy ? <ActivityIndicator color={ws.navy950} /> : <Text style={styles.primaryText}>{editingId !== null ? "Save changes" : "Save layout"}</Text>}
        </Pressable>
      </FormSection>

      { data.loading ? <SkeletonList /> : null }
      {!data.loading && data.templates.length === 0 ? (
        <EmptyNote>{"No seat layout yet. Save one above and assign it to a bus."}</EmptyNote>
      ) : null}

      <View style={{ gap: 10 }}>
        {data.templates.map((template) => {
          const counts = summarizeSeats(template.seats ?? []);
          const inUse = data.buses.filter((bus) => String(bus.seatTemplateId ?? "") === String(template.id)).length;
          return (
            <View key={String(template.id)} style={styles.row}>
              <View style={styles.rowHead}>
                <View style={styles.threeColChild}>
                  <Text style={styles.rowTitle}>{template.name}</Text>
                  <Text style={styles.rowMeta}>
                    {template.rows} rows · {template.columns} per row · {inUse} bus{inUse === 1 ? "" : "es"}
                  </Text>
                </View>
                <Pill label={`${counts.total} seats`} tone="info" />
              </View>
              <View style={styles.factRow}>
                <Fact label="Standard" value={String(counts.standard)} />
                <Fact label="Premium" value={String(counts.premium)} />
                <Fact label="VIP" value={String(counts.vip)} />
                <Fact label="Blocked" value={String(counts.blocked)} />
              </View>
              <View style={styles.rowActions}>
                <EditAction onPress={() => startEdit(template)} />
                <DeleteAction onPress={() => remove(template.id)} />
              </View>
            </View>
          );
        })}
      </View>
    </View>
  );
}

/* -------------------------------- styles --------------------------------- */

const styles = StyleSheet.create({
  muted: { color: ws.inkMuted, fontSize: 12 },
  hint: { color: ws.inkMuted, fontSize: 11, marginTop: 10, lineHeight: 16 },
  label: { color: ws.navy300, fontSize: 11, fontWeight: "600", marginTop: 14, marginBottom: 6 },
  sectionLabel: { color: ws.ink, fontSize: 13, fontWeight: "700", marginTop: 18 },
  twoCol: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  twoColChild: { flexGrow: 1, flexShrink: 1, flexBasis: "48%", minWidth: 260 },
  threeCol: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  threeColChild: { flexGrow: 1, flexShrink: 1, flexBasis: "31%", minWidth: 240 },
  phaseCard: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 18,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "rgba(204,159,47,0.4)",
    borderRadius: ws.radiusXl,
    padding: 20,
  },
  phaseRowArrow: { color: ws.gold400, fontSize: 22, marginLeft: 8 },
  phaseKicker: { color: ws.gold300, fontSize: 10, fontWeight: "700", letterSpacing: 0.8 },
  phaseTitle: { color: ws.ink, fontSize: 20, fontWeight: "700", marginTop: 6 },
  phaseBody: { color: ws.inkMuted, fontSize: 12, lineHeight: 18, marginTop: 6, maxWidth: 520 },
  progressTrack: {
    height: 8,
    borderRadius: 4,
    backgroundColor: "rgba(13,33,56,0.09)",
    marginTop: 14,
    overflow: "hidden",
  },
  progressFill: { height: 8, borderRadius: 4, backgroundColor: ws.gold500 },
  progressText: { color: ws.navy300, fontSize: 11, marginTop: 7 },
  phaseStats: { flexDirection: "row", flexWrap: "wrap", gap: 10, flex: 1, minWidth: 240 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  stepCard: {
    flexGrow: 1,
    flexBasis: 220,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: ws.glassBorderSoft,
    borderRadius: ws.radiusLg,
    padding: 16,
  },
  stepHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  stepTitle: { color: ws.ink, fontSize: 14, fontWeight: "700" },
  stepNote: { color: ws.inkMuted, fontSize: 12, lineHeight: 17, marginTop: 8 },
  stepCount: { color: ws.gold300, fontSize: 11, fontWeight: "700", marginTop: 10 },
  phaseRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: "#f8fafc",
    borderRadius: ws.radiusMd,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  phaseRowTitle: { color: ws.ink, fontSize: 12, fontWeight: "700" },
  phaseRowItems: { color: ws.navy300, fontSize: 11, marginTop: 3, lineHeight: 15 },
  secondaryBtn: {
    marginTop: 12,
    borderRadius: ws.radiusFull,
    borderWidth: 1,
    borderColor: ws.navy950,
    paddingVertical: 11,
    alignItems: "center",
  },
  secondaryText: { color: ws.navy950, fontSize: 12, fontWeight: "700" },
  bulletRow: { flexDirection: "row", alignItems: "flex-start", gap: 9 },
  bulletDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: ws.gold500, marginTop: 6 },
  bulletText: { flex: 1, color: ws.navy200, fontSize: 12, lineHeight: 18 },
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
  thumb: { width: "100%", height: 140, borderRadius: 12, backgroundColor: "#e8edf3", overflow: "hidden" },
  rowMeta: { color: ws.navy300, fontSize: 11, marginTop: 4 },
  factRow: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  fact: { flexGrow: 1, flexBasis: 90, minWidth: 80 },
  factLabel: { color: ws.navy300, fontSize: 10, fontWeight: "600" },
  factValue: { color: ws.ink, fontSize: 12, fontWeight: "600", marginTop: 2 },
  chipRow: { flexDirection: "row", gap: 8, paddingVertical: 2 },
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
  deleteBtn: { alignSelf: "flex-start", borderRadius: ws.radiusFull, paddingHorizontal: 12, paddingVertical: 6 },
  deleteText: { color: ws.error, fontSize: 11, fontWeight: "700" },
  rowActions: { flexDirection: "row", alignItems: "center", gap: 6 },
  editText: { color: ws.navy800, fontSize: 11, fontWeight: "700" },
  seatLegend: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 12, marginTop: 18 },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 6 },
  legendSwatch: { width: 12, height: 12, borderRadius: 4, borderWidth: 1, borderColor: ws.glassBorder },
  legendText: { color: ws.navy200, fontSize: 11 },
  legendHint: { color: ws.inkFaint, fontSize: 10, fontStyle: "italic" },
  busShell: {
    marginTop: 12,
    backgroundColor: "#f8fafc",
    borderWidth: 2,
    borderColor: ws.glassBorder,
    borderRadius: 26,
    padding: 16,
    gap: 8,
    alignSelf: "center",
  },
  driverRow: { alignItems: "center", paddingBottom: 6 },
  driverText: { color: ws.inkFaint, fontSize: 10, letterSpacing: 1, textTransform: "uppercase" },
  seatRow: { flexDirection: "row", justifyContent: "center", gap: 6 },
  seatCell: { flexDirection: "row" },
  seat: {
    width: 38,
    height: 34,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: ws.glassBorderSoft,
  },
  seatText: { fontSize: 10, fontWeight: "700" },
});
