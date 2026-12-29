import { useEffect, useMemo, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Text } from "./AppText";
import type { WorkspaceSession } from "../../hooks/useWorkspaceSession";
import {
  listCommissionInvoices,
  listPayouts,
  type CommissionInvoice,
  type PayoutRow,
} from "../../lib/api";
import { formatPrice, formatShortDate } from "../../lib/format";
import {
  buildRevenueSummary,
  reconcileBookings,
  type RevenueRow,
} from "../../lib/operations";
import { useDashboardData } from "../../lib/useDashboardData";
import { EmptyNote, PageHeader, Pill, StatCard } from "./ui";
import { useOperationsData } from "./OperationsPanels";
import { useTransportData } from "./TransportPanels";
import { ws } from "./theme";
import { SkeletonList, SkeletonStats, useSkeletonOnce } from "./Skeleton";

type Tab = "revenue" | "payments" | "refunds" | "reconciliation";

const TABS: { id: Tab; label: string }[] = [
  { id: "revenue", label: "Revenue" },
  { id: "payments", label: "Transactions" },
  { id: "refunds", label: "Refunds & payouts" },
  { id: "reconciliation", label: "Reconciliation" },
];

function paymentStatusTone(status?: string): "success" | "error" | "gold" {
  return status === "succeeded" || status === "paid" ? "success" : status === "failed" || status === "reversed" ? "error" : "gold";
}

