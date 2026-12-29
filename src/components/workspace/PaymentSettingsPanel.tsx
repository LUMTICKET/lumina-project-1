import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, TextInput, View } from "react-native";
import { Text } from "./AppText";
import type { WorkspaceSession } from "../../hooks/useWorkspaceSession";
import {
  disconnectMerchantAccount,
  getMerchantSettings,
  issueCommissionInvoice,
  listCommissionInvoices,
  payCommissionInvoice,
  saveMerchantSettings,
  waitForCommissionPayment,
  type CommissionInvoice,
  type CommissionInvoiceList,
  type MerchantSettings,
} from "../../lib/api";
import { formatPrice, formatShortDate } from "../../lib/format";
import { EmptyNote, PageHeader, Pill, StatCard } from "./ui";
import { METHOD_LABEL, ws } from "./theme";

function invoiceTone(status: string): "gold" | "success" | "neutral" | "error" {
  return status === "paid" ? "success" : status === "sent" ? "gold" : status === "void" ? "error" : "neutral";
}

function invoiceLabel(status: string) {
  return status === "paid" ? "Successful" : status === "sent" ? "Due" : status === "void" ? "Reversed" : "Outstanding";
}

function maskPhone(value?: string | null) {
  if (!value) return "Not saved";
  const digits = value.replace(/\D/g, "");
  return digits.length >= 4 ? `••••${digits.slice(-4)}` : value;
}

type Focus = "payments" | "commission" | "all";
type PayStage = "idle" | "confirm" | "processing" | "done" | "failed";

/**
 * Business money pages, following the Lumticket provider design:
 *   - Payments  (ProvPayments + ProvGateway): connect the business's own PayChangu account.
 *   - Commission (ProvCommission + ProvSettle + ProvSettleDetails):
 *     commission owed on business-collected sales, invoices and settlement by push payment.
 *
 * The payment logic is unchanged: ticket buyers pay the business merchant account,
 * Lumticket records commission and invoices it, and the business settles the invoice
 * with a push payment to the platform account in the API .env.
 */
