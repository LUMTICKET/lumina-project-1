import { LinearGradient } from "expo-linear-gradient";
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
import { Dot, Pill, StatusPill } from "./ui";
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
      { slug: "schedules", title: "Schedules & fleet", body: "Departures, vehicles and seat-hold rules." },
      { slug: "trips/new", title: "Publish a trip", body: "List a new departure with seat classes and pricing." },
      { slug: "bookings", title: "Bookings", body: "Process bookings and cancellations." },
      { slug: "scanning", title: "Ticket scanning", body: "Validate boarding passes, online or offline." },
    ],
    finalStep: { slug: "trips/new", title: "Publish your first trip", body: "Add a route, departure time and seat classes." },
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

interface TicketSlide {
  id: string;
  title: string;
  meta: string;
  image: string | null;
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
    image: null,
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
  image: null,
  sold: 412,
  remaining: 588,
  capacity: 1000,
  revenue: 12360000,
  currency: "MWK",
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
  const wide = width >= 1200;
  const phone = width < 640;

  const { role, token, user, profile, profileError, reloadProfile, refresh } = session;
  const config = ROLES[role];
  const content = OVERVIEW[role];
  const firstName = user?.name?.split(" ")[0];
  const businessName = profile?.businessName ?? user?.businessName ?? null;
  const ventureType = ventureLabel(user);
  const live = Boolean(profile);

  const data = useDashboardData(token, profile?.id ?? null);
  const [slideIndex, setSlideIndex] = useState(0);
  const [metric, setMetric] = useState<"tickets" | "revenue">("tickets");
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
        image: posterSrc(event?.image),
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

    const now = Date.now();
    const ordered = [...data.events].sort((a, b) => {
      const ta = new Date(a.startsAt).getTime();
      const tb = new Date(b.startsAt).getTime();
      const ua = ta >= now ? 0 : 1;
      const ub = tb >= now ? 0 : 1;
      return ua - ub || ta - tb;
    });