/** Money page: revenue, provider money in, refunds, payouts and reconciliation. Bus operators see trips/buses/routes; event organisers see events and ticket sales. */
export function RevenueOperationsPanel({ session }: { session: WorkspaceSession }) {
  const isBus = session.role === "bus-operator";
  const operations = useOperationsData(session);
  const transport = useTransportData(session);
  const paymentsData = useDashboardData(session.token, session.profile?.id ?? null);
  const [tab, setTab] = useState<Tab>("revenue");
  const [payouts, setPayouts] = useState<PayoutRow[]>([]);
  const [invoices, setInvoices] = useState<CommissionInvoice[]>([]);
  const [owed, setOwed] = useState(0);
  const [moneyLoading, setMoneyLoading] = useState(Boolean(session.profile));
  const showMoneyLoading = useSkeletonOnce(moneyLoading);

  useEffect(() => {
    if (!session.profile) { setMoneyLoading(false); return; }
    let alive = true;
    Promise.all([listPayouts().catch(() => []), listCommissionInvoices().catch(() => null)])
      .then(([nextPayouts, invoiceResult]) => {
        if (!alive) return;
        setPayouts(nextPayouts);
        if (invoiceResult) {
          setInvoices(invoiceResult.invoices);
          setOwed(invoiceResult.totalOwed);
        }
      })
      .catch(() => undefined)
      .finally(() => { if (alive) setMoneyLoading(false); });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session.profile?.id]);

  const summary = useMemo(
    () =>
      buildRevenueSummary({
        bookings: operations.bookings,
        schedules: transport.schedules,
        buses: transport.buses,
        routes: transport.routes,
      }),
    [operations.bookings, transport.schedules, transport.buses, transport.routes],
  );

  const payments = paymentsData.payments;
  const currency = summary.totals.currency;
  const reconciliation = useMemo(
    () => reconcileBookings(operations.bookings, payments),
    [operations.bookings, payments],
  );
  const mismatch = reconciliation.filter((row) => row.status !== "matched" && row.status !== "unpaid");
  const unpaid = reconciliation.filter((row) => row.status === "unpaid");
  const refundTotal = operations.refunds
    .filter((refund) => refund.status !== "failed")
    .reduce((total, refund) => total + Number(refund.amount || 0), 0);

  return (
    <View style={{ gap: 16 }}>
      <PageHeader
        title="Revenue & reconciliation"
        description={
          isBus
            ? "Money per trip, bus and route. Refunds, payouts, platform fees and payment matching."
            : "Money from ticket sales for your events. Refunds, payouts, platform fees and payment matching."
        }
        action={<Pill label="Operations" tone="gold" />}
      />

      {operations.loading || transport.loading || paymentsData.loading || showMoneyLoading ? <SkeletonStats /> : null}
      {!(operations.loading || transport.loading || paymentsData.loading || showMoneyLoading) ? (
      <View style={styles.statsRow}>
        <StatCard label="Revenue" value={formatPrice(summary.totals.gross, currency)} featured />
        <StatCard label="Refunds" value={formatPrice(summary.totals.refunds + refundTotal, currency)} />
        <StatCard label="Net" value={formatPrice(summary.totals.net - refundTotal, currency)} />
        <StatCard
          label="Unmatched payments"
          value={String(mismatch.length)}
          warning={mismatch.length > 0}
          hint={isBus ? `${unpaid.length} unpaid booking${unpaid.length === 1 ? "" : "s"}` : `${unpaid.length} unpaid order${unpaid.length === 1 ? "" : "s"}`}
        />
      </View>
      ) : null}

      <View style={styles.tabs}>
        {TABS.map((item) => {
          const active = tab === item.id;
          return (
            <Pressable
              key={item.id}
              onPress={() => setTab(item.id)}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              style={[styles.tab, active && styles.tabActive]}
            >
              <Text style={[styles.tabText, active && styles.tabTextActive]}>{item.label}</Text>
            </Pressable>
          );
        })}
      </View>

      {operations.errors.bookings ? <EmptyNote>{operations.errors.bookings}</EmptyNote> : null}

      {tab === "revenue" ? (
        <>
          {isBus ? (
            <>
              <RevenueTable title="Revenue per trip" rows={summary.perTrip} empty="No trip revenue yet." currency={currency} />
              <RevenueTable title="Revenue per bus" rows={summary.perBus} empty="No bus revenue yet." currency={currency} />
              <RevenueTable title="Revenue per route" rows={summary.perRoute} empty="No route revenue yet." currency={currency} />
            </>
          ) : (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Ticket sales revenue</Text>
              <Text style={styles.cardSub}>Confirmed ticket sales for your events. Only successful payments count{payments.length ? "." : " — nothing has been sold yet."}</Text>
              <View style={styles.factRow}>
                <Fact label="Ticket sales" value={`${payments.filter((p) => p.status === "succeeded").length} paid`} />
                <Fact label="Events" value={String(paymentsData.events.length)} />
                <Fact label="Paid in" value={formatPrice(payments.filter((p) => p.status === "succeeded").reduce((t, p) => t + Number(p.amount || 0), 0), currency)} />
              </View>
              {!paymentsData.loading && payments.length === 0 ? <EmptyNote>{"No ticket sales yet. Sales will appear here after customers buy tickets for your events."}</EmptyNote> : null}
            </View>
          )}
        </>
      ) : null}

      {tab === "payments" ? (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Payment provider transactions</Text>
          <Text style={styles.cardSub}>{payments.length} transaction{payments.length === 1 ? "" : "s"} from PayChangu.</Text>
          { paymentsData.loading ? <SkeletonList /> : null }
          {paymentsData.errors.payments ? <Text style={styles.error}>{paymentsData.errors.payments}</Text> : null}
          {!paymentsData.loading && payments.length === 0 ? <EmptyNote>{"No payment transaction yet."}</EmptyNote> : null}
          <View style={{ gap: 8, marginTop: 10 }}>
            {payments.map((payment) => (
              <View key={String(payment.id)} style={styles.row}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.rowTitle}>{payment.paymentType || "Payment"}</Text>
                  <Text style={styles.rowMeta}>
                    {payment.method || "—"} · {formatShortDate(payment.paidAt)} · {String(payment.id)}
                  </Text>
                </View>
                <View style={{ alignItems: "flex-end", gap: 5 }}>
                  <Text style={styles.rowAmount}>{formatPrice(Number(payment.amount || 0), payment.currency ?? currency)}</Text>
                  <Pill label={payment.status ?? "pending"} tone={paymentStatusTone(payment.status)} />
                </View>
              </View>
            ))}
          </View>
        </View>
      ) : null}

      {tab === "refunds" ? (
        <>
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Refunds</Text>
            <Text style={styles.cardSub}>{formatPrice(refundTotal, currency)} refunded to customers.</Text>
            {!operations.loading && operations.refunds.length === 0 ? <EmptyNote>{isBus ? "No refund recorded yet." : "No refund recorded yet. Refunds for cancelled tickets will appear here."}</EmptyNote> : null}
            <View style={{ gap: 8, marginTop: 10 }}>
              {operations.refunds.map((refund) => (
                <View key={String(refund.id)} style={styles.row}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={styles.rowTitle}>{refund.reference}</Text>
                    <Text style={styles.rowMeta}>
                      {refund.reason || "Cancelled booking"} · {formatShortDate(refund.requestedAt)}
                    </Text>
                  </View>
                  <View style={{ alignItems: "flex-end", gap: 5 }}>
                    <Text style={styles.rowAmount}>{formatPrice(Number(refund.amount || 0), refund.currency)}</Text>
                    <Pill label={refund.status} tone={paymentStatusTone(refund.status)} />
                  </View>
                </View>
              ))}
            </View>
          </View>

          <View style={styles.card}>
            <Text style={styles.cardTitle}>Company payouts</Text>
            <Text style={styles.cardSub}>Money paid out to your business account.</Text>
            {!moneyLoading && payouts.length === 0 ? <EmptyNote>{isBus ? "No payout yet." : "No payout yet. Money from ticket sales will be paid out here after reconciliation."}</EmptyNote> : null}
            <View style={{ gap: 8, marginTop: 10 }}>
              {payouts.map((payout) => (
                <View key={payout.id} style={styles.row}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={styles.rowTitle}>{formatPrice(payout.netAmount, payout.currency)} net</Text>
                    <Text style={styles.rowMeta}>
                      Gross {formatPrice(payout.grossAmount, payout.currency)} · commission{" "}
                      {formatPrice(payout.commissionAmount, payout.currency)} · {formatShortDate(payout.createdAt)}
                    </Text>
                  </View>
                  <Pill label={payout.status} tone={paymentStatusTone(payout.status)} />
                </View>
              ))}
            </View>
          </View>

          <View style={styles.card}>
            <Text style={styles.cardTitle}>Platform fees & commission</Text>
            <Text style={styles.cardSub}>Publishing fees and the commission owed to Lumticket.</Text>
            <View style={styles.factRow}>
              <Fact label="Commission rate" value={`${invoices[0] ? Number(invoices[0].commissionRate) : "—"}%`} />
              <Fact label="Commission owed" value={formatPrice(owed, currency)} />
              <Fact label="Invoices" value={String(invoices.length)} />
            </View>
            <View style={{ gap: 8, marginTop: 10 }}>
              {invoices.map((invoice) => (
                <View key={invoice.id} style={styles.row}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={styles.rowTitle}>{invoice.invoiceNumber}</Text>
                    <Text style={styles.rowMeta}>
                      {formatShortDate(invoice.periodStart)} – {formatShortDate(invoice.periodEnd)} ·{" "}
                      {(invoice.lines ?? []).length} sale{(invoice.lines ?? []).length === 1 ? "" : "s"}
                    </Text>
                  </View>
                  <View style={{ alignItems: "flex-end", gap: 5 }}>
                    <Text style={styles.rowAmount}>{formatPrice(invoice.amount, invoice.currency)}</Text>
                    <Pill label={invoice.status} tone={invoice.status === "paid" ? "success" : "gold"} />
                  </View>
                </View>
              ))}
            </View>
          </View>
        </>
      ) : null}

      {tab === "reconciliation" ? (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>{isBus ? "Booking vs payment reconciliation" : "Order vs payment reconciliation"}</Text>
          <Text style={styles.cardSub}>
            {reconciliation.length} {isBus ? "booking" : "order"}{reconciliation.length === 1 ? "" : "s"} checked · {mismatch.length} with a
            difference · {unpaid.length} unpaid.
          </Text>
          {!operations.loading && !paymentsData.loading && reconciliation.length === 0 ? <EmptyNote>{isBus ? "No booking to reconcile yet." : "No payment to reconcile yet. When customers buy tickets, their payments will be checked here."}</EmptyNote> : null}
          <View style={{ gap: 8, marginTop: 10 }}>
            {reconciliation.map((row) => (
              <View key={String(row.bookingId)} style={styles.row}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.rowTitle}>{row.reference}</Text>
                  <Text style={styles.rowMeta}>
                    Booked {formatPrice(row.bookingAmount, currency)} · received {formatPrice(row.paid, currency)}
                  </Text>
                </View>
                <View style={{ alignItems: "flex-end", gap: 5 }}>
                  <Text style={[styles.rowAmount, row.difference !== 0 && { color: ws.warning }]}>
                    {row.difference === 0 ? "—" : formatPrice(row.difference, currency)}
                  </Text>
                  <Pill
                    label={
                      row.status === "matched"
                        ? "Matched"
                        : row.status === "short"
                          ? "Short"
                          : row.status === "over"
                            ? "Over"
                            : "Unpaid"
                    }
                    tone={row.status === "matched" ? "success" : row.status === "unpaid" ? "neutral" : "error"}
                  />
                </View>
              </View>
            ))}
          </View>
        </View>
      ) : null}
    </View>
  );
}

