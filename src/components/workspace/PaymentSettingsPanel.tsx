import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Linking,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import type { WorkspaceSession } from "../../hooks/useWorkspaceSession";
import {
  disconnectMerchantPaymentSettings,
  getCommissionInvoicePayment,
  getMerchantPaymentSettings,
  issueCommissionInvoice,
  listCommissionInvoices,
  payCommissionInvoice,
  saveMerchantPaymentSettings,
  type CommissionInvoice,
  type MerchantPaymentSettings,
  type PaymentMethod,
} from "../../lib/api";
import { formatPrice, formatShortDate } from "../../lib/format";
import { EmptyNote, PageHeader, Pill, StatCard } from "./ui";
import { METHOD_LABEL, ws } from "./theme";

const OPERATORS: { value: "tnm" | "airtel"; label: string }[] = [
  { value: "tnm", label: "TNM Mpamba" },
  { value: "airtel", label: "Airtel Money" },
];

const PAY_METHODS: PaymentMethod[] = ["tnm", "airtel", "card"];

function wait(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function statusTone(status: CommissionInvoice["status"]) {
  return status === "paid" ? "success" : status === "void" ? "error" : "gold";
}

/**
 * Payment settings for a business.
 *
 * `section="key"` shows only the PayChangu secret key that collects ticket money.
 * `section="account"` shows the mobile money numbers that receive push payments, the commission
 * the platform will invoice, the MWK 2 000 publishing fee, and the commission invoices.
 */
export function PaymentSettingsPanel({
  session,
  embedded = false,
  section = "account",
}: {
  session: WorkspaceSession;
  embedded?: boolean;
  section?: "account" | "key" | "invoices";
}) {
  const { profile } = session;

  const [settings, setSettings] = useState<MerchantPaymentSettings | null>(null);
  const [invoices, setInvoices] = useState<CommissionInvoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [secretKey, setSecretKey] = useState("");
  const [webhookSecret, setWebhookSecret] = useState("");
  const [accountName, setAccountName] = useState("");
  const [mobileMoneyNumber, setMobileMoneyNumber] = useState("");
  const [operator, setOperator] = useState<"tnm" | "airtel">("tnm");
  const [saving, setSaving] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);

  const [issuing, setIssuing] = useState(false);
  const [payMethod, setPayMethod] = useState<PaymentMethod>("tnm");
  const [payPhone, setPayPhone] = useState("");
  const [payingId, setPayingId] = useState<number | null>(null);
  const [payNotice, setPayNotice] = useState("");
  const [payError, setPayError] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      const [nextSettings, nextInvoices] = await Promise.all([
        getMerchantPaymentSettings(),
        listCommissionInvoices(),
      ]);
      setSettings(nextSettings);
      setInvoices(nextInvoices.invoices);
      setAccountName(nextSettings.accountName ?? nextSettings.businessName ?? "");
      setMobileMoneyNumber(nextSettings.mobileMoneyNumber ?? "");
      setOperator(nextSettings.mobileMoneyOperator ?? "tnm");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load your payment settings.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (profile) void load();
    else setLoading(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile?.id]);

  async function save() {
    setError("");
    setNotice("");
    setSaving(true);
    try {
      const saved = await saveMerchantPaymentSettings({
        ...(secretKey.trim() ? { secretKey: secretKey.trim() } : {}),
        ...(webhookSecret.trim() ? { webhookSecret: webhookSecret.trim() } : {}),
        ...(accountName.trim() ? { accountName: accountName.trim() } : {}),
        ...(mobileMoneyNumber.trim() ? { mobileMoneyNumber: mobileMoneyNumber.trim() } : {}),
        mobileMoneyOperator: operator,
      });
      setSettings(saved);
      setSecretKey("");
      setWebhookSecret("");
      setNotice(
        saved.ownAccountReady
          ? "Saved and verified. Ticket money goes to your business."
          : "Saved. Add or check the security key to start collecting money.",
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not save your merchant account.";
      // A rejected key is stored as "invalid"; reload so the owner sees the saved state.
      await load();
      setError(message);
    } finally {
      setSaving(false);
    }
  }

  async function disconnect() {
    setError("");
    setNotice("");
    setDisconnecting(true);
    try {
      const next = await disconnectMerchantPaymentSettings();
      setSettings(next);
      setSecretKey("");
      setNotice("Merchant account disconnected. Ticket money now goes through the platform.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not disconnect the account.");
    } finally {
      setDisconnecting(false);
    }
  }

  async function issueInvoice() {
    setError("");
    setNotice("");
    setIssuing(true);
    try {
      const invoice = await issueCommissionInvoice();
      await load();
      setNotice(
        invoice
          ? "Invoice issued and emailed to your business address."
          : "There is nothing to invoice yet.",
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not issue the invoice.");
    } finally {
      setIssuing(false);
    }
  }

  async function payInvoice(invoice: CommissionInvoice) {
    setPayError("");
    setPayNotice("");
    if (payMethod !== "card" && !payPhone.trim()) {
      setPayError("Enter the mobile money number that will pay this invoice.");
      return;
    }
    setPayingId(invoice.id);
    try {
      const payment = await payCommissionInvoice(invoice.id, {
        method: payMethod,
        ...(payMethod !== "card" ? { phone: payPhone.trim() } : {}),
      });
      if (payment.checkoutUrl) {
        await Linking.openURL(payment.checkoutUrl).catch(() => undefined);
        setPayNotice("Complete the payment on the PayChangu page, then come back.");
      } else {
        setPayNotice("Check your phone and enter your mobile money PIN.");
      }
      // PayChangu confirms the payment after the PIN prompt; poll until the invoice settles.
      for (let attempt = 0; attempt < 40; attempt += 1) {
        await wait(3000);
        const status = await getCommissionInvoicePayment(invoice.id, payment.id);
        if (status.status === "succeeded") {
          setPayNotice(`Invoice ${invoice.invoiceNumber} is paid.`);
          await load();
          return;
        }
        if (status.status === "failed" || status.status === "reversed") {
          setPayError("The payment did not go through. Try again.");
          return;
        }
      }
      setPayNotice("PayChangu has not confirmed the payment yet. The invoice will update when it does.");
    } catch (err) {
      setPayError(err instanceof Error ? err.message : "Could not start the payment.");
    } finally {
      setPayingId(null);
    }
  }

  if (!profile) {
    return (
      <View style={{ gap: 16 }}>
        <PageHeader
          title="Payment settings"
          description="Choose where ticket money goes and settle platform commission."
        />
        <EmptyNote>{"Complete your business profile before you set up payments."}</EmptyNote>
      </View>
    );
  }

  const currency = settings?.commission.currency ?? "MWK";
  const unpaid = invoices.filter((invoice) => invoice.status !== "paid" && invoice.status !== "void");

  return (
    <View style={{ gap: 16 }}>
      {embedded ? (
        <View style={styles.embeddedHead}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.embeddedTitle}>
              {section === "key"
                ? "Your security key"
                : section === "invoices"
                  ? "Commission invoices"
                  : "Mobile money numbers"}
            </Text>
            <Text style={styles.embeddedHint}>
              {section === "key"
                ? "Paste the PayChangu secret key from your merchant account. Your business uses it to collect ticket money."
                : section === "invoices"
                  ? "These are the commission invoices Lumticket sends you. Settle each one by mobile money."
                  : "Buyers pay by push payment to your mobile money number. Lumticket invoices its commission on your sales."}
            </Text>
          </View>
          <Pill
            label={settings?.ownAccountReady ? "Ready to collect" : "Not ready"}
            tone={settings?.ownAccountReady ? "success" : "gold"}
          />
        </View>
      ) : (
        <PageHeader
          title={section === "key" ? "Security key" : section === "invoices" ? "Invoices" : "Payment settings"}
          description={
            section === "key"
              ? "The PayChangu secret key from your merchant account. Your business uses it to collect ticket money."
              : section === "invoices"
                ? "Commission invoices from Lumticket. Settle each one with a push payment from your phone."
                : "Set the mobile money numbers that receive ticket money. Lumticket invoices its commission on your sales."
          }
          action={
            <Pill
              label={settings?.ownAccountReady ? "Ready to collect" : "Not ready"}
              tone={settings?.ownAccountReady ? "success" : "gold"}
            />
          }
        />
      )}

      {loading ? <Text style={styles.muted}>Loading your payment settings…</Text> : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {notice ? <Text style={styles.notice}>{notice}</Text> : null}

      {settings && section === "key" ? (
        <View style={styles.card}>
          <View style={styles.cardHead}>
            <Text style={styles.cardTitle}>PayChangu security key</Text>
            <Pill
              label={
                settings.keySet
                  ? settings.status === "active"
                    ? "Verified"
                    : settings.status === "invalid"
                      ? "Key rejected"
                      : "Saved"
                  : "Not set"
              }
              tone={settings.status === "active" ? "success" : settings.status === "invalid" ? "error" : "gold"}
            />
          </View>
          <Text style={styles.help}>
            Copy the secret key from your PayChangu merchant account and paste it here. We check the key,
            encrypt it and never show it again. The key lets your business collect ticket money.
          </Text>

          {settings.keySet ? (
            <Text style={styles.keyLine}>
              Saved key {settings.keyHint} ({settings.keyMode ?? "live"})
              {settings.verifiedAt ? ` · verified ${formatShortDate(settings.verifiedAt)}` : ""}
            </Text>
          ) : null}
          {settings.lastError ? <Text style={styles.error}>{settings.lastError}</Text> : null}

          <Text style={styles.label}>PayChangu secret key</Text>
          <TextInput
            value={secretKey}
            onChangeText={setSecretKey}
            placeholder={settings.keySet ? "Enter a new key to replace the saved one" : "sec-live-…"}
            placeholderTextColor="#8a97a8"
            autoCapitalize="none"
            secureTextEntry
            style={styles.input}
          />

          <Text style={styles.label}>Webhook signing secret (optional)</Text>
          <TextInput
            value={webhookSecret}
            onChangeText={setWebhookSecret}
            placeholder={settings.webhookSecretSet ? "A secret is saved" : "From your PayChangu dashboard"}
            placeholderTextColor="#8a97a8"
            autoCapitalize="none"
            secureTextEntry
            style={styles.input}
          />

          <Text style={styles.help}>
            Buyers pay by push payment to the mobile money number in Payments. Card details are not needed.
          </Text>

          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
            <Pressable onPress={save} disabled={saving} style={[styles.primaryBtn, saving && { opacity: 0.6 }]}>
              {saving ? <ActivityIndicator color={ws.navy950} /> : <Text style={styles.primaryText}>Save & verify</Text>}
            </Pressable>
            {settings.keySet ? (
              <Pressable
                onPress={disconnect}
                disabled={disconnecting}
                style={[styles.secondaryBtn, disconnecting && { opacity: 0.6 }]}
              >
                <Text style={styles.secondaryText}>{disconnecting ? "Disconnecting…" : "Remove key"}</Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      ) : null}

      {settings && section === "account" ? (
        <>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
            <StatCard
              label="Commission on sales"
              value={`${settings.commission.rate}%`}
              hint={settings.commission.rateSource === "business" ? "Your agreed rate" : "Platform rate"}
              featured
            />
            <StatCard
              label="Owed to Lumticket"
              value={formatPrice(settings.commission.totalOwed, currency)}
              hint={settings.commission.totalOwed > 0 ? "Settle in Invoices" : "Nothing due"}
              warning={settings.commission.totalOwed > 0}
            />
            <StatCard
              label="Publishing fee"
              value={formatPrice(settings.publishingFee.amount, settings.publishingFee.currency)}
              hint={`Per listing, paid to ${settings.publishingFee.paidTo}`}
            />
          </View>

          <View style={styles.card}>
            <View style={styles.cardHead}>
              <Text style={styles.cardTitle}>Mobile money numbers</Text>
              <Pill
                label={
                  settings.status === "active"
                    ? "Connected"
                                          : settings.status === "invalid"
                        ? "Check the key"
                        : settings.status === "pending"
                          ? "Not verified"
                          : "Not set up"
                }
                tone={settings.status === "active" ? "success" : settings.status === "invalid" ? "error" : "gold"}
              />
            </View>
            <Text style={styles.help}>
              Buyers pay by a push payment on their phone. The money goes to the mobile money number you
              enter here. Add your security key on its own tab.
            </Text>

            <Text style={styles.label}>Account name</Text>
            <TextInput
              value={accountName}
              onChangeText={setAccountName}
              placeholder="Name on the merchant account"
              placeholderTextColor="#8a97a8"
              style={styles.input}
            />

            <Text style={styles.label}>Mobile money number for push payments</Text>
            <TextInput
              value={mobileMoneyNumber}
              onChangeText={setMobileMoneyNumber}
              placeholder="0999 123 456"
              placeholderTextColor="#8a97a8"
              keyboardType="phone-pad"
              style={styles.input}
            />

            <Text style={styles.label}>Mobile money operator</Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 6 }}>
              {OPERATORS.map((option) => {
                const active = operator === option.value;
                return (
                  <Pressable
                    key={option.value}
                    onPress={() => setOperator(option.value)}
                    style={[styles.choice, active && styles.choiceActive]}
                  >
                    <Text style={[styles.choiceText, active && { color: ws.navy950 }]}>{option.label}</Text>
                  </Pressable>
                );
              })}
            </View>

            <Pressable onPress={save} disabled={saving} style={[styles.primaryBtn, saving && { opacity: 0.6 }]}>
              {saving ? <ActivityIndicator color={ws.navy950} /> : <Text style={styles.primaryText}>Save numbers</Text>}
            </Pressable>
          </View>

          <View style={styles.card}>
            <Text style={styles.cardTitle}>How commission works</Text>
            <Text style={styles.help}>
              You collect every ticket sale in your own account. Lumticket charges {settings.commission.rate}%
              of each sale as commission. The commission adds up on one invoice. We email the invoice and you
              pay it by mobile money within {settings.commission.dueDays} days. Publishing a listing costs{" "}
              {formatPrice(settings.publishingFee.amount, settings.publishingFee.currency)}, paid by push
              payment to {settings.publishingFee.paidTo} before the listing goes live.
            </Text>
          </View>

        </>
      ) : null}

      {settings && section === "invoices" ? (
        <>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
            <StatCard
              label="Owed to Lumticket"
              value={formatPrice(settings.commission.totalOwed, currency)}
              hint={settings.commission.totalOwed > 0 ? "Settle the invoice below" : "Nothing due"}
              warning={settings.commission.totalOwed > 0}
              featured
            />
            <StatCard
              label="Commission on sales"
              value={`${settings.commission.rate}%`}
              hint={settings.commission.rateSource === "business" ? "Your agreed rate" : "Platform rate"}
            />
          </View>

          <View style={styles.card}>
            <View style={styles.cardHead}>
              <Text style={styles.cardTitle}>Commission invoices</Text>
              {unpaid.length > 0 ? (
                <Pressable onPress={issueInvoice} disabled={issuing} style={[styles.smallBtn, issuing && { opacity: 0.6 }]}>
                  <Text style={styles.smallBtnText}>{issuing ? "Sending…" : "Email invoice now"}</Text>
                </Pressable>
              ) : null}
            </View>

            {payError ? <Text style={styles.error}>{payError}</Text> : null}
            {payNotice ? <Text style={styles.notice}>{payNotice}</Text> : null}

            {unpaid.length > 0 ? (
              <View style={{ marginTop: 6 }}>
                <Text style={styles.label}>Settle from mobile money</Text>
                <TextInput
                  value={payPhone}
                  onChangeText={setPayPhone}
                  placeholder="0999 123 456"
                  placeholderTextColor="#8a97a8"
                  keyboardType="phone-pad"
                  style={styles.input}
                />
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 8 }}>
                  {PAY_METHODS.map((method) => {
                    const active = payMethod === method;
                    return (
                      <Pressable
                        key={method}
                        onPress={() => setPayMethod(method)}
                        style={[styles.choice, active && styles.choiceActive]}
                      >
                        <Text style={[styles.choiceText, active && { color: ws.navy950 }]}>
                          {METHOD_LABEL[method] ?? method}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            ) : null}

            {invoices.length === 0 ? (
              <EmptyNote>{"No commission invoice yet. One is made after your first sale in your own account."}</EmptyNote>
            ) : null}

            <View style={{ gap: 8, marginTop: 12 }}>
              {invoices.map((invoice) => (
                <View key={invoice.id} style={styles.row}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={styles.rowTitle}>{invoice.invoiceNumber}</Text>
                    <Text style={styles.rowMeta}>
                      {formatShortDate(invoice.periodStart)} – {formatShortDate(invoice.periodEnd)} ·{" "}
                      {invoice.lines.length} sale{invoice.lines.length === 1 ? "" : "s"} ·{" "}
                      {Number(invoice.commissionRate)}%
                    </Text>
                  </View>
                  <View style={{ alignItems: "flex-end", gap: 5 }}>
                    <Text style={styles.rowAmount}>
                      {formatPrice(invoice.amount, invoice.currency)}
                    </Text>
                    <Pill label={invoice.status} tone={statusTone(invoice.status)} />
                  </View>
                  {invoice.status !== "paid" && invoice.status !== "void" && invoice.amount > 0 ? (
                    <Pressable
                      onPress={() => payInvoice(invoice)}
                      disabled={payingId === invoice.id}
                      style={[styles.payBtn, payingId === invoice.id && { opacity: 0.6 }]}
                    >
                      <Text style={styles.payBtnText}>
                        {payingId === invoice.id ? "Waiting…" : "Settle invoice"}
                      </Text>
                    </Pressable>
                  ) : null}
                </View>
              ))}
            </View>
          </View>
        </>
      ) : null}

      {!loading && !settings && !error ? (
        <EmptyNote>{"Payment settings are not available yet. Try again in a moment."}</EmptyNote>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: ws.glass,
    borderWidth: 1,
    borderColor: ws.glassBorderSoft,
    borderRadius: ws.radiusXl,
    padding: 18,
  },
  cardHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: 10,
  },
  cardTitle: { color: ws.ink, fontSize: 15, fontWeight: "600" },
  embeddedHead: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: 12,
  },
  embeddedTitle: { color: ws.ink, fontSize: 17, fontWeight: "700" },
  embeddedHint: { color: ws.inkMuted, fontSize: 12, marginTop: 4, lineHeight: 17, maxWidth: 620 },
  help: { color: ws.inkMuted, fontSize: 12, lineHeight: 18, marginTop: 10 },
  keyLine: { color: ws.navy200, fontSize: 12, marginTop: 10, fontWeight: "600" },
  muted: { color: ws.inkMuted, fontSize: 12 },
  error: {
    color: "#b3261e",
    backgroundColor: ws.errorSurface,
    borderRadius: ws.radiusMd,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 12,
    marginTop: 10,
  },
  notice: {
    color: ws.success,
    backgroundColor: ws.successSurface,
    borderRadius: ws.radiusMd,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 12,
    marginTop: 10,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: ws.glassBorderSoft,
    borderRadius: ws.radiusMd,
    paddingHorizontal: 14,
    paddingVertical: 10,
    flexWrap: "wrap",
  },
  rowTitle: { color: ws.ink, fontSize: 13, fontWeight: "600" },
  rowMeta: { color: ws.navy300, fontSize: 11, marginTop: 3 },
  rowAmount: { color: ws.ink, fontSize: 13, fontWeight: "700" },
  input: {
    height: 44,
    borderRadius: ws.radiusMd,
    borderWidth: 1,
    borderColor: ws.glassBorder,
    backgroundColor: "#ffffff",
    paddingHorizontal: 12,
    color: ws.ink,
    fontSize: 14,
    marginTop: 6,
  },
  label: { color: ws.navy300, fontSize: 11, fontWeight: "600", marginTop: 14 },
  choice: {
    borderRadius: ws.radiusFull,
    borderWidth: 1,
    borderColor: ws.glassBorder,
    paddingHorizontal: 14,
    paddingVertical: 7,
    backgroundColor: "#ffffff",
  },
  choiceActive: { backgroundColor: ws.gold500, borderColor: ws.gold500 },
  choiceText: { color: ws.ink, fontSize: 12, fontWeight: "600" },
  primaryBtn: {
    backgroundColor: ws.gold500,
    borderRadius: ws.radiusFull,
    paddingVertical: 13,
    paddingHorizontal: 22,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 18,
  },
  primaryText: { color: ws.navy950, fontSize: 13, fontWeight: "700" },
  secondaryBtn: {
    borderRadius: ws.radiusFull,
    borderWidth: 1,
    borderColor: ws.glassBorder,
    paddingVertical: 13,
    paddingHorizontal: 22,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 18,
    backgroundColor: "#ffffff",
  },
  secondaryText: { color: "#b3261e", fontSize: 13, fontWeight: "600" },
  smallBtn: {
    borderRadius: ws.radiusFull,
    borderWidth: 1,
    borderColor: ws.gold500,
    paddingHorizontal: 14,
    paddingVertical: 7,
    backgroundColor: ws.gold100,
  },
  smallBtnText: { color: ws.navy950, fontSize: 11, fontWeight: "700" },
  payBtn: {
    borderRadius: ws.radiusFull,
    backgroundColor: ws.navy950,
    paddingHorizontal: 18,
    paddingVertical: 9,
  },
  payBtnText: { color: ws.white, fontSize: 12, fontWeight: "700" },
});