export function PaymentSettingsPanel({
  session,
  focus = "all",
  onNavigate,
}: {
  session: WorkspaceSession;
  focus?: Focus;
  onNavigate?: (slug: string) => void;
}) {
  const { profile } = session;
  const [settings, setSettings] = useState<MerchantSettings | null>(null);
  const [commission, setCommission] = useState<CommissionInvoiceList | null>(null);
  const [loading, setLoading] = useState(Boolean(profile));
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  /* Gateway form (ProvGateway) */
  const [showGateway, setShowGateway] = useState(false);
  const [secretKey, setSecretKey] = useState("");
  const [webhookSecret, setWebhookSecret] = useState("");
  const [accountName, setAccountName] = useState("");
  const [mobileNumber, setMobileNumber] = useState("");
  const [operator, setOperator] = useState<"tnm" | "airtel">("tnm");
  const [saving, setSaving] = useState(false);

  /* Settlement details form (ProvSettleDetails) */
  const [showSettlementDetails, setShowSettlementDetails] = useState(false);
  const [settlementName, setSettlementName] = useState("");
  const [settlementPhone, setSettlementPhone] = useState("");
  const [settlementOperator, setSettlementOperator] = useState<"tnm" | "airtel">("tnm");
  const [savingDetails, setSavingDetails] = useState(false);

  /* Settle commission (ProvSettle / ProvSettleStatus) */
  const [payingId, setPayingId] = useState<number | null>(null);
  const [payMethod, setPayMethod] = useState<"tnm" | "airtel">("tnm");
  const [payPhone, setPayPhone] = useState("");
  const [payBusy, setPayBusy] = useState(false);
  const [payStatus, setPayStatus] = useState("");
  const [stage, setStage] = useState<PayStage>("idle");
  const [issuing, setIssuing] = useState(false);

  const load = useCallback(async () => {
    if (!profile) return;
    setError("");
    try {
      const [nextSettings, nextCommission] = await Promise.all([
        getMerchantSettings(),
        listCommissionInvoices(),
      ]);
      setSettings(nextSettings);
      setCommission(nextCommission);
      setAccountName((current) => current || nextSettings.businessName || profile.businessName || "");
      setMobileNumber((current) => current || nextSettings.mobileMoneyNumber || "");
      if (nextSettings.mobileMoneyOperator) setOperator(nextSettings.mobileMoneyOperator);
      setSettlementName((current) => current || nextSettings.accountName || nextSettings.businessName || profile.businessName || "");
      setSettlementPhone((current) => current || nextSettings.mobileMoneyNumber || "");
      if (nextSettings.mobileMoneyOperator) setSettlementOperator(nextSettings.mobileMoneyOperator);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load your payment settings.");
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile?.id]);

  useEffect(() => {
    void load();
  }, [load]);

  async function saveGateway() {
    setError("");
    setNotice("");
    setSaving(true);
    try {
      const next = await saveMerchantSettings({
        ...(secretKey.trim() ? { secretKey: secretKey.trim() } : {}),
        ...(webhookSecret.trim() ? { webhookSecret: webhookSecret.trim() } : {}),
        ...(accountName.trim() ? { accountName: accountName.trim() } : {}),
        ...(mobileNumber.trim() ? { mobileMoneyNumber: mobileNumber.trim() } : {}),
        mobileMoneyOperator: operator,
      });
      setSettings(next);
      setSecretKey("");
      setWebhookSecret("");
      setShowGateway(false);
      setNotice(
        next.ownAccountReady
          ? "Saved and tested. Ticket buyers now pay into your own merchant account."
          : "Saved. Add and check your PayChangu secret key to receive ticket money directly.",
      );
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save your payment settings.");
    } finally {
      setSaving(false);
    }
  }

  async function disconnect() {
    setError("");
    setNotice("");
    setSaving(true);
    try {
      const next = await disconnectMerchantAccount();
      setSettings(next);
      setSecretKey("");
      setShowGateway(false);
      setNotice("Disconnected. Ticket money goes through Lumticket and is paid out to you, minus commission.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not disconnect the account.");
    } finally {
      setSaving(false);
    }
  }

  async function saveSettlementDetails() {
    setError("");
    setNotice("");
    setSavingDetails(true);
    try {
      const next = await saveMerchantSettings({
        ...(settlementName.trim() ? { accountName: settlementName.trim() } : {}),
        ...(settlementPhone.trim() ? { mobileMoneyNumber: settlementPhone.trim() } : {}),
        mobileMoneyOperator: settlementOperator,
      });
      setSettings(next);
      setShowSettlementDetails(false);
      setNotice("Settlement details saved. We reuse them when you settle commission.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save your settlement details.");
    } finally {
      setSavingDetails(false);
    }
  }

  async function issue() {
    setError("");
    setNotice("");
    setIssuing(true);
    try {
      await issueCommissionInvoice();
      setNotice("Invoice issued and emailed. Settle it below by mobile money.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not issue the invoice.");
    } finally {
      setIssuing(false);
    }
  }

  function openSettle(invoice: CommissionInvoice) {
    setPayingId(invoice.id);
    setStage("confirm");
    setPayStatus("");
    setPayMethod(operator);
    setPayPhone(mobileNumber || "");
    setError("");
    setNotice("");
  }

  function closeSettle() {
    if (payBusy) return;
    setPayingId(null);
    setStage("idle");
    setPayStatus("");
  }

  async function pay(invoice: CommissionInvoice) {
    setPayBusy(true);
    setStage("processing");
    setPayStatus("Contacting your mobile money provider…");
    setError("");
    try {
      const payment = await payCommissionInvoice(invoice.id, {
        method: payMethod,
        phone: payPhone || undefined,
      });
      if (payment.checkoutUrl) {
        setPayStatus("Finish the payment on the PayChangu page, then come back to this screen.");
        setStage("confirm");
        return;
      }
      setPayStatus("Approve the push payment on your phone. This page updates when the result is confirmed.");
      const result = await waitForCommissionPayment(invoice.id, payment.id);
      if (result === "succeeded") {
        setStage("done");
        setPayStatus("Settlement confirmed. Your invoice is paid.");
        setPayingId(null);
        setPayPhone("");
      } else if (result === "failed") {
        setStage("failed");
        setPayStatus("The payment did not go through. Try again.");
      } else {
        setStage("processing");
        setPayStatus("Still waiting for PayChangu. Reload this page in a moment to see the result.");
      }
      await load();
    } catch (err) {
      setStage("failed");
      setPayStatus(err instanceof Error ? err.message : "Could not start the payment.");
    } finally {
      setPayBusy(false);
    }
  }

  if (!profile) {
    return (
      <View style={{ gap: 16 }}>
        <PageHeader title="Payment settings" description="Choose where your ticket money is paid." />
        <EmptyNote>{"Complete your business profile first. Then you can connect your merchant account."}</EmptyNote>
      </View>
    );
  }

  const currency = commission?.currency ?? settings?.publishingFee.currency ?? "MWK";
  const ownAccount = settings?.ownAccountReady === true;
  const invoices = commission?.invoices ?? [];
  const unpaid = invoices.filter((invoice) => invoice.status !== "paid" && invoice.status !== "void");
  const bookingsInPeriod = invoices.reduce((total, invoice) => total + (invoice.lines?.length ?? 0), 0);
  const lastPaid = invoices
    .filter((invoice) => invoice.paidAt)
    .sort((a, b) => new Date(b.paidAt ?? 0).getTime() - new Date(a.paidAt ?? 0).getTime())[0];
  const payingInvoice = payingId != null ? invoices.find((invoice) => invoice.id === payingId) ?? null : null;
  const connection = ownAccount
    ? { label: "Connected", tone: "success" as const }
    : settings?.status === "invalid"
      ? { label: "Action needed", tone: "error" as const }
      : settings?.keySet
        ? { label: "Pending", tone: "gold" as const }
        : { label: "Not set up", tone: "neutral" as const };

  const showPayments = focus === "payments" || focus === "all";
  const showCommission = focus === "commission" || focus === "all";

  return (
    <View style={{ gap: 16 }}>
      {showPayments ? (
        <>
          <PageHeader
            title="Payment settings"
            description="Gateway connection, customer payments, commission and settlement are shown separately."
          />
          {loading ? (
            <View style={styles.loadingRow}>
              <ActivityIndicator color={ws.gold500} />
              <Text style={styles.muted}>Loading your payment settings…</Text>
            </View>
          ) : null}
          {error ? <Text style={styles.error}>{error}</Text> : null}
          {notice ? <Text style={styles.notice}>{notice}</Text> : null}

          {!showGateway ? (
            <View style={styles.card}>
              <View style={styles.tableScroll}>
                <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                  <View style={{ minWidth: 620 }}>
                    <View style={styles.tableHeadRow}>
                      <Text style={[styles.th, { flex: 1.2 }]}>Gateway</Text>
                      <Text style={[styles.th, { flex: 1.6 }]}>Merchant account</Text>
                      <Text style={[styles.th, { flex: 1 }]}>Connection</Text>
                      <Text style={[styles.th, { flex: 1 }]}>Last update</Text>
                    </View>

                    <View style={styles.tableRow}>
                      <Text style={[styles.tdStrong, { flex: 1.2 }]}>PayChangu</Text>
                      <View style={{ flex: 1.6 }}>
                        <Text style={styles.td}>
                          {settings?.accountName || profile.businessName || "Not set up"}
                        </Text>
                        <Text style={styles.tdHint}>
                          {settings?.keySet
                            ? `Merchant ${settings.keyHint ?? "key saved"} · ${settings.keyMode === "test" ? "Test" : "Live"}`
                            : settings?.mobileMoneyNumber
                              ? `${settings.mobileMoneyOperator === "airtel" ? "Airtel Money" : "TNM Mpamba"} ${maskPhone(settings.mobileMoneyNumber)}`
                              : "Not set up"}
                        </Text>
                      </View>
                      <View style={{ flex: 1, alignItems: "flex-start" }}>
                        <Pill label={connection.label} tone={connection.tone} />
                      </View>
                      <Text style={[styles.td, { flex: 1 }]}>{formatShortDate(settings?.updatedAt)}</Text>
                    </View>
                  </View>
                </ScrollView>
              </View>

              {settings?.lastError ? <Text style={styles.error}>{settings.lastError}</Text> : null}
              <Text style={styles.cardText}>
                Ticket buyers pay into your own merchant account with a push payment. Publishing fees and commission
                go to {settings?.platformAccount?.name ?? "Lumticket"}.
              </Text>

              <View style={styles.actionRow}>
                <Pressable onPress={() => setShowGateway(true)} style={styles.amberBtn}>
                  <Text style={styles.amberText}>Connect a gateway</Text>
                </Pressable>
                <Pressable onPress={() => onNavigate?.("finance")} style={styles.outlineBtn}>
                  <Text style={styles.outlineText}>View transactions</Text>
                </Pressable>
                <Pressable onPress={() => onNavigate?.("commission")} style={styles.outlineBtn}>
                  <Text style={styles.outlineText}>Settlement details</Text>
                </Pressable>
              </View>
            </View>
          ) : null}

          {showGateway ? (
            <View style={styles.card}>
              <View style={styles.cardHead}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.cardTitle}>Connect gateway</Text>
                  <Text style={styles.cardText}>
                    Connect your own PayChangu merchant account so buyers pay you directly.
                  </Text>
                </View>
                <Pill label={ownAccount ? "Connected" : "PayChangu"} tone={ownAccount ? "success" : "gold"} />
              </View>

              <Text style={styles.stepLabel}>1. Choose gateway</Text>
              <View style={styles.choiceRow}>
                <View style={[styles.choice, styles.choiceActive]}>
                  <Text style={[styles.choiceText, { color: ws.ink }]}>PayChangu</Text>
                </View>
                <View style={styles.choiceDisabled}>
                  <Text style={styles.choiceDisabledText}>More gateways soon</Text>
                </View>
              </View>

              <Text style={styles.stepLabel}>2. Merchant details</Text>
              {settings?.keyHint ? (
                <Text style={styles.hintLine}>
                  Saved key {settings.keyHint} ({settings.keyMode === "test" ? "test" : "live"})
                </Text>
              ) : null}
              <Text style={styles.savedSecretsNote}>
                Saved secrets are never shown again. You can only replace them.
              </Text>

              <Text style={styles.label}>Merchant ID / Account or business name</Text>
              <TextInput
                value={accountName}
                onChangeText={setAccountName}
                placeholder="Name on the merchant account"
                placeholderTextColor="#8a97a8"
                style={styles.input}
              />

              <Text style={styles.label}>API key / Mobile money merchant number</Text>
              <TextInput
                value={mobileNumber}
                onChangeText={setMobileNumber}
                placeholder="0999 123 456"
                placeholderTextColor="#8a97a8"
                keyboardType="phone-pad"
                style={styles.input}
              />
              <View style={styles.choiceRow}>
                {(["tnm", "airtel"] as const).map((option) => {
                  const active = operator === option;
                  return (
                    <Pressable
                      key={option}
                      onPress={() => setOperator(option)}
                      style={[styles.choice, active && styles.choiceActive]}
                    >
                      <Text style={[styles.choiceText, active && { color: ws.ink }]}>{METHOD_LABEL[option]}</Text>
                    </Pressable>
                  );
                })}
              </View>

              <Text style={styles.label}>Secret key</Text>
              <TextInput
                value={secretKey}
                onChangeText={setSecretKey}
                placeholder={settings?.keySet ? "Enter a new key to replace the saved one" : "sec-live-… or sec-test-…"}
                placeholderTextColor="#8a97a8"
                autoCapitalize="none"
                autoCorrect={false}
                secureTextEntry
                style={styles.input}
              />
              <Text style={styles.fieldHint}>
                Find it in your PayChangu dashboard under Settings → API & Webhooks. We check it with PayChangu
                before saving and keep it encrypted.
              </Text>

              <Text style={styles.label}>Webhook signing secret (optional)</Text>
              <TextInput
                value={webhookSecret}
                onChangeText={setWebhookSecret}
                placeholder={settings?.webhookSecretSet ? "A secret is saved" : "From your PayChangu dashboard"}
                placeholderTextColor="#8a97a8"
                autoCapitalize="none"
                autoCorrect={false}
                secureTextEntry
                style={styles.input}
              />
              <Text style={styles.fieldHint}>
                Add this API webhook URL in your PayChangu dashboard: /api/payments/paychangu/webhook
              </Text>

              <View style={styles.actionRow}>
                <Pressable onPress={saveGateway} disabled={saving} style={[styles.navyBtn, saving && { opacity: 0.6 }]}>
                  {saving ? (
                    <ActivityIndicator color="#ffffff" size="small" />
                  ) : (
                    <Text style={styles.navyText}>Save and test</Text>
                  )}
                </Pressable>
                <Pressable onPress={() => setShowGateway(false)} disabled={saving} style={styles.outlineBtn}>
                  <Text style={styles.outlineText}>Cancel</Text>
                </Pressable>
                {settings?.keySet ? (
                  <Pressable onPress={disconnect} disabled={saving} style={styles.dangerBtn}>
                    <Text style={styles.dangerText}>Disconnect</Text>
                  </Pressable>
                ) : null}
              </View>
            </View>
          ) : null}
        </>
      ) : null}

      {showCommission ? (
        <>
          <PageHeader
            title="Commission and invoices"
            description="Commission on sales you collect is calculated and shown here. We send an invoice, and you settle it by mobile money."
          />
          {error ? <Text style={styles.error}>{error}</Text> : null}
          {notice ? <Text style={styles.notice}>{notice}</Text> : null}

          <View style={styles.statRow}>
            <StatCard
              label="Outstanding"
              value={formatPrice(commission?.totalOwed ?? 0, currency)}
              hint="Open and due invoices."
              warning={(commission?.totalOwed ?? 0) > 0}
            />
            <StatCard
              label="Bookings in period"
              value={String(bookingsInPeriod)}
              hint={`Commission rate ${commission?.summary.rate ?? settings?.commission.rate ?? 5}%`}
            />
            <StatCard
              label="Last settled"
              value={lastPaid?.paidAt ? formatShortDate(lastPaid.paidAt) : "—"}
              hint={`Paid so far ${formatPrice(commission?.paidTotal ?? 0, currency)}`}
            />
          </View>

          <View style={styles.card}>
            <View style={styles.actionRow}>
              <Pressable
                onPress={() => unpaid[0] && openSettle(unpaid[0])}
                disabled={unpaid.length === 0}
                style={[styles.amberBtn, unpaid.length === 0 && { opacity: 0.5 }]}
              >
                <Text style={styles.amberText}>Settle Commission</Text>
              </Pressable>
              <Pressable
                onPress={() => setShowSettlementDetails((open) => !open)}
                style={styles.outlineBtn}
              >
                <Text style={styles.outlineText}>
                  {showSettlementDetails ? "Close settlement details" : "Edit settlement details"}
                </Text>
              </Pressable>
              <Pressable onPress={issue} disabled={issuing} style={[styles.outlineBtn, issuing && { opacity: 0.6 }]}>
                <Text style={styles.outlineText}>{issuing ? "Issuing…" : "Issue the open invoice now"}</Text>
              </Pressable>
            </View>

            <Text style={styles.inlineInfo}>
              Publishing fee {formatPrice(settings?.publishingFee.amount ?? 2000, currency)} · paid to{" "}
              {settings?.publishingFee.paidTo ?? commission?.payTo.name ?? "Lumticket"} · Commission is calculated
              on each sale you collect in your own merchant account.
            </Text>

            {showSettlementDetails ? (
              <View style={styles.subCard}>
                <Text style={styles.cardTitle}>Settlement details</Text>
                <Text style={styles.fieldHint}>
                  Saved once and reused. Only authorised users can change these.
                </Text>
                <Text style={styles.label}>Registered settlement name</Text>
                <TextInput
                  value={settlementName}
                  onChangeText={setSettlementName}
                  placeholder="Name on the account"
                  placeholderTextColor="#8a97a8"
                  style={styles.input}
                />
                <Text style={styles.label}>Mobile or payment number</Text>
                <TextInput
                  value={settlementPhone}
                  onChangeText={setSettlementPhone}
                  placeholder="0999 123 456"
                  placeholderTextColor="#8a97a8"
                  keyboardType="phone-pad"
                  style={styles.input}
                />
                <View style={styles.choiceRow}>
                  {(["tnm", "airtel"] as const).map((option) => {
                    const active = settlementOperator === option;
                    return (
                      <Pressable
                        key={option}
                        onPress={() => setSettlementOperator(option)}
                        style={[styles.choice, active && styles.choiceActive]}
                      >
                        <Text style={[styles.choiceText, active && { color: ws.ink }]}>{METHOD_LABEL[option]}</Text>
                      </Pressable>
                    );
                  })}
                </View>
                <View style={styles.actionRow}>
                  <Pressable
                    onPress={saveSettlementDetails}
                    disabled={savingDetails}
                    style={[styles.navyBtn, savingDetails && { opacity: 0.6 }]}
                  >
                    {savingDetails ? (
                      <ActivityIndicator color="#ffffff" size="small" />
                    ) : (
                      <Text style={styles.navyText}>Save details</Text>
                    )}
                  </Pressable>
                  <Pressable onPress={() => setShowSettlementDetails(false)} style={styles.outlineBtn}>
                    <Text style={styles.outlineText}>Cancel</Text>
                  </Pressable>
                </View>
              </View>
            ) : null}

            {loading ? <Text style={styles.muted}>Loading invoices…</Text> : null}
            {!loading && invoices.length === 0 ? (
              <EmptyNote>
                {"No commission yet. When a buyer pays into your account, the commission appears here and on an invoice."}
              </EmptyNote>
            ) : null}

            {invoices.length > 0 ? (
              <View style={styles.tableScroll}>
                <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                  <View style={{ minWidth: 620 }}>
                    <View style={styles.tableHeadRow}>
                      <Text style={[styles.th, { flex: 1.4 }]}>Period</Text>
                      <Text style={[styles.th, { flex: 1 }]}>Amount</Text>
                      <Text style={[styles.th, { flex: 1.2 }]}>Reference</Text>
                      <Text style={[styles.th, { flex: 1 }]}>Status</Text>
                      <Text style={[styles.th, { flex: 0.8, textAlign: "right" }]}>Action</Text>
                    </View>
                    {invoices.map((invoice) => {
                      const canPay = invoice.status !== "paid" && invoice.status !== "void";
                      return (
                        <View key={invoice.id} style={styles.tableRow}>
                          <View style={{ flex: 1.4 }}>
                            <Text style={styles.td}>
                              {formatShortDate(invoice.periodStart)} – {formatShortDate(invoice.periodEnd)}
                            </Text>
                            <Text style={styles.tdHint}>
                              {(invoice.lines ?? []).length} sale{(invoice.lines ?? []).length === 1 ? "" : "s"}
                              {invoice.dueAt && canPay ? ` · pay by ${formatShortDate(invoice.dueAt)}` : ""}
                            </Text>
                          </View>
                          <Text style={[styles.tdStrong, { flex: 1 }]}>
                            {formatPrice(invoice.amount, invoice.currency)}
                          </Text>
                          <Text style={[styles.td, { flex: 1.2 }]} numberOfLines={1}>
                            {invoice.status === "open" ? "—" : invoice.invoiceNumber}
                          </Text>
                          <View style={{ flex: 1, alignItems: "flex-start" }}>
                            <Pill label={invoiceLabel(invoice.status)} tone={invoiceTone(invoice.status)} />
                          </View>
                          <View style={{ flex: 0.8, alignItems: "flex-end" }}>
                            {canPay ? (
                              <Pressable onPress={() => openSettle(invoice)} style={styles.linkBtn}>
                                <Text style={styles.linkText}>Settle</Text>
                              </Pressable>
                            ) : (
                              <Text style={styles.tdHint}>—</Text>
                            )}
                          </View>
                        </View>
                      );
                    })}
                  </View>
                </ScrollView>
              </View>
            ) : null}

            {payingInvoice && stage !== "idle" ? (
              <View style={styles.subCard}>
                {stage === "confirm" ? (
                  <>
                    <Text style={styles.cardTitle}>Confirm settlement</Text>
                    <View style={styles.summaryRow}>
                      <Text style={styles.summaryLabel}>Amount</Text>
                      <Text style={styles.summaryValue}>
                        {formatPrice(payingInvoice.amount, payingInvoice.currency)}
                      </Text>
                    </View>
                    <View style={styles.summaryRow}>
                      <Text style={styles.summaryLabel}>Period</Text>
                      <Text style={styles.summaryValue}>
                        {formatShortDate(payingInvoice.periodStart)} – {formatShortDate(payingInvoice.periodEnd)}
                        {payingInvoice.lines?.length ? `, ${payingInvoice.lines.length} bookings` : ""}
                      </Text>
                    </View>
                    <View style={styles.summaryRow}>
                      <Text style={styles.summaryLabel}>Pay from</Text>
                      <Text style={styles.summaryValue}>
                        Saved mobile number {maskPhone(settings?.mobileMoneyNumber || payPhone)}
                      </Text>
                    </View>
                    <View style={styles.summaryRow}>
                      <Text style={styles.summaryLabel}>Pay to</Text>
                      <Text style={styles.summaryValue}>
                        {commission?.payTo?.name ?? "Lumticket merchant account"}
                      </Text>
                    </View>
                    <Text style={styles.fieldHint}>
                      Your gateway may ask you to approve on your phone. Fees are charged by your mobile money provider.
                    </Text>

                    <View style={styles.choiceRow}>
                      {(["tnm", "airtel"] as const).map((option) => {
                        const active = payMethod === option;
                        return (
                          <Pressable
                            key={option}
                            onPress={() => setPayMethod(option)}
                            style={[styles.choice, active && styles.choiceActive]}
                          >
                            <Text style={[styles.choiceText, active && { color: ws.ink }]}>{METHOD_LABEL[option]}</Text>
                          </Pressable>
                        );
                      })}
                    </View>
                    <TextInput
                      value={payPhone}
                      onChangeText={setPayPhone}
                      placeholder="Mobile money number, e.g. 0999 123 456"
                      placeholderTextColor="#8a97a8"
                      keyboardType="phone-pad"
                      style={styles.input}
                    />
                    {payStatus ? <Text style={styles.payStatus}>{payStatus}</Text> : null}
                    <View style={styles.actionRow}>
                      <Pressable
                        onPress={() => pay(payingInvoice)}
                        disabled={payBusy}
                        style={[styles.amberBtn, payBusy && { opacity: 0.6 }]}
                      >
                        {payBusy ? (
                          <ActivityIndicator color={ws.ink} size="small" />
                        ) : (
                          <Text style={styles.amberText}>
                            Settle Commission · {formatPrice(payingInvoice.amount, payingInvoice.currency)}
                          </Text>
                        )}
                      </Pressable>
                      <Pressable onPress={closeSettle} disabled={payBusy} style={styles.outlineBtn}>
                        <Text style={styles.outlineText}>Cancel</Text>
                      </Pressable>
                    </View>
                  </>
                ) : (
                  <>
                    <Text style={styles.cardTitle}>Settlement status</Text>
                    <Pill
                      label={stage === "done" ? "Successful" : stage === "failed" ? "Failed" : "Processing"}
                      tone={stage === "done" ? "success" : stage === "failed" ? "error" : "gold"}
                    />
                    <Text style={styles.payStatus}>
                      {stage === "processing"
                        ? "Processing. Approve the request on your phone. This page updates when the result is confirmed."
                        : payStatus}
                    </Text>
                    <View style={styles.summaryRow}>
                      <Text style={styles.summaryLabel}>Settlement initiated</Text>
                      <Text style={styles.summaryValue}>Successful</Text>
                    </View>
                    <View style={styles.summaryRow}>
                      <Text style={styles.summaryLabel}>Gateway confirmation</Text>
                      <Text style={styles.summaryValue}>
                        {stage === "done" ? "Successful" : stage === "failed" ? "Failed" : "Processing"}
                      </Text>
                    </View>
                    {stage !== "processing" ? (
                      <View style={styles.actionRow}>
                        <Pressable onPress={closeSettle} style={styles.outlineBtn}>
                          <Text style={styles.outlineText}>Back to commission</Text>
                        </Pressable>
                      </View>
                    ) : (
                      <ActivityIndicator color={ws.gold500} style={{ alignSelf: "flex-start" }} />
                    )}
                  </>
                )}
              </View>
            ) : null}
          </View>
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: "#ffffff",
    borderRadius: 16,
    padding: 18,
    gap: 10,
  },
  subCard: {
    borderWidth: 1,
    borderColor: ws.glassBorderSoft,
    borderRadius: 16,
    padding: 16,
    gap: 8,
    marginTop: 10,
    backgroundColor: "#ffffff",
  },
  cardHead: { flexDirection: "row", alignItems: "flex-start", gap: 10, flexWrap: "wrap" },
  cardTitle: { color: ws.ink, fontSize: 16, fontWeight: "600" },
  cardText: { color: ws.inkMuted, fontSize: 13, lineHeight: 19 },
  inlineInfo: { color: ws.inkMuted, fontSize: 12, lineHeight: 18, marginTop: 2 },
  statRow: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  loadingRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  muted: { color: ws.inkMuted, fontSize: 13 },
  error: {
    color: ws.error,
    backgroundColor: ws.errorSurface,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 13,
    lineHeight: 18,
  },
  notice: {
    color: ws.success,
    backgroundColor: ws.successSurface,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 13,
    lineHeight: 18,
  },
  hintLine: { color: ws.inkMuted, fontSize: 12 },
  savedSecretsNote: { color: ws.inkMuted, fontSize: 12, lineHeight: 17 },
  stepLabel: { color: ws.ink, fontSize: 14, fontWeight: "600", marginTop: 8 },
  label: { color: ws.inkMuted, fontSize: 12, fontWeight: "600", marginTop: 10 },
  fieldHint: { color: ws.inkMuted, fontSize: 11, lineHeight: 16, marginTop: 2 },
  input: {
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#d5dbe6",
    backgroundColor: "#ffffff",
    paddingHorizontal: 14,
    color: ws.ink,
    fontSize: 15,
    marginTop: 6,
  },
  choiceRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 8 },
  choice: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#d5dbe6",
    backgroundColor: "#ffffff",
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  choiceActive: { backgroundColor: ws.gold500, borderColor: ws.gold500 },
  choiceText: { color: ws.inkMuted, fontSize: 12, fontWeight: "600" },
  choiceDisabled: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#e3e7ef",
    backgroundColor: "#f3f5f9",
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  choiceDisabledText: { color: ws.inkMuted, fontSize: 12 },
  actionRow: { flexDirection: "row", flexWrap: "wrap", gap: 10, alignItems: "center", marginTop: 8 },
  navyBtn: {
    minHeight: 44,
    borderRadius: 24,
    backgroundColor: ws.navy950,
    borderWidth: 1,
    borderColor: ws.navy950,
    paddingHorizontal: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  navyText: { color: "#ffffff", fontSize: 14, fontWeight: "600" },
  amberBtn: {
    minHeight: 44,
    borderRadius: 24,
    backgroundColor: ws.gold500,
    borderWidth: 1,
    borderColor: ws.gold500,
    paddingHorizontal: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  amberText: { color: ws.ink, fontSize: 14, fontWeight: "600" },
  outlineBtn: {
    minHeight: 44,
    borderRadius: 24,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: ws.navy950,
    paddingHorizontal: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  outlineText: { color: ws.navy950, fontSize: 14, fontWeight: "600" },
  dangerBtn: {
    minHeight: 44,
    borderRadius: 24,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: ws.error,
    paddingHorizontal: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  dangerText: { color: ws.error, fontSize: 14, fontWeight: "600" },
  tableScroll: { marginHorizontal: -6 },
  tableHeadRow: {
    flexDirection: "row",
    alignItems: "center",
    borderBottomWidth: 1,
    borderBottomColor: "#e3e7ef",
    paddingHorizontal: 6,
  },
  tableRow: {
    flexDirection: "row",
    alignItems: "center",
    borderBottomWidth: 1,
    borderBottomColor: "#eef1f7",
    paddingHorizontal: 6,
    paddingVertical: 11,
    gap: 4,
  },
  th: { fontSize: 12, color: ws.inkMuted, paddingVertical: 10, fontWeight: "500" },
  td: { fontSize: 13, color: ws.ink },
  tdStrong: { fontSize: 13, color: ws.ink, fontWeight: "600" },
  tdHint: { fontSize: 11, color: ws.inkMuted, marginTop: 2 },
  linkBtn: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, backgroundColor: ws.gold100 },
  linkText: { color: ws.gold200, fontSize: 12, fontWeight: "700" },
  summaryRow: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", gap: 8, paddingVertical: 4 },
  summaryLabel: { color: ws.inkMuted, fontSize: 13 },
  summaryValue: { color: ws.ink, fontSize: 13, fontWeight: "600", textAlign: "right", flexShrink: 1 },
  payStatus: { color: ws.inkMuted, fontSize: 12, lineHeight: 17, marginTop: 4 },
});
