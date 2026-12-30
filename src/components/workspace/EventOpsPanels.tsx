import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  TextInput,
  View
} from "react-native";
import { useRouter, useFocusEffect } from "expo-router";
import { Text } from "./AppText";
import type { WorkspaceSession } from "../../hooks/useWorkspaceSession";
import { clearApiCache,
  cancelEventOrder,
  getEventReport,
  listEventScans,
  listEventOrders,
  scanEventTicket,
  type EventOrder,
  type EventOrdersSummary,
  type EventReport,
  type ScanOutcome,
} from "../../lib/api";
import { formatPrice, formatShortDate } from "../../lib/format";
import { listingWords } from "../../lib/listing-words";
import { useDashboardData } from "../../lib/useDashboardData";
import { DonutCard } from "./Chart";
import { DeleteAction } from "./RowActions";
import { NavIcon } from "./NavIcon";
import { EmptyNote, PageHeader, Pill, Select } from "./ui";
import { ws } from "./theme";
import { SkeletonList, useSkeletonOnce } from "./Skeleton";

const EMPTY_SUMMARY: EventOrdersSummary = {
  orders: 0, tickets: 0, paidRevenue: 0, pending: 0, failed: 0, cancelled: 0, refunds: 0, checkedIn: 0,
};

function money(value: number, currency = "MWK") {
  return formatPrice(value, currency);
}

