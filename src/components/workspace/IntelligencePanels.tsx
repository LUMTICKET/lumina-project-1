import { useNotificationsBell } from "./NotificationBell";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, TextInput, View, useWindowDimensions } from "react-native";
import { Text } from "./AppText";
import type { WorkspaceSession } from "../../hooks/useWorkspaceSession";
import {
  BUSINESS_ROLES,
  MAINTENANCE_LABEL,
  PERMISSION_LABEL,
  ROLE_LABEL,
  buildBusHealth,
  createAccessAssignment,
  createMaintenance,
  deleteAccessAssignment,
  deleteMaintenance,
  deleteNotification,
  getAccess,
  getAnalytics,
  listMaintenance,
  listNotifications,
  maintenanceAlerts,
  markAllNotificationsRead,
  markNotificationRead,
  updateAccessAssignment,
  updateMaintenance,
  type AccessAssignment,
  type AccessPayload,
  type Analytics,
  type AnalyticsGroupRow,
  type BusinessNotification,
  type BusinessRole,
  type MaintenanceInput,
  type MaintenanceKind,
  type MaintenanceRecord,
} from "../../lib/intelligence";
import { formatPrice, formatShortDate, formatCompactMoney, formatEventDate } from "../../lib/format";
import { DonutCard, type Slice } from "./Chart";
import { GlassTrend } from "./GlassTrend";
import { EmptyNote, PageHeader, Pill, StatCard } from "./ui";
import { ChoiceRow, Field, FormSection, Notice } from "./transport-form";
import { DateField } from "./DateTimeFields";
import { useTransportData } from "./TransportPanels";
import { ws } from "./theme";
import { SkeletonList, useSkeletonOnce } from "./Skeleton";

/* ------------------------------ shared data ----------------------------- */

export interface IntelligenceData {
  records: MaintenanceRecord[];
  notifications: BusinessNotification[];
  unread: number;
  access: AccessPayload | null;
  loading: boolean;
  errors: Partial<Record<"maintenance" | "notifications" | "access", string>>;
  reload: () => void;
}

