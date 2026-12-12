import { useMemo, useState } from "react";
import {
  Image,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import type { WorkspaceSession } from "../../hooks/useWorkspaceSession";
import type { PaymentRecord } from "../../lib/api";
import { formatCompactMoney, formatPrice, relativeTime } from "../../lib/format";
import { businessTypeFromServer, ROLES } from "../../lib/roles";
import { useDashboardData } from "../../lib/useDashboardData";
import { workspaceHasPage, type WorkspaceRole } from "../../lib/workspace-nav";
import { GlassTrend } from "./GlassTrend";
import { NavIcon } from "./NavIcon";
import { Pill, StatusPill } from "./ui";
import { METHOD_LABEL, ws } from "./theme";

interface OverviewContent {
  tagline: string;
  actions: { slug: string; title: string; body: string }[];
  finalStep?: { slug: string; title: string; body: string };
}

const OVERVIEW: Record<WorkspaceRole, OverviewContent> = {
  "bus-operator": {
    tagline: "Publish routes and schedules, keep your fleet compliant, and watch seats sell across the region.",
    actions: [
      { slug: "fleet", title: "Fleet", body: "Buses, seat layouts and document dates." },
      { slug: "schedules", title: "Trips & schedules", body: "Create a departure, assign a bus, then publish." },
      { slug: "bookings", title: "Bookings", body: "Reservations, passengers and payment status." },
      { slug: "departures", title: "Departures & boarding", body: "Board passengers and record delays." },
    ],
    finalStep: { slug: "fleet", title: "Register your first bus", body: "Add a bus, a route and a seat layout, then publish a trip." },
  },
  courier: {
    tagline: "Run your parcel queue, dispatch couriers, and close every delivery with a verifiable record.",
    actions: [
      { slug: "parcels", title: "Parcel queue", body: "Move parcels through each handling stage." },
      { slug: "dispatch", title: "Couriers & dispatch", body: "See who's available and assign parcels." },
      { slug: "scanning", title: "Delivery scanning", body: "Confirm handovers and deliveries." },
      { slug: "compliance", title: "Compliance", body: "Licences, registrations and insurance." },
    ],
    finalStep: { slug: "dispatch", title: "Set up couriers & dispatch", body: "Add your couriers and the zones they cover." },
  },
  organizer: {
    tagline: "Create events and ticket types, sell across the region, and validate entry at the gate.",
    actions: [
      { slug: "events/new", title: "Create event", body: "Set ticket types, capacity and pricing." },
      { slug: "events", title: "My events", body: "Everything you've published." },
      { slug: "scanning", title: "Entry scanning", body: "Validate tickets at the gate." },
      { slug: "reports", title: "Sales & attendance", body: "Tickets sold against capacity." },
    ],
    finalStep: { slug: "events/new", title: "Create your first event", body: "Publish an event with its ticket types." },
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
      { slug: "support", title: "Support console", body: "Look up bookings and parcels." },
      { slug: "reconciliation", title: "Payment reconciliation", body: "Resolve payment/booking mismatches." },
    ],
  },
};

interface SaleRow {
  id: string;
  event: string;
  image: string | null;
  quantity: number;
  amount: number;
  currency: string;
  method: string;
  status: string;
  at: Date | null;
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
    image: null,
    quantity,
    amount,
    currency: "MWK",
    method,
    status,
    at: new Date(now - hours * 3_600_000),
  }));
};