function shortDateTime(iso?: string | null) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${formatShortDate(iso)} ${d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}`;
}

function payTone(status?: string): "success" | "error" | "info" | "neutral" {
  if (status === "succeeded") return "success";
  if (status === "failed") return "error";
  if (status === "pending") return "info";
  return "neutral";
}

function ticketStateLabel(status: string) {
  if (status === "checked-in") return "Checked in";
  if (status === "cancelled") return "Cancelled";
  return "Valid";
}

/* --------------------------------- Orders --------------------------------- */

export function EventOrdersPanel({ session }: { session: WorkspaceSession }) {
  const { token, profile } = session;
  const w = listingWords(session.role);
  const data = useDashboardData(token, profile?.id ?? null);
  const [eventId, setEventId] = useState("");
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [orders, setOrders] = useState<EventOrder[]>([]);
  const [summary, setSummary] = useState<EventOrdersSummary>(EMPTY_SUMMARY);
  const [loading, setLoading] = useState(false);
  const showLoading = useSkeletonOnce(loading);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [openOrder, setOpenOrder] = useState<string | null>(null);
  const [confirmCancel, setConfirmCancel] = useState<string | null>(null);
  const [busyOrder, setBusyOrder] = useState("");

  const eventOptions = useMemo(
    () =>
      (data.events as { id: number; title: string }[])
        .map((event) => ({ value: String(event.id), label: event.title }))
        .filter((o) => o.label),
    [data.events],
  );

  const chosenId = eventId || eventOptions[0]?.value || "";

  useEffect(() => {
    if (!chosenId) return;
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError("");
      try {
        const result = await listEventOrders(token, chosenId, search);
        if (cancelled) return;
        setOrders(result.orders);
        setSummary(result.summary);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "Could not load orders.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [token, chosenId, search]);

  async function cancelOrder(order: EventOrder) {
    if (confirmCancel !== String(order.id)) {
      setConfirmCancel(String(order.id));
      return;
    }
    setError("");
    setMessage("");
    setBusyOrder(String(order.id));
    try {
      const result = await cancelEventOrder(token, chosenId, order.id);
      setMessage(
        result?.wasPaid
          ? `Order ${order.reference} cancelled. A refund of ${money(order.amount, order.currency)} is recorded as pending in Finance.`
          : `Order ${order.reference} cancelled and its tickets were returned to stock.`,
      );
      setConfirmCancel(null);
      const refreshed = await listEventOrders(token, chosenId, search);
      setOrders(refreshed.orders);
      setSummary(refreshed.summary);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not cancel this order.");
    } finally {
      setBusyOrder("");
    }
  }

  if (!profile) {
    return (
      <View style={{ gap: 16 }}>
        <PageHeader title={w.ordersTitle} description="" />
        <EmptyNote>Complete your business profile first — orders belong to a business.</EmptyNote>
      </View>
    );
  }

  return (
    <View style={{ gap: 16 }}>
      <PageHeader title={w.ordersTitle} description="" />
      {error ? <Text style={s.error}>{error}</Text> : null}
      {message ? <Text style={s.statusText}>{message}</Text> : null}

      <Select
        label={w.noun.charAt(0).toUpperCase() + w.noun.slice(1)}
        value={chosenId}
        options={eventOptions}
        placeholder={data.loading ? `Loading ${w.plural}…` : `Choose ${w.noun === "event" ? "an" : "a"} ${w.noun}`}
        emptyNote={`You have no ${w.plural} yet. Create one from ${w.myTab}.`}
        onChange={(value) => {
          setEventId(value);
          setOpenOrder(null);
        }}
      />

      {!chosenId ? (
        <EmptyNote>{`You have no ${w.plural} yet. ${w.ordersTitle} appear here once tickets are sold.`}</EmptyNote>
      ) : (
        <>
          <View style={{ flexDirection: "row", gap: 8 }}>
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Search name, phone or order reference"
              placeholderTextColor="#8a97a8"
              style={[s.input, { flex: 1 }]}
              returnKeyType="search"
              onSubmitEditing={() => setSearch(query.trim())}
            />
            <Pressable onPress={() => setSearch(query.trim())} style={s.smallBtn}>
              <Text style={s.smallBtnText}>Search</Text>
            </Pressable>
          </View>
          {search ? (
            <Pressable
              onPress={() => {
                setQuery("");
                setSearch("");
              }}
            >
              <Text style={s.link}>Clear search</Text>
            </Pressable>
          ) : null}

          <DonutCard
            title="Orders split"
            hint="Paid, pending, failed and cancelled orders for this selection."
            slices={[
              { label: "Paid", value: orders.filter((o) => o.payment?.status === "succeeded" && o.status !== "cancelled").length, color: ws.navy950 },
              { label: "Pending", value: summary.pending, color: ws.gold500 },
              { label: "Failed", value: summary.failed, color: ws.error },
              { label: "Cancelled", value: summary.cancelled, color: ws.inkMuted },
            ]}
            centerValue={String(summary.orders)}
            centerLabel="orders"
          />

          <Text style={s.summaryLine}>
            {summary.tickets} tickets · {money(summary.paidRevenue)} paid · {summary.pending} pending ·{" "}
            {summary.cancelled} cancelled · {money(summary.refunds)} refunds · {summary.checkedIn} checked in
          </Text>

          { showLoading ? <SkeletonList /> : null }
          {!loading && orders.length === 0 ? (
            <EmptyNote>No orders match. Sold orders here will appear here.</EmptyNote>
          ) : null}

          <View style={{ gap: 10 }}>
            {orders.map((order) => {
              const open = openOrder === String(order.id);
              const checkedIn = order.tickets.filter((t) => t.status === "checked-in").length;
              return (
                <Pressable
                  key={String(order.id)}
                  onPress={() => setOpenOrder(open ? null : String(order.id))}
                  style={s.row}
                >
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                      <Text style={s.rowTitle}>{order.reference}</Text>
                      <Pill label={order.status === "cancelled" ? "Cancelled" : (order.payment?.status ?? "Pending")} tone={order.status === "cancelled" ? "error" : payTone(order.payment?.status)} />
                      {order.refund ? <Pill label={`Refund ${order.refund.status}`} tone="error" /> : null}
                    </View>
                    <Text style={s.rowMeta}>
                      {order.ticketName ?? "Tickets"} × {order.quantity} · {money(order.amount, order.currency)}
                      {order.payment?.method ? ` · ${order.payment.method}` : ""}
                      {checkedIn ? ` · ${checkedIn} checked in` : ""}
                    </Text>
                    <Text style={s.rowMeta}>
                      {order.buyer.name ?? order.buyer.email ?? "Customer"} · {shortDateTime(order.createdAt)}
                    </Text>

                    {open ? (
                      <View style={{ marginTop: 12, gap: 6 }}>
                        <Text style={s.detail}>
                          Buyer: {order.buyer.name ?? "—"}
                          {order.buyer.email ? ` · ${order.buyer.email}` : ""}
                          {order.buyer.phone ? ` · ${order.buyer.phone}` : ""}
                        </Text>
                        <Text style={s.detail}>
                          Payment: {order.payment?.reference ?? "—"}
                          {order.payment?.method ? ` · ${order.payment.method}` : ""}
                          {order.payment?.status ? ` · ${order.payment.status}` : ""}
                        </Text>
                        <Text style={s.detailLabel}>Individual tickets (one QR each)</Text>
                        {order.tickets.length === 0 ? <Text style={s.detail}>No ticket codes issued yet.</Text> : null}
                        {order.tickets.map((ticket) => (
                          <View key={String(ticket.id)} style={s.ticketRow}>
                            <Text style={s.ticketRef}>{ticket.reference}</Text>
                            <Text style={s.ticketState}>
                              {ticketStateLabel(ticket.status)}
                              {ticket.checkedInAt ? ` · ${shortDateTime(ticket.checkedInAt)}` : ""}
                              {ticket.entrance ? ` · ${ticket.entrance}` : ""}
                            </Text>
                          </View>
                        ))}
                        {order.refund ? (
                          <Text style={s.detail}>
                            Refund: {money(order.refund.amount, order.currency)} · {order.refund.status}
                            {order.refund.reason ? ` · ${order.refund.reason}` : ""}
                            {order.refund.requestedAt ? ` · requested ${shortDateTime(order.refund.requestedAt)}` : ""}
                            {order.refund.paidAt ? ` · paid ${shortDateTime(order.refund.paidAt)}` : ""}
                          </Text>
                        ) : null}
                        {order.status !== "cancelled" ? (
                          <View style={s.actionRow}>
                            <DeleteAction
                              label="Cancel order"
                              confirm={confirmCancel === String(order.id)}
                              onPress={() => void cancelOrder(order)}
                              busy={busyOrder === String(order.id)}
                            />
                          </View>
                        ) : null}
                      </View>
                    ) : null}
                  </View>
                  <Text style={s.chevron}>{open ? "▴" : "▾"}</Text>
                </Pressable>
              );
            })}
          </View>
        </>
      )}
    </View>
  );
}

/* --------------------------------- Scanner --------------------------------- */

export function EventScanPanel({ session }: { session: WorkspaceSession }) {
  const router = useRouter();
  const { token, profile } = session;
  const w = listingWords(session.role);
  const data = useDashboardData(token, profile?.id ?? null);
  const [eventId, setEventId] = useState("");
  const [code, setCode] = useState("");
  const [entrance, setEntrance] = useState("");
  const [outcome, setOutcome] = useState<ScanOutcome | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [recent, setRecent] = useState<{ id: number | string; code: string; result: string; entrance?: string | null; scannedBy?: string | null; occurredAt: string }[]>([]);
  const [recentLoading, setRecentLoading] = useState(false);
  const showRecentLoading = useSkeletonOnce(recentLoading);
  const busyRef = useRef(false);

  const eventOptions = useMemo(
    () =>
      (data.events as { id: number; title: string }[])
        .map((event) => ({ value: String(event.id), label: event.title }))
        .filter((o) => o.label),
    [data.events],
  );
  const chosenId = eventId || eventOptions[0]?.value || "";

  const refreshRecent = useCallback(async () => {
    if (!chosenId) { setRecentLoading(false); return; }
    setRecentLoading(true);
    try {
      setRecent(await listEventScans(token, chosenId));
    } catch {
      // Recent scans are a help, not the core flow.
    } finally {
      setRecentLoading(false);
    }
  }, [token, chosenId]);

  useEffect(() => {
    void refreshRecent();
  }, [refreshRecent]);

  useFocusEffect(useCallback(() => { void refreshRecent(); }, [refreshRecent]));

  async function submit(rawCode: string) {
    const trimmed = rawCode.trim();
    if (!trimmed || !chosenId || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await scanEventTicket(token, chosenId, trimmed, entrance.trim() || undefined);
      setOutcome(result);
      setCode("");
      void refreshRecent();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not check this ticket.");
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  if (!profile) {
    return (
      <View style={{ gap: 16 }}>
        <PageHeader title={w.scanTitle} description="" />
        <EmptyNote>Complete your business profile first — scanning belongs to a business.</EmptyNote>
      </View>
    );
  }

  const resultStyle =
    outcome?.result === "valid"
      ? s.resultOk
      : outcome
        ? s.resultBad
        : null;
  const resultTitle =
    outcome?.result === "valid"
      ? w.admit
      : outcome?.result === "already-scanned"
        ? "Already scanned — reject duplicate"
        : outcome?.result === "wrong-event"
          ? `Wrong ${w.noun} — reject`
          : outcome?.result === "cancelled"
            ? "Cancelled — reject"
            : outcome?.result === "unpaid"
              ? "Payment not confirmed — reject"
              : outcome
                ? "Invalid ticket — reject"
                : "";

  return (
    <View style={{ gap: 16 }}>
      <PageHeader title={w.scanTitle} description="" />

      <Select
        label={w.noun.charAt(0).toUpperCase() + w.noun.slice(1)}
        value={chosenId}
        options={eventOptions}
        placeholder={data.loading ? `Loading ${w.plural}…` : `Choose ${w.noun === "event" ? "an" : "a"} ${w.noun}`}
        emptyNote={`You have no ${w.plural} yet. Create one from ${w.myTab}.`}
        onChange={(value) => {
          setEventId(value);
          setOutcome(null);
        }}
      />

      {data.loading ? <SkeletonList /> : null}
      {!data.loading && !chosenId ? (
        <EmptyNote>{`You have no ${w.plural} yet. Add one to start checking tickets.`}</EmptyNote>
      ) : chosenId ? (
        <>
          <TextInput
            value={entrance}
            onChangeText={setEntrance}
            placeholder={w.scanPointPlaceholder}
            placeholderTextColor="#8a97a8"
            style={s.input}
          />

          <Pressable
            onPress={() =>
              router.push({
                pathname: "/scan",
                params: { kind: "event", eventId: chosenId, entrance },
              })
            }
            style={s.primaryBtn}
          >
            <Text style={s.primaryText}>Open camera scanner</Text>
          </Pressable>

          <Text style={s.detailLabel}>Or type the ticket code</Text>
          <View style={{ flexDirection: "row", gap: 8 }}>
            <TextInput
              value={code}
              onChangeText={setCode}
              placeholder="LMT-EVT-…"
              placeholderTextColor="#8a97a8"
              style={[s.input, { flex: 1 }]}
              autoCapitalize="characters"
              returnKeyType="done"
              onSubmitEditing={() => void submit(code)}
            />
            <Pressable onPress={() => void submit(code)} disabled={busy || !code.trim()} style={[s.smallBtn, (busy || !code.trim()) && { opacity: 0.6 }]}>
              <Text style={s.smallBtnText}>{busy ? "Checking…" : "Check ticket"}</Text>
            </Pressable>
          </View>

          {error ? <Text style={s.error}>{error}</Text> : null}
          {outcome ? (
            <View style={[s.resultBox, resultStyle]}>
              <Text style={s.resultTitle}>{resultTitle}</Text>
              <Text style={s.resultText}>{outcome.message}</Text>
              {outcome.ticket?.ticketName ? <Text style={s.resultText}>{outcome.ticket.ticketName}</Text> : null}
              {outcome.ticket?.reference ? <Text style={s.resultText}>{outcome.ticket.reference}</Text> : null}
              {outcome.bookingReference ? <Text style={s.resultText}>Order {outcome.bookingReference}</Text> : null}
            </View>
          ) : null}

          <Text style={s.sectionTitle}>Recent scans</Text>
          {showRecentLoading ? <SkeletonList rows={2} /> : null}
          {!recentLoading && recent.length === 0 ? <Text style={s.muted}>No scans yet.</Text> : null}
          <View style={{ gap: 6 }}>
            {recent.slice(0, 12).map((scan) => (
              <View key={String(scan.id)} style={s.ticketRow}>
                <Text style={s.ticketRef}>{scan.code}</Text>
                <Text style={s.ticketState}>
                  {scan.result}
                  {scan.entrance ? ` · ${scan.entrance}` : ""}
                  {scan.scannedBy ? ` · ${scan.scannedBy}` : ""} · {shortDateTime(scan.occurredAt)}
                </Text>
              </View>
            ))}
          </View>
        </>
      ) : null}
    </View>
  );
}

export function CameraScanner({
  active,
  permissionDenied,
  onDenied,
  onCode,
  onClose,
}: {
  active: boolean;
  permissionDenied: boolean;
  onDenied: () => void;
  onCode: (code: string) => void;
  onClose: () => void;
}) {
  const [CameraComp, setCameraComp] = useState<React.ComponentType<Record<string, unknown>> | null>(null);
  const [granted, setGranted] = useState<boolean | null>(null);

  useEffect(() => {
    if (!active) return;
    let alive = true;
    (async () => {
      try {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const mod = require("expo-camera") as typeof import("expo-camera");
        if (!alive) return;
        setCameraComp(() => mod.CameraView as unknown as React.ComponentType<Record<string, unknown>>);
        const perm = await mod.Camera.requestCameraPermissionsAsync();
        if (!alive) return;
        setGranted(perm.granted);
        if (!perm.granted) onDenied();
      } catch {
        if (alive) onDenied();
      }
    })();
    return () => {
      alive = false;
    };
  }, [active, onDenied]);

  void permissionDenied;

  if (!active) return null;
  if (granted === false) {
    return (
      <View style={s.cameraBox}>
        <Text style={s.detail}>Camera is not available. Type the ticket code below instead.</Text>
        <Pressable onPress={onClose} style={s.smallBtn}>
          <Text style={s.smallBtnText}>Close</Text>
        </Pressable>
      </View>
    );
  }
  if (!CameraComp || granted === null) {
    return (
      <View style={s.cameraBox}>
        <ActivityIndicator color={ws.gold500} />
        <Text style={s.detail}>Opening camera…</Text>
      </View>
    );
  }
  const ViewComp = CameraComp;
  return (
    <View style={{ gap: 8 }}>
      <ViewComp
        style={s.cameraView}
        barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
        onBarcodeScanned={({ data }: { data: string }) => onCode(data)}
      />
      <Pressable onPress={onClose} style={[s.smallBtn, { alignSelf: "flex-start" }]}>
        <Text style={s.smallBtnText}>Stop camera</Text>
      </Pressable>
    </View>
  );
}

/* -------------------------------- Attendance -------------------------------- */

export function EventAttendancePanel({ session }: { session: WorkspaceSession }) {
  const { token, profile } = session;
  const w = listingWords(session.role);
  const data = useDashboardData(token, profile?.id ?? null);
  const [eventId, setEventId] = useState("");
  const [report, setReport] = useState<EventReport | null>(null);
  const [loading, setLoading] = useState(false);
  const showLoading = useSkeletonOnce(loading);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  const eventOptions = useMemo(
    () =>
      (data.events as { id: number; title: string }[])
        .map((event) => ({ value: String(event.id), label: event.title }))
        .filter((o) => o.label),
    [data.events],
  );
  const chosenId = eventId || eventOptions[0]?.value || "";

  useEffect(() => {
    if (!chosenId) return;
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError("");
      try {
        const result = await getEventReport(token, chosenId);
        if (!cancelled) setReport(result);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "Could not load attendance. Please try again.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [token, chosenId, reloadKey]);

  if (!profile) {
    return (
      <View style={{ gap: 16 }}>
        <PageHeader title={w.attendanceTitle} description="" />
        <EmptyNote>Complete your business profile first. Attendance belongs to a business.</EmptyNote>
      </View>
    );
  }

  return (
    <View style={{ gap: 16 }}>
      <PageHeader title={w.attendanceTitle} description="" />
      {error ? (
        <View style={{ gap: 8 }}>
          <Text style={s.error}>{error}</Text>
          <Pressable onPress={() => { clearApiCache(); setReloadKey((k) => k + 1); }} style={s.smallBtn}>
            <Text style={s.smallBtnText}>Try again</Text>
          </Pressable>
        </View>
      ) : null}

      <Select
        label={w.noun.charAt(0).toUpperCase() + w.noun.slice(1)}
        value={chosenId}
        options={eventOptions}
        placeholder={data.loading ? `Loading ${w.plural}…` : `Choose ${w.noun === "event" ? "an" : "a"} ${w.noun}`}
        emptyNote={`You have no ${w.plural} yet. Create one from ${w.myTab}.`}
        onChange={(value) => setEventId(value)}
      />

      {!chosenId ? (
        <EmptyNote>{`You have no ${w.plural} yet. Checked-in tickets will appear here.`}</EmptyNote>
      ) : showLoading ? (
        <SkeletonList />
      ) : report ? (
        <>
          <Text style={s.summaryLine}>
            {report.event.title} · {report.attendance.checkedIn} checked in
          </Text>

          {(report.attendedTickets ?? []).length === 0 ? (
            <EmptyNote>No tickets checked in yet. Scanned tickets will appear here.</EmptyNote>
          ) : null}

          <View style={{ gap: 6 }}>
            {(report.attendedTickets ?? []).map((att) => (
              <View key={att.ticketReference} style={s.ticketRow}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flex: 1, minWidth: 0 }}>
                  <View style={s.peopleIcon}>
                    <NavIcon slug="attendance" size={16} color="#1e7a4f" />
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={s.ticketRef}>{att.ticketReference}</Text>
                    <Text style={s.ticketState}>
                      {att.ticketName ?? "Ticket"} · Checked in · {shortDateTime(att.checkedInAt)}
                    </Text>
                  </View>
                </View>
                <Pill label="Valid" tone="success" />
              </View>
            ))}
          </View>
        </>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  muted: { color: ws.inkMuted, fontSize: 13 },
  error: {
    color: "#b3261e",
    backgroundColor: ws.errorSurface,
    borderRadius: ws.radiusMd,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 13,
  },
  statusText: { color: ws.gold500, fontSize: 12 },
  link: { color: ws.gold500, fontSize: 12, fontWeight: "700" },
  input: {
    fontFamily: "Poppins_400Regular",
    height: 44,
    borderRadius: ws.radiusMd,
    borderWidth: 1,
    borderColor: ws.glassBorder,
    backgroundColor: "#ffffff",
    paddingHorizontal: 12,
    color: ws.ink,
    fontSize: 14,
  },
  smallBtn: {
    borderRadius: ws.radiusFull,
    borderWidth: 1,
    borderColor: ws.glassBorder,
    paddingHorizontal: 14,
    paddingVertical: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  smallBtnText: { color: ws.navy800, fontSize: 11, fontWeight: "700" },
  primaryBtn: {
    backgroundColor: ws.gold500,
    borderRadius: ws.radiusFull,
    paddingHorizontal: 20,
    paddingVertical: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryText: { color: ws.navy950, fontSize: 13, fontWeight: "700" },
  row: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: ws.glassBorderSoft,
    borderRadius: ws.radiusLg,
    padding: 16,
  },
  rowTitle: { color: ws.ink, fontSize: 15, fontWeight: "600" },
  rowMeta: { color: ws.navy200, fontSize: 12, marginTop: 5 },
  chevron: { color: ws.navy300, fontSize: 12, marginTop: 3 },
  summaryLine: { color: ws.ink, fontSize: 13, lineHeight: 19 },
  detail: { color: ws.navy300, fontSize: 12, lineHeight: 17 },
  detailLabel: { color: ws.ink, fontSize: 12, fontWeight: "700", marginTop: 6 },
  sectionTitle: { color: ws.ink, fontSize: 14, fontWeight: "600", marginTop: 6 },
  ticketRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    backgroundColor: "#ffffff",
    borderRadius: ws.radiusSm,
    paddingHorizontal: 12,
    paddingVertical: 8,
    flexWrap: "wrap",
  },
  ticketRef: { color: ws.ink, fontSize: 12, fontWeight: "700" },
  peopleIcon: { width: 30, height: 30, borderRadius: 15, backgroundColor: "#e7f6ec", borderWidth: 1, borderColor: "#2e7d46", alignItems: "center", justifyContent: "center" },
  ticketState: { color: ws.navy300, fontSize: 11 },
  actionRow: { flexDirection: "row", gap: 8, marginTop: 10, alignItems: "center", flexWrap: "wrap" },
  resultBox: {
    borderRadius: ws.radiusLg,
    padding: 16,
    gap: 4,
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: ws.glassBorderSoft,
  },
  resultOk: { backgroundColor: "#e7f6ec", borderColor: "#2e7d46" },
  resultBad: { backgroundColor: "#fdecea", borderColor: "#b3261e" },
  resultTitle: { color: ws.ink, fontSize: 16, fontWeight: "800" },
  resultText: { color: ws.navy800, fontSize: 13 },
  cameraBox: {
    borderRadius: ws.radiusLg,
    padding: 16,
    gap: 10,
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: ws.glassBorderSoft,
    alignItems: "flex-start",
  },
  cameraView: { width: "100%", height: 300, borderRadius: ws.radiusLg },
});