export function useIntelligenceData(session: WorkspaceSession): IntelligenceData {
  const profileId = session.profile?.id ?? null;
  const [records, setRecords] = useState<MaintenanceRecord[]>([]);
  const [notifications, setNotifications] = useState<BusinessNotification[]>([]);
  const [unread, setUnread] = useState(0);
  const [access, setAccess] = useState<AccessPayload | null>(null);
  const [loading, setLoading] = useState(Boolean(profileId));
  const loadedFor = useRef<string | null>(null);
  const [errors, setErrors] = useState<IntelligenceData["errors"]>({});
  const [nonce, setNonce] = useState(0);
  const reload = useCallback(() => setNonce((n) => n + 1), []);

  useEffect(() => {
    if (!profileId) {
      setLoading(false);
      loadedFor.current = null;
      return;
    }
    let cancelled = false;
    const key = String(profileId);
    if (loadedFor.current !== key) setLoading(true);

    (async () => {
      const nextErrors: IntelligenceData["errors"] = {};
      const [maintenanceResult, notificationResult, accessResult] = await Promise.allSettled([
        listMaintenance(profileId),
        listNotifications(profileId),
        getAccess(profileId),
      ]);
      if (cancelled) return;

      if (maintenanceResult.status === "fulfilled") setRecords(maintenanceResult.value);
      else nextErrors.maintenance = maintenanceResult.reason instanceof Error ? maintenanceResult.reason.message : "Could not load maintenance.";

      if (notificationResult.status === "fulfilled") {
        setNotifications(notificationResult.value.notifications);
        setUnread(notificationResult.value.unread);
      } else {
        nextErrors.notifications =
          notificationResult.reason instanceof Error ? notificationResult.reason.message : "Could not load notifications.";
      }

      if (accessResult.status === "fulfilled") setAccess(accessResult.value);
      else nextErrors.access = accessResult.reason instanceof Error ? accessResult.reason.message : "Could not load access roles.";

      setErrors(nextErrors);
      loadedFor.current = key;
      setLoading(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [profileId, nonce]);

  const showSkeleton = useSkeletonOnce(loading);
  return { records, notifications, unread, access, loading: showSkeleton, errors, reload };
}

/* ------------------------------- maintenance ------------------------------ */

function today() {
  return new Date().toISOString().slice(0, 10);
}

function emptyRecord(): Omit<MaintenanceInput, "businessProfileId"> {
  return {
    vehicleId: "",
    kind: "service",
    odometer: null,
    cost: 0,
    currency: "MWK",
    note: "",
    performedAt: today(),
    nextServiceAt: "",
  } as Omit<MaintenanceInput, "businessProfileId">;
}

export function MaintenancePanel({ session }: { session: WorkspaceSession }) {
  const data = useIntelligenceData(session);
  const transport = useTransportData(session);
  const profileId = session.profile?.id;
  const [form, setForm] = useState<Omit<MaintenanceInput, "businessProfileId">>(emptyRecord);
  const [editingId, setEditingId] = useState<number | string | null>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const health = useMemo(() => buildBusHealth(transport.buses, data.records), [transport.buses, data.records]);
  const alerts = useMemo(() => maintenanceAlerts(health), [health]);

  function patch(next: Partial<Omit<MaintenanceInput, "businessProfileId">>) {
    setForm((current) => ({ ...current, ...next }));
  }

  async function save() {
    if (!profileId) return;
    setError("");
    setNotice("");
    if (!form.vehicleId) {
      setError("Choose the bus this record belongs to.");
      return;
    }
    setBusy("save");
    try {
      if (editingId !== null) {
        await updateMaintenance(editingId, form);
        setNotice("Maintenance record updated.");
      } else {
        await createMaintenance({ ...form, businessProfileId: profileId } as MaintenanceInput);
        setNotice("Maintenance record saved.");
      }
      setEditingId(null);
      setForm(emptyRecord());
      data.reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save this record.");
    } finally {
      setBusy("");
    }
  }

  function startEdit(record: MaintenanceRecord) {
    setError("");
    setNotice("");
    setEditingId(record.id);
    setForm({
      vehicleId: record.vehicleId,
      kind: record.kind,
      odometer: record.odometer ?? null,
      cost: Number(record.cost ?? 0),
      currency: record.currency,
      note: record.note ?? "",
      performedAt: String(record.performedAt ?? "").slice(0, 10),
      nextServiceAt: record.nextServiceAt ?? "",
    } as Omit<MaintenanceInput, "businessProfileId">);
  }

  async function remove(id: number | string) {
    setError("");
    try {
      await deleteMaintenance(id);
      data.reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete this record.");
    }
  }

  if (!profileId) {
    return (
      <View style={{ gap: 16 }}>
        <PageHeader title="Maintenance & fuel" description="Mileage, services, repairs and fuel." />
        <EmptyNote>{"Complete your business profile before you add maintenance records."}</EmptyNote>
      </View>
    );
  }

  return (
    <View style={{ gap: 16 }}>
      <PageHeader
        title="Maintenance & fuel"
        description="Mileage, servicing, repairs and fuel per bus. See what is due and what it costs."
        action={<Pill label="Intelligence" tone="gold" />}
      />

      {alerts.map((text) => (
        <Notice key={text} tone="warning">{text}</Notice>
      ))}
      {error ? <Notice tone="error">{error}</Notice> : null}
      {notice ? <Notice tone="success">{notice}</Notice> : null}
      {data.errors.maintenance ? <Notice tone="warning">{data.errors.maintenance}</Notice> : null}

      <FormSection
        title={editingId !== null ? "Edit record" : "Add a record"}
        description="Every service and repair keeps the bus history and the next service date."
      >
        <Text style={styles.label}>Bus</Text>
        <View style={styles.chipWrap}>
          {transport.buses.map((bus) => {
            const active = String(form.vehicleId) === String(bus.id);
            return (
              <Pressable key={String(bus.id)} onPress={() => patch({ vehicleId: bus.id })} style={[styles.chip, active && styles.chipActive]}>
                <Text style={[styles.chipText, active && styles.chipTextActive]}>{bus.registrationNumber}</Text>
              </Pressable>
            );
          })}
          {transport.buses.length === 0 ? <Text style={styles.hint}>Add a bus in Fleet first.</Text> : null}
        </View>

        <ChoiceRow
          label="Record type"
          options={["service", "repair", "fuel"] as const}
          value={form.kind}
          onChange={(value: MaintenanceKind) => patch({ kind: value })}
          renderLabel={(value) => MAINTENANCE_LABEL[value]}
        />

        <View style={styles.twoCol}>
          <View style={styles.twoColChild}>
            <Field
              label="Odometer (km)"
              value={form.odometer ? String(form.odometer) : ""}
              onChangeText={(value) => patch({ odometer: Number(value) || null })}
              keyboardType="numeric"
              placeholder="184500"
            />
          </View>
          <View style={styles.twoColChild}>
            <Field
              label="Cost"
              value={form.cost ? String(form.cost) : ""}
              onChangeText={(value) => patch({ cost: Number(value) || 0 })}
              keyboardType="numeric"
              placeholder="45000"
            />
          </View>
        </View>

        <View style={styles.twoCol}>
          <View style={styles.twoColChild}>
            <DateField label="Performed on" value={form.performedAt} onChange={(value) => patch({ performedAt: value })} placeholder="Select date" />
          </View>
          <View style={styles.twoColChild}>
            <DateField
              label="Next service"
              value={form.nextServiceAt ?? ""}
              onChange={(value) => patch({ nextServiceAt: value })}
              placeholder="Select date"
            />
          </View>
        </View>

        <Field label="Note" value={form.note ?? ""} onChangeText={(value) => patch({ note: value })} placeholder="What was done" />

        <Pressable onPress={save} disabled={busy === "save"} style={[styles.primaryBtn, busy === "save" && { opacity: 0.6 }]}>
          {busy === "save" ? (
            <ActivityIndicator color={ws.navy950} />
          ) : (
            <Text style={styles.primaryText}>{editingId !== null ? "Save changes" : "Save record"}</Text>
          )}
        </Pressable>
      </FormSection>

      <View style={styles.statsRow}>
        <StatCard
          label="Maintenance spend"
          value={formatPrice(health.reduce((total, row) => total + row.maintenanceCost, 0), "MWK")}
        />
        <StatCard label="Fuel spend" value={formatPrice(health.reduce((total, row) => total + row.fuelCost, 0), "MWK")} />
        <StatCard
          label="Services due"
          value={String(health.filter((row) => row.serviceDue).length)}
          warning={health.some((row) => row.serviceDue)}
        />
        <StatCard label="Records" value={String(data.records.length)} featured />
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Bus health</Text>
        {transport.buses.length === 0 ? <EmptyNote>{"No bus in the fleet yet."}</EmptyNote> : null}
        <View style={{ gap: 8, marginTop: 10 }}>
          {health.map((row) => (
            <View key={String(row.bus.id)} style={styles.row}>
              <View style={styles.twoColChild}>
                <Text style={styles.rowTitle}>{row.bus.registrationNumber}</Text>
                <Text style={styles.rowMeta}>
                  {row.lastOdometer ? `${row.lastOdometer.toLocaleString()} km` : "No odometer"} ·{" "}
                  {row.records} record{row.records === 1 ? "" : "s"} · last service{" "}
                  {row.lastServiceAt ? formatShortDate(row.lastServiceAt) : "—"}
                </Text>
              </View>
              <View style={{ alignItems: "flex-end", gap: 5 }}>
                <Text style={styles.rowAmount}>{formatPrice(row.totalCost, "MWK")}</Text>
                <Pill
                  label={row.serviceDue ? "Service due" : row.bus.status === "maintenance" ? "In workshop" : "OK"}
                  tone={row.serviceDue ? "error" : row.bus.status === "maintenance" ? "gold" : "success"}
                />
              </View>
            </View>
          ))}
        </View>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Records</Text>
        { data.loading ? <SkeletonList /> : null }
        {!data.loading && data.records.length === 0 ? <EmptyNote>{"No maintenance record yet."}</EmptyNote> : null}
        <View style={{ gap: 8, marginTop: 10 }}>
          {data.records.map((record) => (
            <View key={String(record.id)} style={styles.row}>
              <View style={styles.twoColChild}>
                <Text style={styles.rowTitle}>
                  {record.registrationNumber ?? `Bus ${record.vehicleId}`} · {MAINTENANCE_LABEL[record.kind]}
                </Text>
                <Text style={styles.rowMeta}>
                  {formatShortDate(record.performedAt)}
                  {record.odometer ? ` · ${record.odometer.toLocaleString()} km` : ""}
                  {record.nextServiceAt ? ` · next ${formatShortDate(record.nextServiceAt)}` : ""}
                  {record.note ? ` · ${record.note}` : ""}
                </Text>
              </View>
              <View style={{ alignItems: "flex-end", gap: 4 }}>
                <Text style={styles.rowAmount}>{formatPrice(Number(record.cost || 0), record.currency)}</Text>
                <Pressable onPress={() => startEdit(record)}>
                  <Text style={styles.linkText}>Edit</Text>
                </Pressable>
                <Pressable onPress={() => remove(record.id)}>
                  <Text style={styles.deleteText}>Delete</Text>
                </Pressable>
              </View>
            </View>
          ))}
        </View>
      </View>
    </View>
  );
}

/* -------------------------------- analytics ------------------------------- */

type AnalyticsTab = "routes" | "buses" | "demand" | "team";

/** Top rows become pie slices; the rest are grouped as "Other". */
function shareSlices(rows: { label: string; value: number }[], limit = 5): Slice[] {
  const sorted = [...rows].sort((a, b) => b.value - a.value);
  const top = sorted.slice(0, limit).map((row) => ({ label: row.label, value: row.value }));
  const rest = sorted.slice(limit).reduce((sum, row) => sum + row.value, 0);
  return rest > 0 ? [...top, { label: "Other", value: rest }] : top;
}

function Bar({ value }: { value: number }) {
  const width = Math.max(2, Math.min(100, value));
  return (
    <View style={styles.barTrack}>
      <View style={[styles.barFill, { width: `${width}%` as `${number}%` }]} />
    </View>
  );
}

function GroupTable({ title, rows, currency }: { title: string; rows: AnalyticsGroupRow[]; currency: string }) {
  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>{title}</Text>
      {rows.length === 0 ? <EmptyNote>{"No data for this period."}</EmptyNote> : null}
      <View style={{ gap: 8, marginTop: 10 }}>
        {rows.map((row) => (
          <View key={row.key} style={styles.row}>
            <View style={styles.twoColChild}>
              <Text style={styles.rowTitle}>{row.label}</Text>
              <Text style={styles.rowMeta}>
                {row.trips} trip{row.trips === 1 ? "" : "s"} · {row.bookings} booking{row.bookings === 1 ? "" : "s"} ·{" "}
                {row.passengers} passenger{row.passengers === 1 ? "" : "s"} · {formatPrice(row.revenuePerPassenger, currency)} per passenger
              </Text>
              <View style={{ marginTop: 6 }}>
                <Bar value={row.occupancy} />
                <Text style={styles.barText}>{row.occupancy}% occupied</Text>
              </View>
            </View>
            <View style={{ alignItems: "flex-end", gap: 4 }}>
              <Text style={styles.rowAmount}>{formatPrice(row.revenue, currency)}</Text>
              {row.cancellations > 0 ? <Pill label={`${row.cancellations} cancelled`} tone="error" /> : null}
            </View>
          </View>
        ))}
      </View>
    </View>
  );
}

export function AnalyticsPanel({ session }: { session: WorkspaceSession }) {
  const { width } = useWindowDimensions();
  const [days, setDays] = useState(30);
  const [analytics, setAnalytics] = useState<Analytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<AnalyticsTab>("routes");
  const [metric, setMetric] = useState<"passengers" | "revenue">("passengers");
  const showLoading = useSkeletonOnce(loading);

  useEffect(() => {
    if (!session.profile) return;
    let cancelled = false;
    setLoading(true);
    setError("");
    const to = new Date();
    const from = new Date(Date.now() - (days - 1) * 86_400_000);
    getAnalytics({ from: from.toISOString().slice(0, 10), to: to.toISOString().slice(0, 10) })
      .then((result) => {
        if (!cancelled) setAnalytics(result);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Could not load analytics.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [days, session.profile]);

  if (!session.profile) {
    return (
      <View style={{ gap: 16 }}>
        <PageHeader title="Business analytics" description="Profit, occupancy and demand." />
        <EmptyNote>{"Complete your business profile to see analytics."}</EmptyNote>
      </View>
    );
  }

  const currency = analytics?.currency ?? "MWK";

  return (
    <View style={{ gap: 16 }}>
      <PageHeader
        title="Business analytics"
        description="Profit per route and bus, occupancy, demand, cancellations and crew performance."
        action={<Pill label="Intelligence" tone="gold" />}
      />

      <View style={styles.chipWrap}>
        {[7, 30, 90].map((option) => (
          <Pressable key={option} onPress={() => setDays(option)} style={[styles.chip, days === option && styles.chipActive]}>
            <Text style={[styles.chipText, days === option && styles.chipTextActive]}>Last {option} days</Text>
          </Pressable>
        ))}
      </View>

      {error ? <Notice tone="error">{error}</Notice> : null}
      { showLoading ? <SkeletonList /> : null }

      {analytics ? (
        <>
          <View style={{ flexDirection: width >= 900 ? "row" : "column", gap: 16 }}>
            <View style={{ flex: 1 }}>
              <DonutCard
                title="Revenue by route"
                hint="Share of revenue in this period"
                slices={shareSlices(analytics.perRoute.map((row) => ({ label: row.label, value: row.revenue })))}
                centerValue={formatPrice(analytics.totals.revenue, currency)}
                centerLabel="total"
                format={(value) => formatPrice(value, currency)}
              />
            </View>
            <View style={{ flex: 1 }}>
              <DonutCard
                title="Passengers by bus"
                hint="Which bus carries the most people"
                slices={shareSlices(analytics.perBus.map((row) => ({ label: row.label, value: row.passengers })))}
                centerValue={String(analytics.totals.passengers)}
                centerLabel="passengers"
              />
            </View>
          </View>

          <View style={styles.card}>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
              <Text style={styles.cardTitle}>{metric === "passengers" ? "Passengers per day" : "Revenue per day"}</Text>
              <View style={styles.metricToggle}>
                {(["passengers", "revenue"] as const).map((m) => (
                  <Pressable
                    key={m}
                    onPress={() => setMetric(m)}
                    style={[styles.metricBtn, metric === m && styles.metricBtnActive]}
                  >
                    <Text style={[styles.metricText, metric === m && styles.metricTextActive]}>
                      {m === "passengers" ? "Passengers" : "Revenue"}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>
            {analytics.dailyDemand.length === 0 ? (
              <EmptyNote>{"No booking in this period."}</EmptyNote>
            ) : (
              <>
                <View style={{ marginTop: 8 }}>
                  <GlassTrend
                    points={analytics.dailyDemand
                      .slice(-30)
                      .map((row) => ({
                        label: formatShortDate(row.date),
                        value: metric === "passengers" ? row.passengers : Number(row.revenue ?? 0),
                      }))}
                    format={(v) => (metric === "revenue" ? formatCompactMoney(v, currency) : `${v} passengers`)}
                  />
                </View>
                <Text style={styles.cardHint}>Last {Math.min(30, analytics.dailyDemand.length)} days with activity · {formatEventDate(analytics.period.from)} – {formatEventDate(analytics.period.to)}</Text>
              </>
            )}
          </View>

          {analytics.recommendations.length > 0 ? (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Scheduling recommendations</Text>
              <View style={{ gap: 8, marginTop: 10 }}>
                {analytics.recommendations.map((recommendation) => (
                  <View key={`${recommendation.routeKey}-${recommendation.kind}`} style={styles.recommendationRow}>
                    <Pill label={recommendation.kind === "add" ? "Add a trip" : "Reduce"} tone={recommendation.kind === "add" ? "success" : "gold"} />
                    <Text style={styles.recommendationText}>{recommendation.message}</Text>
                  </View>
                ))}
              </View>
            </View>
          ) : null}

          <View style={styles.tabs}>
            {([
              ["routes", "Routes"],
              ["buses", "Buses"],
              ["demand", "Demand"],
              ["team", "Crew"],
            ] as [AnalyticsTab, string][]).map(([id, label]) => {
              const active = tab === id;
              return (
                <Pressable key={id} onPress={() => setTab(id)} style={[styles.tab, active && styles.tabActive]}>
                  <Text style={[styles.tabText, active && styles.tabTextActive]}>{label}</Text>
                </Pressable>
              );
            })}
          </View>

          {tab === "routes" ? <GroupTable title="Most profitable routes" rows={analytics.perRoute} currency={currency} /> : null}
          {tab === "buses" ? <GroupTable title="Best-performing buses" rows={analytics.perBus} currency={currency} /> : null}

          {tab === "demand" ? (
            <>
              <View style={styles.card}>
                <Text style={styles.cardTitle}>Passenger demand by day</Text>
                {analytics.dailyDemand.length === 0 ? <EmptyNote>{"No booking in this period."}</EmptyNote> : null}
                <View style={{ gap: 6, marginTop: 10 }}>
                  {analytics.dailyDemand.map((row) => (
                    <View key={row.date} style={styles.demandRow}>
                      <Text style={styles.demandDay}>{formatShortDate(row.date)}</Text>
                      <View style={{ flex: 1 }}>
                        <Bar value={Math.min(100, row.passengers * 10)} />
                      </View>
                      <Text style={styles.demandValue}>{row.passengers}</Text>
                    </View>
                  ))}
                </View>
              </View>
              <View style={styles.card}>
                <Text style={styles.cardTitle}>Popular departure times</Text>
                {analytics.departureTimes.length === 0 ? <EmptyNote>{"No departure in this period."}</EmptyNote> : null}
                <View style={{ gap: 6, marginTop: 10 }}>
                  {analytics.departureTimes.map((row) => (
                    <View key={row.hour} style={styles.demandRow}>
                      <Text style={styles.demandDay}>{String(row.hour).padStart(2, "0")}:00</Text>
                      <View style={{ flex: 1 }}>
                        <Bar value={Math.min(100, row.bookings * 12)} />
                      </View>
                      <Text style={styles.demandValue}>{row.bookings}</Text>
                    </View>
                  ))}
                </View>
              </View>
            </>
          ) : null}

          {tab === "team" ? (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Driver performance</Text>
              {analytics.driverPerformance.length === 0 ? <EmptyNote>{"No driver yet."}</EmptyNote> : null}
              <View style={{ gap: 8, marginTop: 10 }}>
                {analytics.driverPerformance.map((driver) => (
                  <View key={String(driver.driverId)} style={styles.row}>
                    <View style={styles.twoColChild}>
                      <Text style={styles.rowTitle}>{driver.name}</Text>
                      <Text style={styles.rowMeta}>
                        {driver.trips} assigned · {driver.completedTrips} completed · {driver.passengers} passengers
                      </Text>
                    </View>
                    <Pill
                      label={driver.completedTrips >= driver.trips && driver.trips > 0 ? "All done" : "In progress"}
                      tone={driver.completedTrips >= driver.trips && driver.trips > 0 ? "success" : "gold"}
                    />
                  </View>
                ))}
              </View>
            </View>
          ) : null}
        </>
      ) : null}
    </View>
  );
}

/* ------------------------------ notifications ----------------------------- */

export function NotificationsPanel({ session }: { session: WorkspaceSession }) {
  const data = useIntelligenceData(session);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [onlyUnread, setOnlyUnread] = useState(false);
  const bell = useNotificationsBell();

  const rows = onlyUnread ? data.notifications.filter((item) => !item.readAt) : data.notifications;

  async function run(key: string, task: () => Promise<unknown>) {
    setError("");
    setBusy(key);
    try {
      await task();
      data.reload();
      bell?.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "The action did not complete.");
    } finally {
      setBusy("");
    }
  }

  if (!session.profile) {
    return (
      <View style={{ gap: 16 }}>
        <PageHeader title="Notifications" description="Alerts about buses, crew, trips and money." />
        <EmptyNote>{"Complete your business profile to see alerts."}</EmptyNote>
      </View>
    );
  }

  return (
    <View style={{ gap: 16 }}>
      <PageHeader
        title="Notifications"
        description="Buses without a trip, expiring licences, maintenance due, delays and payment issues."
        action={<Pill label="Intelligence" tone="gold" />}
      />

      {error ? <Notice tone="error">{error}</Notice> : null}
      {data.errors.notifications ? <Notice tone="warning">{data.errors.notifications}</Notice> : null}

      <View style={styles.chipWrap}>
        <Pressable onPress={() => setOnlyUnread(false)} style={[styles.chip, !onlyUnread && styles.chipActive]}>
          <Text style={[styles.chipText, !onlyUnread && styles.chipTextActive]}>All</Text>
        </Pressable>
        <Pressable onPress={() => setOnlyUnread(true)} style={[styles.chip, onlyUnread && styles.chipActive]}>
          <Text style={[styles.chipText, onlyUnread && styles.chipTextActive]}>Unread ({data.unread})</Text>
        </Pressable>
        <Pressable
          onPress={() => run("all", markAllNotificationsRead)}
          style={[styles.chip, { marginLeft: "auto" }]}
        >
          <Text style={styles.chipText}>{busy === "all" ? "Working…" : "Mark all read"}</Text>
        </Pressable>
      </View>

      { data.loading ? <SkeletonList /> : null }
      {!data.loading && rows.length === 0 ? <EmptyNote>{"No alert right now. That is good news."}</EmptyNote> : null}

      <View style={{ gap: 8 }}>
        {rows.map((notification) => (
          <View key={String(notification.id)} style={[styles.row, !notification.readAt && styles.unreadRow]}>
            <View style={styles.twoColChild}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <Text style={styles.rowTitle}>{notification.title}</Text>
                <Pill
                  label={notification.severity}
                  tone={notification.severity === "critical" ? "error" : notification.severity === "warning" ? "gold" : "info"}
                />
              </View>
              <Text style={styles.rowMeta}>{notification.body}</Text>
              <Text style={styles.rowFaint}>{formatShortDate(notification.createdAt)}</Text>
            </View>
            <View style={{ gap: 6, alignItems: "flex-end" }}>
              {notification.link ? (
                <Pressable
                  onPress={() => {
                    if (!notification.readAt) void markNotificationRead(notification.id).catch(() => {});
                    bell?.open(notification.link as string);
                  }}
                >
                  <Text style={styles.linkText}>Open</Text>
                </Pressable>
              ) : null}
              {!notification.readAt ? (
                <Pressable onPress={() => run(String(notification.id), () => markNotificationRead(notification.id))}>
                  <Text style={styles.linkText}>Mark read</Text>
                </Pressable>
              ) : null}
              <Pressable onPress={() => run(`del-${notification.id}`, () => deleteNotification(notification.id))}>
                <Text style={styles.deleteText}>Delete</Text>
              </Pressable>
            </View>
          </View>
        ))}
      </View>
    </View>
  );
}

/* --------------------------------- access -------------------------------- */

const EMPTY_ASSIGNMENT = { name: "", email: "", role: "dispatcher" as BusinessRole };

export function AccessPanel({ session }: { session: WorkspaceSession }) {
  const data = useIntelligenceData(session);
  const [form, setForm] = useState(EMPTY_ASSIGNMENT);
  const [selected, setSelected] = useState<string | null>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const roleTemplates = data.access?.roles ?? [];
  const permissions = data.access?.permissions ?? [];

  function permissionsFor(role: BusinessRole) {
    return roleTemplates.find((template) => template.role === role)?.permissions ?? [];
  }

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

  async function add() {
    if (!form.name.trim()) {
      setError("Add the person's name.");
      return;
    }
    await run(
      "add",
      () =>
        createAccessAssignment({
          name: form.name.trim(),
          email: form.email.trim() || undefined,
          role: form.role,
          permissions: permissionsFor(form.role),
        }),
      "Role assigned.",
    );
    setForm(EMPTY_ASSIGNMENT);
  }

  async function togglePermission(assignment: AccessAssignment, permission: string) {
    const next = assignment.permissions.includes(permission)
      ? assignment.permissions.filter((item) => item !== permission)
      : [...assignment.permissions, permission];
    await run(`perm-${assignment.id}`, () => updateAccessAssignment(assignment.id, { permissions: next }), "Permissions updated.");
  }

  if (!session.profile) {
    return (
      <View style={{ gap: 16 }}>
        <PageHeader title="Roles & access" description="What each person in the business can do." />
        <EmptyNote>{"Complete your business profile to manage access."}</EmptyNote>
      </View>
    );
  }

  return (
    <View style={{ gap: 16 }}>
      <PageHeader
        title="Roles & access"
        description="Give each person the role for their job. They see only those functions."
        action={<Pill label="Intelligence" tone="gold" />}
      />

      {error ? <Notice tone="error">{error}</Notice> : null}
      {notice ? <Notice tone="success">{notice}</Notice> : null}
      {data.errors.access ? <Notice tone="warning">{data.errors.access}</Notice> : null}

      <FormSection title="Give someone a role" description="The role starts with its default permissions. You can change them below.">
        <View style={styles.twoCol}>
          <View style={styles.twoColChild}>
            <Field label="Full name" value={form.name} onChangeText={(value) => setForm((c) => ({ ...c, name: value }))} placeholder="Full name" />
          </View>
          <View style={styles.twoColChild}>
            <Field
              label="Email (optional)"
              value={form.email}
              onChangeText={(value) => setForm((c) => ({ ...c, email: value }))}
              placeholder="name@example.com"
              autoCapitalize="none"
            />
          </View>
        </View>
        <Text style={styles.label}>Role</Text>
        <View style={styles.chipWrap}>
          {BUSINESS_ROLES.map((role) => {
            const active = form.role === role;
            return (
              <Pressable key={role} onPress={() => setForm((c) => ({ ...c, role }))} style={[styles.chip, active && styles.chipActive]}>
                <Text style={[styles.chipText, active && styles.chipTextActive]}>{ROLE_LABEL[role]}</Text>
              </Pressable>
            );
          })}
        </View>
        <Pressable onPress={add} disabled={busy === "add"} style={[styles.primaryBtn, busy === "add" && { opacity: 0.6 }]}>
          {busy === "add" ? <ActivityIndicator color={ws.navy950} /> : <Text style={styles.primaryText}>Assign role</Text>}
        </Pressable>
      </FormSection>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>People</Text>
        { data.loading ? <SkeletonList /> : null }
        {!data.loading && (data.access?.assignments?.length ?? 0) === 0 ? (
          <EmptyNote>{"No person assigned yet. The owner has full access."}</EmptyNote>
        ) : null}
        <View style={{ gap: 8, marginTop: 10 }}>
          {(data.access?.assignments ?? []).map((assignment) => {
            const open = selected === String(assignment.id);
            return (
              <View key={String(assignment.id)} style={styles.row}>
                <Pressable onPress={() => setSelected(open ? null : String(assignment.id))} style={styles.twoColChild}>
                  <Text style={styles.rowTitle}>{assignment.name}</Text>
                  <Text style={styles.rowMeta}>
                    {ROLE_LABEL[assignment.role] ?? assignment.role} · {assignment.permissions.length} permissions ·{" "}
                    {assignment.status}
                  </Text>
                </Pressable>
                <Pressable onPress={() => run(`del-${assignment.id}`, () => deleteAccessAssignment(assignment.id), "Role removed.")}>
                  <Text style={styles.deleteText}>Remove</Text>
                </Pressable>
                {open ? (
                  <View style={{ width: "100%", marginTop: 10, gap: 6 }}>
                    <Text style={styles.label}>Role</Text>
                    <View style={styles.chipWrap}>
                      {BUSINESS_ROLES.map((role) => (
                        <Pressable
                          key={role}
                          onPress={() =>
                            run(
                              `role-${assignment.id}`,
                              () =>
                                updateAccessAssignment(assignment.id, {
                                  role,
                                  permissions: permissionsFor(role),
                                }),
                              "Role updated.",
                            )
                          }
                          style={[styles.chip, assignment.role === role && styles.chipActive]}
                        >
                          <Text style={[styles.chipText, assignment.role === role && styles.chipTextActive]}>
                            {ROLE_LABEL[role]}
                          </Text>
                        </Pressable>
                      ))}
                    </View>
                    <Text style={styles.label}>Permissions</Text>
                    <View style={styles.permissionWrap}>
                      {permissions.map((permission) => {
                        const active = assignment.permissions.includes(permission);
                        return (
                          <Pressable
                            key={permission}
                            onPress={() => togglePermission(assignment, permission)}
                            style={[styles.permission, active && styles.permissionActive]}
                          >
                            <Text style={[styles.permissionText, active && styles.permissionTextActive]}>
                              {active ? "✓ " : ""}
                              {PERMISSION_LABEL[permission] ?? permission}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                    <Pressable
                      onPress={() =>
                        run(
                          `status-${assignment.id}`,
                          () =>
                            updateAccessAssignment(assignment.id, {
                              status: assignment.status === "disabled" ? "active" : "disabled",
                            }),
                          "Access status changed.",
                        )
                      }
                      style={styles.smallBtn}
                    >
                      <Text style={styles.smallBtnText}>
                        {assignment.status === "disabled" ? "Enable access" : "Disable access"}
                      </Text>
                    </Pressable>
                  </View>
                ) : null}
              </View>
            );
          })}
        </View>
      </View>
    </View>
  );
}

/* --------------------------------- styles -------------------------------- */

const styles = StyleSheet.create({
  muted: { color: ws.inkMuted, fontSize: 12, marginTop: 8 },
  hint: { color: ws.inkMuted, fontSize: 11, marginTop: 6, lineHeight: 16 },
  label: { color: ws.navy300, fontSize: 11, fontWeight: "600", marginTop: 12, marginBottom: 6 },
  statsRow: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  card: {
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: ws.glassBorderSoft,
    borderRadius: ws.radiusXl,
    padding: 18,
  },
  cardTitle: { color: ws.ink, fontSize: 15, fontWeight: "700" },
  cardHint: { color: ws.inkMuted, fontSize: 11, marginTop: 8 },
  metricToggle: {
    flexDirection: "row",
    backgroundColor: "#f1f4f9",
    borderRadius: ws.radiusFull,
    padding: 2,
  },
  metricBtn: { borderRadius: ws.radiusFull, paddingHorizontal: 11, paddingVertical: 5 },
  metricBtnActive: { backgroundColor: ws.gold500 },
  metricText: { color: ws.ink, fontSize: 11, fontWeight: "700" },
  metricTextActive: { color: ws.navy950 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 12,
    backgroundColor: "#f8fafc",
    borderRadius: ws.radiusMd,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  unreadRow: { backgroundColor: "#fffdf5", borderWidth: 1, borderColor: "rgba(204,159,47,0.4)" },
  rowTitle: { color: ws.ink, fontSize: 13, fontWeight: "600" },
  rowMeta: { color: ws.navy300, fontSize: 11, marginTop: 3, lineHeight: 16 },
  rowFaint: { color: ws.inkFaint, fontSize: 10, marginTop: 4 },
  rowAmount: { color: ws.ink, fontSize: 13, fontWeight: "700" },
  chipWrap: { flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "center" },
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
  twoColChild: { flexGrow: 1, flexShrink: 1, flexBasis: "48%", minWidth: 260 },
  primaryBtn: {
    backgroundColor: ws.gold500,
    borderRadius: ws.radiusFull,
    paddingVertical: 13,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 18,
  },
  primaryText: { color: ws.navy950, fontSize: 13, fontWeight: "700" },
  smallBtn: {
    alignSelf: "flex-start",
    borderRadius: ws.radiusFull,
    borderWidth: 1,
    borderColor: ws.glassBorder,
    paddingHorizontal: 12,
    paddingVertical: 7,
    backgroundColor: "#ffffff",
    marginTop: 6,
  },
  smallBtnText: { color: ws.gold300, fontSize: 11, fontWeight: "700" },
  deleteText: { color: ws.error, fontSize: 11, fontWeight: "700" },
  linkText: { color: ws.navy800, fontSize: 11, fontWeight: "700" },
  barTrack: {
    height: 7,
    borderRadius: 4,
    backgroundColor: "rgba(13,33,56,0.09)",
    overflow: "hidden",
    marginTop: 4,
  },
  barFill: { height: 7, borderRadius: 4, backgroundColor: ws.gold500 },
  barText: { color: ws.inkMuted, fontSize: 10, marginTop: 3 },
  recommendationRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: "#f8fafc",
    borderRadius: ws.radiusMd,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  recommendationText: { flex: 1, color: ws.navy200, fontSize: 12, lineHeight: 17 },
  tabs: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: ws.glassBorderSoft,
    borderRadius: ws.radiusLg,
    padding: 6,
  },
  tab: { flexGrow: 1, flexBasis: 100, borderRadius: ws.radiusMd, paddingHorizontal: 12, paddingVertical: 10 },
  tabActive: { backgroundColor: ws.gold100, borderWidth: 1, borderColor: "rgba(204,159,47,0.45)" },
  tabText: { color: ws.navy200, fontSize: 12, fontWeight: "600", textAlign: "center" },
  tabTextActive: { color: ws.ink, fontWeight: "700" },
  demandRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  demandDay: { width: 70, color: ws.navy200, fontSize: 11, fontWeight: "600" },
  demandValue: { width: 34, color: ws.ink, fontSize: 11, fontWeight: "700", textAlign: "right" },
  permissionWrap: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  permission: {
    borderRadius: ws.radiusFull,
    borderWidth: 1,
    borderColor: ws.glassBorder,
    backgroundColor: "#ffffff",
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  permissionActive: { backgroundColor: "rgba(204,159,47,0.18)", borderColor: ws.gold500 },
  permissionText: { color: ws.navy300, fontSize: 10, fontWeight: "600" },
  permissionTextActive: { color: ws.ink },
});