function RevenueTable({
  title,
  rows,
  empty,
  currency,
}: {
  title: string;
  rows: RevenueRow[];
  empty: string;
  currency: string;
}) {
  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>{title}</Text>
      {rows.length === 0 ? <EmptyNote>{empty}</EmptyNote> : null}
      <View style={{ gap: 8, marginTop: 10 }}>
        {rows.map((row) => (
          <View key={row.key} style={styles.row}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.rowTitle}>{row.label}</Text>
              <Text style={styles.rowMeta}>
                {row.bookings} booking{row.bookings === 1 ? "" : "s"} · {row.passengers} passenger
                {row.passengers === 1 ? "" : "s"} · {row.trips} trip{row.trips === 1 ? "" : "s"}
                {row.refunds ? ` · ${formatPrice(row.refunds, row.currency || currency)} refunded` : ""}
              </Text>
            </View>
            <View style={{ alignItems: "flex-end", gap: 4 }}>
              <Text style={styles.rowAmount}>{formatPrice(row.net, row.currency || currency)}</Text>
              <Text style={styles.rowMeta}>gross {formatPrice(row.gross, row.currency || currency)}</Text>
            </View>
          </View>
        ))}
      </View>
    </View>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.fact}>
      <Text style={styles.factLabel}>{label}</Text>
      <Text style={styles.factValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  statsRow: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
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
  tab: { flexGrow: 1, flexBasis: 120, borderRadius: ws.radiusMd, paddingHorizontal: 12, paddingVertical: 10 },
  tabActive: { backgroundColor: ws.gold100, borderWidth: 1, borderColor: "rgba(204,159,47,0.45)" },
  tabText: { color: ws.navy200, fontSize: 12, fontWeight: "600", textAlign: "center" },
  tabTextActive: { color: ws.ink, fontWeight: "700" },
  card: {
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: ws.glassBorderSoft,
    borderRadius: ws.radiusXl,
    padding: 18,
  },
  cardTitle: { color: ws.ink, fontSize: 15, fontWeight: "700" },
  cardSub: { color: ws.inkMuted, fontSize: 12, marginTop: 4, lineHeight: 17 },
  muted: { color: ws.inkMuted, fontSize: 12, marginTop: 8 },
  error: { color: ws.error, fontSize: 12, marginTop: 8 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: "#f8fafc",
    borderRadius: ws.radiusMd,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  rowTitle: { color: ws.ink, fontSize: 13, fontWeight: "600" },
  rowMeta: { color: ws.navy300, fontSize: 11, marginTop: 3 },
  rowAmount: { color: ws.ink, fontSize: 13, fontWeight: "700" },
  factRow: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 12 },
  fact: { flexGrow: 1, flexBasis: 100 },
  factLabel: { color: ws.navy300, fontSize: 10, fontWeight: "600" },
  factValue: { color: ws.ink, fontSize: 13, fontWeight: "700", marginTop: 2 },
});
