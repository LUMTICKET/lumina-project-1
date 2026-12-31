import { clearApiCache } from "../../lib/api";
import { HeaderBell } from "./NotificationBell";
import { useMemo, useState } from "react";
import { Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import { Text } from "./AppText";
import type { WorkspaceSession } from "../../hooks/useWorkspaceSession";
import type { PaymentRecord } from "../../lib/api";
import { formatCompactMoney, formatPrice, relativeTime } from "../../lib/format";
import { listingWords } from "../../lib/listing-words";
import { businessTypeFromServer, ROLES } from "../../lib/roles";
import { useDashboardData } from "../../lib/useDashboardData";
import { workspaceHasPage, type WorkspaceRole } from "../../lib/workspace-nav";
import { METHOD_LABEL, ws } from "./theme";
import { Pill, StatusPill } from "./ui";

interface OverviewContent {
  tagline: string;
  actions: { slug: string; title: string; body: string }[];
  finalStep?: { slug: string; title: string; body: string };
}

const OVERVIEW: Record<WorkspaceRole, OverviewContent> = {
  "bus-operator": {
    tagline: "Publish routes and schedules, keep your fleet compliant, and watch seats sell across the region.",
    actions: [
      { slug: "schedules", title: "Schedules & fleet", body: "Departures, vehicles and seat-hold rules." },
      { slug: "trips/new", title: "Publish a trip", body: "List a new departure with seat classes and pricing." },
      { slug: "bookings", title: "Bookings", body: "Process bookings and cancellations." },
      { slug: "scanning", title: "Ticket scanning", body: "Validate boarding passes, online or offline." },
    ],
    finalStep: { slug: "trips/new", title: "Publish your first trip", body: "Add a route, departure time and seat classes." },
  },
  courier: {
    tagline: "Publish courier services, take parcel bookings, dispatch riders, and close every delivery with proof.",
    actions: [
      { slug: "parcel-services", title: "Parcel services", body: "Set coverage, pricing and publish courier services." },
      { slug: "parcels", title: "Parcel queue", body: "Register shipments and move them through each delivery stage." },
      { slug: "dispatch", title: "Riders & dispatch", body: "See who's available and assign parcels." },
      { slug: "scanning", title: "Handover scanning", body: "Confirm handovers and deliveries." },
    ],
    finalStep: { slug: "parcel-services", title: "Publish your first parcel service", body: "Add coverage, pricing and a drop-off branch, then pay the publishing fee." },
  },
  organizer: {
    tagline: "Create events and ticket types, sell across the region, and validate entry at the gate.",
    actions: [
      { slug: "events/new", title: "Create event", body: "Set ticket types, capacity and pricing." },
      { slug: "events", title: "My events", body: "Everything you've published." },
      { slug: "scanning", title: "Entry scanning", body: "Validate tickets at the gate." },
      { slug: "attendance", title: "Attendance", body: "Who has checked in." },
    ],
    finalStep: { slug: "events/new", title: "Create your first event", body: "Publish an event with its ticket types." },
  },
  "flight-operator": {
    tagline: "Manage aircraft, seat layouts and routes, publish flights, and board passengers.",
    actions: [
      { slug: "fleet", title: "Aircraft", body: "Register aircraft and manage seat capacity." },
      { slug: "seats", title: "Seat layouts", body: "Set rows, aisles and cabin classes on each aircraft." },
      { slug: "schedules", title: "Flights & schedules", body: "Create dated flights and set fares." },
      { slug: "bookings", title: "Bookings & manifests", body: "Check in passengers and issue boarding passes." },
    ],
    finalStep: { slug: "schedules", title: "Create your first flight", body: "Add an aircraft and a route, then schedule the flight." },
  },
  "tour-operator": {
    tagline: "Publish tours and packages, take bookings, and check guests in.",
    actions: [
      { slug: "events/new", title: "Add tour", body: "Meeting point, date and packages." },
      { slug: "events", title: "My tours", body: "Tours open for booking." },
      { slug: "scanning", title: "Guest check-in", body: "Check guests in at the meeting point." },
      { slug: "orders", title: "Guest bookings", body: "Who has booked each tour." },
    ],
    finalStep: { slug: "events/new", title: "Publish your first tour", body: "Add a meeting point and packages." },
  },
  agent: {
    tagline: "Sell tickets and register parcels in person, and reconcile your till at the end of every day.",
    actions: [
      { slug: "sell", title: "Sell & register", body: "Tickets and parcels for walk-in customers." },
      { slug: "transactions", title: "Transactions", body: "Today's sales by payment method." },
      { slug: "reconciliation", title: "End of day", body: "Count your till and close the day." },
      { slug: "team", title: "Team", body: "Individually attributable staff accounts." },
    ],
    finalStep: { slug: "sell", title: "Make your first sale", body: "Sell a ticket or register a parcel." },
  },
  staff: {
    tagline: "System administration and customer support for Lumina Holdings.",
    actions: [
      { slug: "kyc", title: "KYC review", body: "Approve, reject or request re-verification." },
      { slug: "operators", title: "Operators & agents", body: "Commission and account controls." },
      { slug: "flights-admin", title: "Flights & schedules", body: "Operator flights, seats sold and operations status." },
      { slug: "support", title: "Support console", body: "Look up bookings and parcels." },
      { slug: "reconciliation", title: "Payment reconciliation", body: "Resolve payment/booking mismatches." },
    ],
  },
};

interface SaleRow {
  id: string;
  event: string;
  quantity: number;
  amount: number;
  currency: string;
  method: string;
  status: string;
  at: Date | null;
}

interface TicketSlide {
  id: string;
  title: string;
  meta: string;
  sold: number;
  remaining: number | null;
  capacity: number | null;
  revenue: number;
  currency: string;
}

const SAMPLE_SALES = (): SaleRow[] => {
  const now = Date.now();
  const rows: [string, number, number, string, string, number][] = [
    ["Lake of Stars Festival", 2, 60000, "airtel", "succeeded", 0.4],
    ["Blantyre Jazz Night", 4, 48000, "tnm", "succeeded", 5],
    ["Lake of Stars Festival", 1, 30000, "card", "succeeded", 27],
    ["Comedy Club Live", 3, 21000, "airtel", "pending", 30],
    ["Blantyre Jazz Night", 2, 24000, "tnm", "succeeded", 52],
  ];
  return rows.map(([event, quantity, amount, method, status, hours], i) => ({
    id: `demo-${i}`,
    event,
    quantity,
    amount,
    currency: "MWK",
    method,
    status,
    at: new Date(now - hours * 3_600_000),
  }));
};

const SAMPLE_SLIDE: TicketSlide = {
  id: "demo",
  title: "Lake of Stars Festival",
  meta: "Sample listing · Mangochi",
  sold: 412,
  remaining: 588,
  capacity: 1000,
  revenue: 12360000,
  currency: "MWK",
};

function ventureLabel(user: WorkspaceSession["user"]) {
  const name = (user?.businessType as { name?: string } | null | undefined)?.name;
  if (name) return name;
  const slug = businessTypeFromServer(user)?.slug;
  if (!slug) return null;
  const words = slug.replace(/-/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function soldPct(slide: TicketSlide) {
  if (!slide.capacity) return null;
  return Math.round((slide.sold / slide.capacity) * 100);
}

export function WorkspaceOverview({
  session,
  onNavigate,
}: {
  session: WorkspaceSession;
  onNavigate: (slug: string) => void;
}) {
  const { width } = useWindowDimensions();
  const desktop = width >= 1024;
  const phone = width < 640;

  const { role, token, user, profile, profileError, reloadProfile, refresh } = session;
  const config = ROLES[role];
  const words = listingWords(role);
  const content = OVERVIEW[role];
  const firstName = user?.name?.split(" ")[0];
  const businessName = profile?.businessName ?? user?.businessName ?? null;
  const ventureType = ventureLabel(user);
  const live = Boolean(profile);

  const data = useDashboardData(token, profile?.id ?? null);
  const [sort, setSort] = useState<"latest" | "amount">("latest");

  const { sales, slides, currency } = useMemo(() => {
    if (!live) return { sales: SAMPLE_SALES(), slides: [SAMPLE_SLIDE], currency: "MWK" };

    const eventById = new Map(data.events.map((e) => [String(e.id), e]));
    const ticketPayments = data.payments.filter((p) => p.paymentType === "ticket-purchase");
    const cur =
      ticketPayments.find((p) => p.currency)?.currency ??
      Object.values(data.details).flatMap((d) => d.tickets ?? [])[0]?.currency ??
      "MWK";

    const rows: SaleRow[] = ticketPayments.map((p: PaymentRecord) => {
      const eventId = p.metadata?.intent?.eventId;
      const event = eventId !== undefined ? eventById.get(String(eventId)) : undefined;
      const qty = Number(p.metadata?.intent?.quantity ?? 1);
      return {
        id: String(p.id),
        event: event?.title ?? "Ticket purchase",
        quantity: Number.isFinite(qty) && qty > 0 ? qty : 1,
        amount: typeof p.amount === "number" ? p.amount : 0,
        currency: p.currency ?? cur,
        method: p.method ?? "",
        status: p.status ?? "pending",
        at: p.paidAt ? new Date(p.paidAt) : null,
      };
    });

    const paidByEvent = new Map<string, { sold: number; revenue: number }>();
    ticketPayments.forEach((p, i) => {
      if (p.status !== "succeeded") return;
      const key = String(p.metadata?.intent?.eventId ?? "");
      const acc = paidByEvent.get(key) ?? { sold: 0, revenue: 0 };
      acc.sold += rows[i].quantity;
      acc.revenue += rows[i].amount;
      paidByEvent.set(key, acc);
    });

    const mapped: TicketSlide[] = data.events.map((event) => {
      const detail = data.details[String(event.id)];
      const tickets = detail?.tickets ?? [];
      const capacity = tickets.length ? tickets.reduce((n, t) => n + Number(t.capacity || 0), 0) : null;
      const remaining = tickets.length ? tickets.reduce((n, t) => n + Number(t.remaining || 0), 0) : null;
      const stat = paidByEvent.get(String(event.id)) ?? { sold: 0, revenue: 0 };
      const sold =
        capacity != null && remaining != null ? Math.max(stat.sold, capacity - remaining) : stat.sold;
      const firstCurrency = tickets[0]?.currency ?? cur;
      return {
        id: String(event.id),
        title: event.title,
        meta: `${event.category ?? "event"} · ${event.location ?? ""}`.replace(/ · $/, ""),
        sold,
        remaining,
        capacity,
        revenue: stat.revenue,
        currency: firstCurrency,
      };
    });

    return { sales: rows, slides: mapped, currency: cur };
  }, [live, data]);

  const paidSales = useMemo(() => sales.filter((s) => s.status === "succeeded"), [sales]);
  const totalRevenue = paidSales.reduce((n, s) => n + s.amount, 0);
  const totalSold = paidSales.reduce((n, s) => n + s.quantity, 0);

  const latest = [...sales]
    .filter((s) => s.at)
    .sort((a, b) => (b.at?.getTime() ?? 0) - (a.at?.getTime() ?? 0))[0];
  const history = useMemo(() => {
    const copy = [...sales];
    copy.sort((a, b) => (sort === "amount" ? b.amount - a.amount : (b.at?.getTime() ?? 0) - (a.at?.getTime() ?? 0)));
    return copy.slice(0, 8);
  }, [sales, sort]);

  const historySlug = workspaceHasPage(role, "finance")
    ? "finance"
    : workspaceHasPage(role, "transactions")
      ? "transactions"
      : "reports";
  const eventsSlug = workspaceHasPage(role, "events") ? "events" : "trips";
  const incomplete = config.business && (!profile || profile.isVerified !== true);

  const facts = [
    businessName && { label: "Business", value: businessName },
    ventureType && { label: "Type", value: ventureType },
    user?.businessId && { label: "Login ID", value: user.businessId },
  ].filter(Boolean) as { label: string; value: string }[];

  const stats = [
    { label: words.soldLabel, value: totalSold.toLocaleString() },
    { label: "Revenue", value: formatCompactMoney(totalRevenue, currency) },
    { label: live ? "Listings" : "Sample listings", value: String(slides.length) },
    { label: "Latest sale", value: latest ? formatPrice(latest.amount, latest.currency) : "—" },
  ];

  return (
    <View style={{ gap: 14 }}>
      {/* Header */}
      <View style={styles.headerRow}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.h1}>{desktop ? config.workspace : "Overview"}</Text>
          <Text style={styles.tagline}>
            Welcome{firstName ? `, ${firstName}` : ""}. {content.tagline}
          </Text>
          {facts.length > 0 && (
            <Text style={styles.facts} numberOfLines={2}>
              {facts.map((fact) => `${fact.label}: ${fact.value}`).join("  ·  ")}
            </Text>
          )}
        </View>

        <View style={styles.headerActions}>
          {!live && <Pill label="Sample data" tone="gold" />}
          {live && data.loading && <Text style={styles.refreshing}>Refreshing…</Text>}
          {live && (
            <Pressable
              onPress={() => {
                clearApiCache();
                data.reload();
                void refresh();
              }}
              style={styles.refreshBtn}
            >
              <Text style={styles.refreshText}>Refresh</Text>
            </Pressable>
          )}
          <HeaderBell />
        </View>
      </View>

      {profileError ? <Text style={styles.errorBanner}>{profileError}</Text> : null}
      {live && Object.keys(data.errors).length > 0 ? (
        <Text style={styles.errorBanner}>
          Some live data couldn&apos;t load ({Array.from(new Set(Object.values(data.errors))).join("; ")}).
        </Text>
      ) : null}

      {incomplete ? (
        <Pressable onPress={() => onNavigate("profile")} style={styles.setupBanner}>
          <Text style={styles.setupText}>
            {!profile
              ? "Complete your business profile to start selling and receiving payouts."
              : "Your verification is in review. We'll notify you once it's approved."}
          </Text>
          <Text style={styles.setupCta}>{!profile ? "Set up profile" : "View status"} →</Text>
        </Pressable>
      ) : null}

      {/* Stat cards */}
      <View style={styles.statRow}>
        {stats.map((stat) => (
          <View key={stat.label} style={[styles.statCard, { flexBasis: phone ? "47%" : "22%" }]}>
            <Text style={styles.statLabel}>{stat.label}</Text>
            <Text style={styles.statValue} numberOfLines={1}>
              {stat.value}
            </Text>
          </View>
        ))}
      </View>

      {/* Action buttons */}
      <View style={styles.actionRow}>
        {content.actions.map((action, index) => {
          const variant =
            index === content.actions.length - 1 && content.actions.length >= 4
              ? styles.actionGold
              : index < 2
                ? styles.actionNavy
                : styles.actionOutline;
          const textVariant =
            variant === styles.actionGold
              ? styles.actionGoldText
              : variant === styles.actionNavy
                ? styles.actionNavyText
                : styles.actionOutlineText;
          return (
            <Pressable key={action.slug} onPress={() => onNavigate(action.slug)} style={[styles.actionBtn, variant]}>
              <Text style={textVariant}>{action.title}</Text>
            </Pressable>
          );
        })}
        {config.business && live && profile?.isVerified !== true && (
          <Pressable onPress={() => onNavigate("profile")} style={[styles.actionBtn, styles.actionOutline]}>
            <Text style={styles.actionOutlineText}>Verification status</Text>
          </Pressable>
        )}
      </View>

      {/* Recent sales, as in the ProvOverview design */}
      <View style={styles.card}>
        <View style={styles.cardHead}>
          <Text style={styles.cardTitle}>Recent sales</Text>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
            <Pressable onPress={() => setSort(sort === "latest" ? "amount" : "latest")}>
              <Text style={styles.linkText}>{sort === "latest" ? "Latest" : "Highest amount"} ▾</Text>
            </Pressable>
            <Pressable onPress={() => onNavigate(historySlug)}>
              <Text style={styles.linkText}>View all</Text>
            </Pressable>
          </View>
        </View>

        {history.length === 0 ? (
          <Text style={styles.emptyText}>
            No ticket purchases yet. They&apos;ll be listed here the moment a customer buys.
          </Text>
        ) : (
          <View>
            {!phone && (
              <View style={styles.tableHeadRow}>
                <Text style={[styles.th, { flex: 2 }]}>{role === "bus-operator" ? "Trip" : words.noun.charAt(0).toUpperCase() + words.noun.slice(1)}</Text>
                <Text style={[styles.th, { flex: 1.2 }]}>Date</Text>
                <Text style={[styles.th, { flex: 1 }]}>Amount</Text>
                <Text style={[styles.th, { flex: 1 }]}>Status</Text>
              </View>
            )}
            {history.map((row) => (
              <View key={row.id} style={styles.tableRow}>
                <View style={{ flex: phone ? 2 : 2, minWidth: 0 }}>
                  <Text style={styles.rowEvent} numberOfLines={1}>
                    {row.event}
                  </Text>
                  <Text style={styles.rowMeta} numberOfLines={1}>
                    {row.quantity} ticket{row.quantity === 1 ? "" : "s"}
                    {!phone ? ` · ${METHOD_LABEL[row.method] ?? (row.method || "—")}` : ""}
                  </Text>
                </View>
                {!phone && (
                  <Text style={[styles.td, { flex: 1.2 }]} numberOfLines={1}>
                    {row.at
                      ? row.at.toLocaleDateString(undefined, { day: "numeric", month: "short" })
                      : "—"}
                  </Text>
                )}
                <Text style={[styles.tdStrong, { flex: phone ? 1.2 : 1 }]} numberOfLines={1}>
                  {formatPrice(row.amount, row.currency)}
                </Text>
                <View style={{ flex: phone ? 0.9 : 1, alignItems: "flex-start" }}>
                  <StatusPill status={row.status} />
                </View>
              </View>
            ))}
          </View>
        )}
      </View>

      {/* Service performance */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Service performance</Text>
        {slides.length === 0 ? (
          <Text style={styles.emptyText}>Publish a listing to see how your seats or tickets sell.</Text>
        ) : (
          slides.map((item) => {
            const pct = soldPct(item);
            return (
              <Pressable
                key={item.id}
                onPress={() => onNavigate(live ? eventsSlug : content.finalStep?.slug ?? "")}
                style={styles.perfRow}
              >
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.perfTitle} numberOfLines={1}>
                    {item.title}
                  </Text>
                  <Text style={styles.perfMeta} numberOfLines={1}>
                    {item.meta}
                  </Text>
                </View>
                <Text style={styles.perfValue}>
                  {pct !== null ? `${pct}% sold` : `${item.sold} sold`}
                </Text>
              </Pressable>
            );
          })
        )}
      </View>

      {live && latest && (
        <Text style={styles.footNote}>
          Last sale: {latest.quantity} × {latest.event} · {latest.at ? relativeTime(latest.at) : ""}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  headerRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 12,
    flexWrap: "wrap",
  },
  h1: { color: ws.ink, fontSize: 22, fontWeight: "600" },
  tagline: { color: ws.inkMuted, fontSize: 13, marginTop: 4, maxWidth: 640, lineHeight: 19 },
  facts: { color: ws.inkMuted, fontSize: 11, marginTop: 6 },
  headerActions: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 44 },
  refreshing: { color: ws.inkMuted, fontSize: 12 },
  refreshBtn: {
    minHeight: 44,
    borderRadius: 24,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: ws.navy950,
    paddingHorizontal: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  refreshText: { color: ws.navy950, fontSize: 13, fontWeight: "600" },

  errorBanner: {
    backgroundColor: ws.errorSurface,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    color: ws.error,
    fontSize: 13,
  },
  setupBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderRadius: 16,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: ws.glassBorder,
    paddingHorizontal: 18,
    paddingVertical: 14,
  },
  setupText: { color: ws.ink, fontSize: 13, flex: 1, lineHeight: 18 },
  setupCta: { color: ws.navy950, fontSize: 12, fontWeight: "600" },

  statRow: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  statCard: {
    flexGrow: 1,
    minWidth: 140,
    minHeight: 92,
    backgroundColor: "#ffffff",
    borderRadius: 16,
    padding: 18,
    gap: 4,
  },
  statLabel: { color: ws.inkMuted, fontSize: 12 },
  statValue: { color: ws.navy950, fontSize: 24, fontWeight: "700" },

  actionRow: { flexDirection: "row", flexWrap: "wrap", gap: 12, alignItems: "center" },
  actionBtn: {
    minHeight: 44,
    paddingHorizontal: 22,
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
  },
  actionNavy: { backgroundColor: ws.navy950, borderColor: ws.navy950 },
  actionNavyText: { color: "#ffffff", fontSize: 14, fontWeight: "600" },
  actionOutline: { backgroundColor: "#ffffff", borderColor: ws.navy950 },
  actionOutlineText: { color: ws.navy950, fontSize: 14, fontWeight: "600" },
  actionGold: { backgroundColor: ws.gold500, borderColor: ws.gold500 },
  actionGoldText: { color: ws.ink, fontSize: 14, fontWeight: "600" },

  card: {
    backgroundColor: "#ffffff",
    borderRadius: 16,
    padding: 18,
    gap: 10,
  },
  cardHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" },
  cardTitle: { color: ws.ink, fontSize: 16, fontWeight: "600" },
  linkText: { color: ws.navy950, fontSize: 12, fontWeight: "600" },

  tableHeadRow: {
    flexDirection: "row",
    alignItems: "center",
    borderBottomWidth: 1,
    borderBottomColor: "#e3e7ef",
    gap: 8,
  },
  th: { color: ws.inkMuted, fontSize: 12, paddingVertical: 10 },
  tableRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 11,
    borderBottomWidth: 1,
    borderBottomColor: "#eef1f7",
  },
  rowEvent: { color: ws.ink, fontSize: 13, fontWeight: "600" },
  rowMeta: { color: ws.inkMuted, fontSize: 11, marginTop: 2 },
  td: { color: ws.ink, fontSize: 13 },
  tdStrong: { color: ws.ink, fontSize: 13, fontWeight: "600" },
  emptyText: { color: ws.inkMuted, fontSize: 13, lineHeight: 19 },

  perfRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 6,
    minHeight: 44,
  },
  perfTitle: { color: ws.ink, fontSize: 13, fontWeight: "500" },
  perfMeta: { color: ws.inkMuted, fontSize: 11, marginTop: 2 },
  perfValue: { color: ws.ink, fontSize: 13, fontWeight: "600", textAlign: "right" },

  footNote: { color: ws.inkMuted, fontSize: 11 },
});