    const mapped: TicketSlide[] = ordered.map((event) => {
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
        image: posterSrc(event.image),
        sold,
        remaining,
        capacity,
        revenue: stat.revenue,
        currency: firstCurrency,
      };
    });

    return { sales: rows, slides: mapped.length ? mapped : [SAMPLE_SLIDE], currency: cur };
  }, [live, data]);

  const slide = slides.length ? slides[slideIndex % slides.length] : SAMPLE_SLIDE;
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

  const pct = slide?.capacity ? Math.round((slide.sold / slide.capacity) * 100) : null;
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

      {/* Hero + analytics */}
      <View style={{ flexDirection: wide ? "row" : "column", gap: 18 }}>
        <View style={[styles.glassPanel, { flex: wide ? 1.55 : undefined, minHeight: phone ? 360 : 430 }]}>
          {slide?.image ? (
            <Image
              source={{ uri: slide.image }}
              style={[StyleSheet.absoluteFill, wide ? { left: "38%" } : undefined]}
              resizeMode="cover"
            />
          ) : (
            <View style={styles.ticketArt} pointerEvents="none">
              <NavIcon slug="events" size={90} color="rgba(204,159,47,0.18)" />
            </View>
          )}
          <LinearGradient
            colors={["rgba(255,255,255,1)", "#ffffff", "rgba(255,255,255,0.35)"]}
            start={{ x: 0, y: 0.5 }}
            end={{ x: 1, y: 0.5 }}
            style={StyleSheet.absoluteFill}
          />
          <LinearGradient
            colors={["rgba(255,255,255,0.9)", "transparent"]}
            start={{ x: 0, y: 1 }}
            end={{ x: 0, y: 0 }}
            style={styles.heroBottomFade}
          />

          <View
            style={[
              styles.heroBody,
              { paddingBottom: phone ? 18 : 150, justifyContent: phone ? "flex-end" : "center" },
            ]}
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Dot tone="gold" />
              <Text style={styles.heroKicker}>{slide ? "Current ticket" : "No tickets yet"}</Text>
            </View>
            <Text style={[styles.heroTitle, phone && styles.heroTitleSmall]}>
              {slide ? slide.title : "Publish your first listing"}
            </Text>
            <Text style={styles.heroMeta}>
              {slide ? slide.meta : "Once you publish a ticket, its sales and remaining stock show up here."}
            </Text>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10, marginTop: 22, flexWrap: "wrap" }}>
              <Pressable
                onPress={() => onNavigate(slide && live ? eventsSlug : content.finalStep?.slug ?? "")}
                style={styles.heroCta}
              >
                <Text style={styles.heroCtaText}>
                  {slide && live ? "Manage listing" : content.finalStep?.title ?? "Get started"}
                </Text>
              </Pressable>
              {pct !== null && (
                <View style={styles.heroBadge}>
                  <Text style={styles.heroBadgeText}>{pct}% sold</Text>
                </View>
              )}
            </View>
          </View>

          <View style={[styles.statsStrip, phone && styles.statsStripStatic]}>
            <View style={styles.statGrid}>
              {[
                { label: "Bought", value: slide ? slide.sold.toLocaleString() : "0", tone: "gold" as const },
                {
                  label: "Remaining",
                  value: slide?.remaining != null ? slide.remaining.toLocaleString() : "—",
                  tone: "blue" as const,
                },
                {
                  label: "Revenue",
                  value: slide ? formatCompactMoney(slide.revenue, slide.currency) : "—",
                  tone: "green" as const,
                },
                {
                  label: "Capacity",
                  value: slide?.capacity != null ? slide.capacity.toLocaleString() : "—",
                  tone: "gold" as const,
                },
              ].map((item) => (
                <View key={item.label} style={styles.statCell}>
                  <Text style={[styles.statNumber, phone && styles.statNumberSmall]}>{item.value}</Text>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 8 }}>
                    <Dot tone={item.tone} />
                    <Text style={styles.statLabel}>{item.label}</Text>
                  </View>
                </View>
              ))}
            </View>
            {slides.length > 1 && (
              <Pressable
                onPress={() => setSlideIndex((i) => (i + 1) % slides.length)}
                style={styles.nextBtn}
                accessibilityLabel="Show next ticket"
              >
                <Text style={{ color: ws.onGold, fontSize: 18, fontWeight: "700" }}>›</Text>
              </Pressable>
            )}
          </View>
        </View>

        <View style={{ flex: wide ? 1 : undefined, gap: 18 }}>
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

          <View style={[styles.glassPanel, { padding: 18, flexDirection: "row", gap: 14, flex: 1 }]}>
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
                <TicketThumb src={latest?.image ?? slide?.image ?? null} size={110} radius={18} />
              </View>
            )}
          </View>
        </View>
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

      {/* Quick access */}
      <View style={styles.quickWrap}>
        {content.actions.map((action, index) => (
          <Pressable
            key={action.slug}
            onPress={() => onNavigate(action.slug)}
            style={[
              styles.quickPill,
              !desktop && index === 0 && { backgroundColor: ws.gold500, borderColor: ws.gold500 },
            ]}
          >
            <NavIcon
              slug={action.slug}
              size={15}
              color={!desktop && index === 0 ? ws.navy950 : ws.gold300}
            />
            <Text
              style={[
                styles.quickText,
                !desktop && index === 0 && { color: ws.navy950 },
              ]}
            >
              {action.title}
            </Text>
          </Pressable>
        ))}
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
  ticketArt: {
    position: "absolute",
    right: 10,
    top: 0,
    bottom: 0,
    width: "55%",
    alignItems: "center",
    justifyContent: "center",
  },
  heroBottomFade: { position: "absolute", left: 0, right: 0, bottom: 0, height: "55%" },
  heroBody: { paddingHorizontal: 22, paddingTop: 26, justifyContent: "center", flex: 1 },
  heroKicker: { color: ws.gold300, fontSize: 11, fontWeight: "600" },
  heroTitle: { color: ws.ink, fontSize: 28, fontWeight: "700", letterSpacing: -0.8, marginTop: 10, maxWidth: 430, lineHeight: 32 },
  heroTitleSmall: { fontSize: 23, lineHeight: 28 },
  heroMeta: { color: ws.navy200, fontSize: 13, marginTop: 10, maxWidth: 360, lineHeight: 19 },
  heroCta: {
    height: 44,
    borderRadius: 12,
    backgroundColor: ws.navy950,
    paddingHorizontal: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  heroCtaText: { color: ws.white, fontSize: 13, fontWeight: "700" },
  heroBadge: {
    borderRadius: ws.radiusFull,
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: ws.glassBorderSoft,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  heroBadgeText: { color: ws.ink, fontSize: 11, fontWeight: "600" },
  statsStrip: {
    position: "absolute",
    left: 14,
    right: 14,
    bottom: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: ws.glassBorder,
    borderRadius: 22,
    paddingHorizontal: 18,
    paddingVertical: 16,
  },
  statsStripStatic: {
    position: "relative",
    left: 0,
    right: 0,
    bottom: 0,
    marginHorizontal: 14,
    marginBottom: 14,
  },
  statGrid: { flexDirection: "row", flexWrap: "wrap", flex: 1, rowGap: 14 },
  statCell: { width: "50%", minWidth: 88 },
  statNumber: { color: ws.ink, fontSize: 22, fontWeight: "700", letterSpacing: -0.5 },
  statNumberSmall: { fontSize: 18 },
  statLabel: { color: ws.navy200, fontSize: 11 },
  nextBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: ws.gold500,
    alignItems: "center",
    justifyContent: "center",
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

  quickWrap: { flexDirection: "row", flexWrap: "wrap", gap: 8, paddingHorizontal: 2 },
  quickPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    borderRadius: ws.radiusFull,
    borderWidth: 1,
    borderColor: ws.glassBorderSoft,
    backgroundColor: "#ffffff",
    paddingLeft: 12,
    paddingRight: 15,
    paddingVertical: 8,
  },
  quickText: { color: ws.ink, fontSize: 11, fontWeight: "600" },
});