function dayKey(d: Date) {
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

function posterSrc(image: unknown) {
  return typeof image === "string" && image.length > 0 ? image : null;
}

function ventureLabel(user: WorkspaceSession["user"]) {
  const name = (user?.businessType as { name?: string } | null | undefined)?.name;
  if (name) return name;
  const slug = businessTypeFromServer(user)?.slug;
  if (!slug) return null;
  const words = slug.replace(/-/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function TicketThumb({ src, size = 44, radius = 14 }: { src: string | null; size?: number; radius?: number }) {
  if (src) {
    return <Image source={{ uri: src }} style={{ width: size, height: size, borderRadius: radius }} resizeMode="cover" />;
  }
  return (
    <View
      style={[
        {
          width: size,
          height: size,
          borderRadius: radius,
          backgroundColor: "rgba(204,159,47,0.14)",
          alignItems: "center",
          justifyContent: "center",
        },
      ]}
    >
      <NavIcon slug="events" size={Math.round(size * 0.4)} color={ws.gold200} />
    </View>
  );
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
  const content = OVERVIEW[role];
  const firstName = user?.name?.split(" ")[0];
  const businessName = profile?.businessName ?? user?.businessName ?? null;
  const ventureType = ventureLabel(user);
  const live = Boolean(profile);

  const data = useDashboardData(token, profile?.id ?? null);
  const [metric, setMetric] = useState<"tickets" | "revenue">("tickets");
  const [sort, setSort] = useState<"latest" | "amount">("latest");

  const { sales, currency } = useMemo(() => {
    if (!live) return { sales: SAMPLE_SALES(), currency: "MWK" };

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
        image: posterSrc(event?.image),
        quantity: Number.isFinite(qty) && qty > 0 ? qty : 1,
        amount: typeof p.amount === "number" ? p.amount : 0,
        currency: p.currency ?? cur,
        method: p.method ?? "",
        status: p.status ?? "pending",
        at: p.paidAt ? new Date(p.paidAt) : null,
      };
    });

    return { sales: rows, currency: cur };
  }, [live, data]);

  const paidSales = useMemo(() => sales.filter((s) => s.status === "succeeded"), [sales]);
  const totalRevenue = paidSales.reduce((n, s) => n + s.amount, 0);
  const totalSold = paidSales.reduce((n, s) => n + s.quantity, 0);

  const trend = useMemo(() => {
    const days: Date[] = [];
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    for (let i = 13; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(today.getDate() - i);
      days.push(d);
    }
    const buckets = new Map(days.map((d) => [dayKey(d), { tickets: 0, revenue: 0 }]));
    paidSales.forEach((s) => {
      if (!s.at) return;
      const b = buckets.get(dayKey(s.at));
      if (b) {
        b.tickets += s.quantity;
        b.revenue += s.amount;
      }
    });
    return days.map((d) => ({
      label: d.toLocaleDateString(undefined, { day: "numeric", month: "short" }),
      value: buckets.get(dayKey(d))?.[metric] ?? 0,
    }));
  }, [paidSales, metric]);

  const latest = [...sales].filter((s) => s.at).sort((a, b) => (b.at?.getTime() ?? 0) - (a.at?.getTime() ?? 0))[0];
  const history = useMemo(() => {
    const copy = [...sales];
    copy.sort((a, b) => (sort === "amount" ? b.amount - a.amount : (b.at?.getTime() ?? 0) - (a.at?.getTime() ?? 0)));
    return copy.slice(0, 8);
  }, [sales, sort]);

  const historySlug = workspaceHasPage(role, "revenue")
    ? "revenue"
    : workspaceHasPage(role, "transactions")
      ? "transactions"
      : "reports";
  const incomplete = config.business && (!profile || profile.isVerified !== true);

  const facts = [
    businessName && { label: "Business", value: businessName },
    ventureType && { label: "Type", value: ventureType },
    user?.businessId && { label: "ID", value: user.businessId },
  ].filter(Boolean) as { label: string; value: string }[];

  return (
    <View style={{ gap: 18 }}>
      {/* Header */}
      <View style={styles.headerRow}>
        {desktop ? (
          <View style={{ flex: 1 }}>
            <Text style={styles.h1}>{config.workspace}</Text>
            <Text style={styles.tagline}>
              Welcome{firstName ? `, ${firstName}` : ""}. {content.tagline}
            </Text>
            {facts.length > 0 && (
              <View style={styles.factRow}>
                {facts.map((fact) => (
                  <View key={fact.label} style={styles.factPill}>
                    <Text style={styles.factLabel}>{fact.label}</Text>
                    <Text style={styles.factValue}>{fact.value}</Text>
                  </View>
                ))}
              </View>
            )}
          </View>
        ) : (
          <View style={{ flex: 1 }} />
        )}

        <View style={styles.headerActions}>
          {!live && <Pill label="Sample data" tone="gold" />}
          {live && data.loading && <Text style={styles.refreshing}>Refreshing…</Text>}
          {live && (
            <Pressable
              onPress={() => {
                data.reload();
                void refresh();
              }}
              style={styles.refreshBtn}
            >
              <Text style={styles.refreshText}>Refresh</Text>
            </Pressable>
          )}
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
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10, flex: 1 }}>
            <View style={styles.setupIcon}>
              <NavIcon slug="compliance" size={16} color={ws.gold300} />
            </View>
            <Text style={styles.setupText}>
              {!profile
                ? "Complete your business profile to start selling and receiving payouts."
                : "Your verification is in review. We'll notify you once it's approved."}
            </Text>
          </View>
          <Text style={styles.setupCta}>{!profile ? "Set up profile" : "View status"} →</Text>
        </Pressable>
      ) : null}

      {/* Sales activity */}
      <View style={[styles.glassPanel, { padding: 18 }]}>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
          <Text style={styles.panelTitle}>Sales activity · 14 days</Text>
          <View style={styles.metricToggle}>
            {(["tickets", "revenue"] as const).map((m) => (
              <Pressable
                key={m}
                onPress={() => setMetric(m)}
                style={[styles.metricBtn, metric === m && { backgroundColor: ws.gold500 }]}
              >
                <Text style={[styles.metricText, metric === m && { color: ws.navy950 }]}>
                  {m === "tickets" ? "Tickets" : "Revenue"}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
        <View style={{ marginTop: 8 }}>
          <GlassTrend
            points={trend}
            format={(v) => (metric === "revenue" ? formatCompactMoney(v, currency) : `${v} sold`)}
          />
        </View>
        {!paidSales.length && <Text style={styles.chartNote}>No paid sales in this period yet.</Text>}
      </View>

      {/* Latest sale */}
      <View style={[styles.glassPanel, { padding: 18, flexDirection: "row", gap: 14 }]}>
        <View style={{ flex: 1, justifyContent: "space-between" }}>
          <View>
            <Text style={styles.panelTitle}>Latest sale</Text>
            <Text style={styles.latestAmount}>
              {latest ? formatPrice(latest.amount, latest.currency) : "—"}
            </Text>
            <Text style={styles.latestMeta} numberOfLines={2}>
              {latest
                ? `${latest.quantity} × ${latest.event} · ${latest.at ? relativeTime(latest.at) : ""}`
                : "Sales appear here as customers buy."}
            </Text>
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10, marginTop: 14 }}>
            <View style={styles.financeIcon}>
              <NavIcon slug="finance" size={16} color={ws.gold300} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.totalRevenue}>{formatPrice(totalRevenue, currency)}</Text>
              <Text style={styles.totalLabel}>
                Total revenue · {totalSold.toLocaleString()} ticket{totalSold === 1 ? "" : "s"}
              </Text>
            </View>
          </View>
        </View>
        {!phone && (
          <View style={styles.latestThumb}>
            <TicketThumb src={latest?.image ?? null} size={110} radius={18} />
          </View>
        )}
      </View>

      {/* Tickets history */}
      <View style={[styles.glassPanel, { padding: desktop ? 22 : 16 }]}>
        <View style={styles.historyHeader}>
          <Text style={styles.historyTitle}>Tickets history</Text>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <Pressable
              onPress={() => setSort(sort === "latest" ? "amount" : "latest")}
              style={styles.sortBtn}
            >
              <Text style={styles.sortText}>{sort === "latest" ? "Latest" : "Highest amount"} ▾</Text>
            </Pressable>
            <Pressable onPress={() => onNavigate(historySlug)}>
              <Text style={styles.viewAll}>View all</Text>
            </Pressable>
          </View>
        </View>

        {history.length === 0 ? (
          <View style={styles.emptyHistory}>
            <Text style={styles.emptyHistoryText}>
              No ticket purchases yet. They'll be listed here the moment a customer buys.
            </Text>
          </View>
        ) : (
          <View style={{ marginTop: 14, gap: 8 }}>
            {history.map((row) => (
              <View key={row.id} style={styles.historyRow}>
                <TicketThumb src={row.image} size={42} radius={12} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.rowEvent} numberOfLines={1}>
                    {row.event}
                  </Text>
                  <Text style={styles.rowMeta}>
                    {row.quantity} ticket{row.quantity === 1 ? "" : "s"}
                    {row.at ? ` · ${row.at.toLocaleDateString(undefined, { day: "numeric", month: "short" })}` : ""}
                    {!phone ? ` · ${METHOD_LABEL[row.method] ?? (row.method || "—")}` : ""}
                  </Text>
                </View>
                <View style={{ alignItems: "flex-end", gap: 5 }}>
                  <Text style={styles.rowAmount}>{formatPrice(row.amount, row.currency)}</Text>
                  <StatusPill status={row.status} />
                </View>
              </View>
            ))}
          </View>
        )}
      </View>

      {/* Quick actions */}
      <View style={styles.quickSection}>
        <Text style={styles.quickTitle}>Quick actions</Text>
        <View style={styles.quickGrid}>
          {content.actions.map((action, index) => {
            const primary = index === 0;
            return (
              <Pressable
                key={action.slug}
                accessibilityRole="button"
                accessibilityLabel={action.title}
                onPress={() => onNavigate(action.slug)}
                style={[
                  styles.quickCard,
                  !desktop && styles.quickCardHalf,
                  primary && styles.quickCardPrimary,
                ]}
              >
                <View style={[styles.quickIcon, primary && styles.quickIconPrimary]}>
                  <NavIcon slug={action.slug} size={16} color={primary ? ws.navy950 : ws.gold300} />
                </View>
                <Text
                  numberOfLines={2}
                  style={[styles.quickText, primary && styles.quickTextPrimary]}
                >
                  {action.title}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  headerRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
    gap: 12,
    flexWrap: "wrap",
  },
  h1: { color: ws.ink, fontSize: 30, fontWeight: "700", letterSpacing: -0.6 },
  tagline: { color: ws.navy200, fontSize: 14, marginTop: 6, maxWidth: 620, lineHeight: 20 },
  factRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 12 },
  factPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderRadius: ws.radiusFull,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: ws.glassBorderSoft,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  factLabel: { color: ws.navy300, fontSize: 11 },
  factValue: { color: ws.ink, fontSize: 11, fontWeight: "700" },
  headerActions: { flexDirection: "row", alignItems: "center", gap: 10 },
  refreshing: { color: ws.navy300, fontSize: 11 },
  refreshBtn: {
    borderRadius: ws.radiusFull,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: ws.glassBorderSoft,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  refreshText: { color: ws.ink, fontSize: 11, fontWeight: "700" },

  errorBanner: {
    backgroundColor: ws.errorSurface,
    borderRadius: ws.radiusLg,
    paddingHorizontal: 16,
    paddingVertical: 12,
    color: "#b3261e",
    fontSize: 13,
  },
  setupBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderRadius: ws.radiusLg,
    backgroundColor: ws.glass,
    borderWidth: 1,
    borderColor: ws.glassBorderSoft,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  setupIcon: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: "rgba(204,159,47,0.14)",
    alignItems: "center",
    justifyContent: "center",
  },
  setupText: { color: ws.ink, fontSize: 13, flex: 1, lineHeight: 18 },
  setupCta: { color: ws.gold300, fontSize: 12, fontWeight: "700" },

  glassPanel: {
    backgroundColor: ws.glass,
    borderWidth: 1,
    borderColor: ws.glassBorderSoft,
    borderRadius: ws.radiusXl,
    overflow: "hidden",
    shadowColor: "#0d2138",
    shadowOpacity: 0.08,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 10 },
    elevation: 3,
  },
  panelTitle: { color: ws.ink, fontSize: 13, fontWeight: "600" },
  metricToggle: {
    flexDirection: "row",
    backgroundColor: "#f1f4f9",
    borderRadius: ws.radiusFull,
    padding: 2,
  },
  metricBtn: { borderRadius: ws.radiusFull, paddingHorizontal: 11, paddingVertical: 5 },
  metricText: { color: ws.ink, fontSize: 11, fontWeight: "700" },
  chartNote: { color: ws.navy300, fontSize: 11, textAlign: "center", marginTop: 4 },
  latestAmount: { color: ws.gold300, fontSize: 27, fontWeight: "700", marginTop: 12, letterSpacing: -0.6 },
  latestMeta: { color: ws.navy200, fontSize: 11, marginTop: 5, lineHeight: 16 },
  financeIcon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: "#f8fafc",
    alignItems: "center",
    justifyContent: "center",
  },
  totalRevenue: { color: ws.ink, fontSize: 13, fontWeight: "700" },
  totalLabel: { color: ws.navy300, fontSize: 10, marginTop: 2 },
  latestThumb: { justifyContent: "center" },

  historyHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" },
  historyTitle: { color: ws.ink, fontSize: 15, fontWeight: "600" },
  sortBtn: {
    borderRadius: 12,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: ws.glassBorderSoft,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  sortText: { color: ws.ink, fontSize: 12 },
  viewAll: { color: ws.gold300, fontSize: 12, fontWeight: "700" },
  emptyHistory: {
    backgroundColor: "#f8fafc",
    borderRadius: ws.radiusLg,
    paddingVertical: 30,
    paddingHorizontal: 16,
    marginTop: 14,
  },
  emptyHistoryText: { color: ws.navy200, fontSize: 13, textAlign: "center" },
  historyRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: ws.glassBorderSoft,
    borderRadius: ws.radiusLg,
    padding: 10,
  },
  rowEvent: { color: ws.ink, fontSize: 13, fontWeight: "600" },
  rowMeta: { color: ws.navy200, fontSize: 11, marginTop: 3 },
  rowAmount: { color: ws.ink, fontSize: 13, fontWeight: "700" },

  quickSection: { gap: 10 },
  quickTitle: {
    color: ws.navy300,
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 0.7,
    textTransform: "uppercase",
    paddingHorizontal: 2,
  },
  quickGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  quickCard: {
    flexGrow: 1,
    flexBasis: "20%",
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minHeight: 58,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: ws.radiusMd,
    borderWidth: 1,
    borderColor: ws.glassBorderSoft,
    backgroundColor: "#ffffff",
  },
  quickCardHalf: { flexBasis: "44%" },
  quickCardPrimary: { backgroundColor: ws.gold500, borderColor: ws.gold500 },
  quickIcon: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(204,159,47,0.14)",
  },
  quickIconPrimary: { backgroundColor: "rgba(4,32,69,0.12)" },
  quickText: { color: ws.ink, fontSize: 12, fontWeight: "600", flexShrink: 1 },
  quickTextPrimary: { color: ws.navy950, fontWeight: "700" },
});
