import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Linking,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import {
  getPublishingFee,
  startPublishingPayment,
  waitForPayment,
  type PaymentMethod,
  type PaymentRecord,
} from "../../lib/api";
import { formatPrice } from "../../lib/format";
import { ws } from "./theme";

/**
 * The publishing fee, paid by push payment to Lumticket's own PayChangu account.
 *
 * Money for tickets still goes to the business. Only this fee goes to the platform.
 * The flow follows the PayChangu API:
 *   tnm / airtel + phone -> a PIN prompt is sent to the phone (direct charge)
 *   card, or when direct charge is not available -> PayChangu's secure page is opened
 * The payment only counts as paid after the API checks it with PayChangu.
 */

export type FeeStage = "idle" | "starting" | "waiting" | "unconfirmed" | "paid";

const METHODS: { value: PaymentMethod; label: string; icon: React.ComponentProps<typeof Ionicons>["name"]; hint: string }[] = [
  { value: "tnm", label: "TNM Mpamba", icon: "phone-portrait-outline", hint: "PIN on your phone" },
  { value: "airtel", label: "Airtel Money", icon: "phone-portrait-outline", hint: "PIN on your phone" },
  { value: "card", label: "Card", icon: "card-outline", hint: "Secure page" },
];

export function useFeePayment({
  token,
  businessProfileId,
  description,
}: {
  token: string;
  businessProfileId: number | string;
  description?: string;
}) {
  const [method, setMethod] = useState<PaymentMethod>("tnm");
  const [phone, setPhone] = useState("");
  const [fee, setFee] = useState({ amount: 2000, currency: "MWK" });
  const [stage, setStage] = useState<FeeStage>("idle");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [checkoutUrl, setCheckoutUrl] = useState<string | null>(null);
  const [paymentId, setPaymentId] = useState<number | string | null>(null);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    getPublishingFee()
      .then((price) => {
        if (mounted.current && Number(price?.amount) > 0) {
          setFee({ amount: Number(price.amount), currency: price.currency || "MWK" });
        }
      })
      .catch(() => undefined);
    return () => {
      mounted.current = false;
    };
  }, []);

  const reset = useCallback(() => {
    setStage("idle");
    setError("");
    setNotice("");
    setCheckoutUrl(null);
    setPaymentId(null);
  }, []);

  /** Starts the payment and waits for PayChangu to confirm it. Null means it did not settle. */
  const pay = useCallback(async (): Promise<{ paymentId: number | string } | null> => {
    setError("");
    setNotice("");
    setCheckoutUrl(null);
    if (method !== "card" && !phone.trim()) {
      setError("Enter the mobile money number that will pay the fee.");
      return null;
    }

    setStage("starting");
    try {
      const payment = (await startPublishingPayment(token, {
        businessProfileId,
        amount: fee.amount,
        method,
        phone: method === "card" ? undefined : phone.trim(),
        description,
      })) as PaymentRecord | null;
      if (!payment?.id) throw new Error("PayChangu did not create the payment. Try again.");
      setPaymentId(payment.id);

      if (payment.checkoutUrl) {
        setCheckoutUrl(payment.checkoutUrl);
        setNotice("PayChangu's secure page is open. Pay there, then come back to this screen.");
        await Linking.openURL(payment.checkoutUrl).catch(() => {
          setNotice("Tap “Open secure payment page” below to finish the payment.");
        });
      } else {
        setNotice("A push payment request is on its way to your phone. Enter your mobile money PIN to approve it.");
      }

      setStage("waiting");
      const result = await waitForPayment(token, businessProfileId, payment.id, {
        timeoutMs: 180_000,
        intervalMs: 3_000,
      });
      if (result === "succeeded") {
        setStage("paid");
        setNotice("Fee paid. Finishing up…");
        return { paymentId: payment.id };
      }
      setStage("unconfirmed");
      setError(
        result === "timeout"
          ? "PayChangu has not confirmed the payment yet. Tap “Check again” in a moment."
          : `The payment ${result}. Please try again.`,
      );
      return null;
    } catch (err) {
      setStage("idle");
      setError(err instanceof Error ? err.message : "Could not start the payment.");
      return null;
    }
  }, [token, businessProfileId, method, phone, fee.amount, description]);

  /** Asks the API (and PayChangu) again about a payment that was left pending. */
  const recheck = useCallback(async (): Promise<boolean> => {
    if (!paymentId) return false;
    setError("");
    setStage("waiting");
    const result = await waitForPayment(token, businessProfileId, paymentId, {
      timeoutMs: 60_000,
      intervalMs: 3_000,
    }).catch(() => "timeout" as const);
    if (result === "succeeded") {
      setStage("paid");
      setNotice("Fee paid.");
      return true;
    }
    setStage("unconfirmed");
    setError("Still not confirmed by PayChangu. If you paid, give it a minute and check again.");
    return false;
  }, [paymentId, token, businessProfileId]);

  const openCheckout = useCallback(async () => {
    if (checkoutUrl) await Linking.openURL(checkoutUrl).catch(() => undefined);
  }, [checkoutUrl]);

  return {
    method,
    setMethod,
    phone,
    setPhone,
    fee,
    stage,
    error,
    notice,
    checkoutUrl,
    paymentId,
    busy: stage === "starting" || stage === "waiting",
    pay,
    recheck,
    openCheckout,
    reset,
  };
}

export type FeePaymentState = ReturnType<typeof useFeePayment>;

/** The clear payment card: what is paid, to whom, how, and where it is now. */
export function FeePaymentSheet({
  state,
  title = "Publishing fee",
  description = "Pay once to publish. Ticket money still goes to your own account.",
  actionLabel = "Pay & continue",
  showAction = false,
  onPaid,
  paidNote,
  onCancel,
}: {
  state: FeePaymentState;
  title?: string;
  description?: string;
  actionLabel?: string;
  showAction?: boolean;
  onPaid?: (result: { paymentId: number | string }) => void;
  paidNote?: string;
  onCancel?: () => void;
}) {
  const { method, setMethod, phone, setPhone, fee, stage, error, notice, checkoutUrl } = state;
  const paid = stage === "paid";
  const statusText =
    stage === "starting"
      ? "Starting the payment…"
      : stage === "waiting"
        ? "Waiting for PayChangu to confirm…"
        : stage === "paid"
          ? paidNote ?? "Payment received."
          : "";

  return (
    <View style={styles.sheet}>
      <View style={styles.head}>
        <View style={styles.headIcon}>
          <Ionicons name="shield-checkmark" size={16} color={ws.navy950} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.title}>{title}</Text>
          <Text style={styles.subtitle}>{description}</Text>
        </View>
        <View style={[styles.badge, paid && styles.badgePaid]}>
          <Ionicons name="lock-closed" size={11} color={paid ? ws.success : ws.gold300} />
          <Text style={[styles.badgeText, paid && { color: ws.success }]}>{paid ? "Paid" : "Secure"}</Text>
        </View>
      </View>

      <View style={styles.amountRow}>
        <View>
          <Text style={styles.amountLabel}>Amount</Text>
          <Text style={styles.amount}>{formatPrice(fee.amount, fee.currency)}</Text>
        </View>
        <View style={styles.paidTo}>
          <Text style={styles.amountLabel}>Paid to</Text>
          <Text style={styles.paidToName}>Lumticket</Text>
        </View>
      </View>

      {paid ? null : (
        <>
          <Text style={styles.label}>Pay with</Text>
          <View style={styles.methods}>
            {METHODS.map((option) => {
              const active = method === option.value;
              return (
                <Pressable
                  key={option.value}
                  onPress={() => setMethod(option.value)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  style={[styles.method, active && styles.methodActive]}
                >
                  <Ionicons name={option.icon} size={17} color={active ? ws.navy950 : ws.navy200} />
                  <Text style={[styles.methodLabel, active && styles.methodLabelActive]}>{option.label}</Text>
                  <Text style={[styles.methodHint, active && { color: ws.navy800 }]}>{option.hint}</Text>
                </Pressable>
              );
            })}
          </View>

          {method !== "card" ? (
            <View style={{ marginTop: 12 }}>
              <Text style={styles.label}>Mobile money number</Text>
              <View style={styles.phoneRow}>
                <Text style={styles.phonePrefix}>+265</Text>
                <TextInput
                  value={phone}
                  onChangeText={setPhone}
                  placeholder="999 123 456"
                  placeholderTextColor="#8a97a8"
                  keyboardType="phone-pad"
                  style={styles.phoneInput}
                />
              </View>
              <Text style={styles.help}>We send a push payment to this number. Approve it with your PIN.</Text>
            </View>
          ) : (
            <Text style={styles.help}>
              You will finish the payment on PayChangu's secure page. Choose mobile money or card there.
            </Text>
          )}

          {showAction ? (
            <Pressable
              onPress={async () => {
                const result = await state.pay();
                if (result && onPaid) onPaid(result);
              }}
              disabled={state.busy}
              style={[styles.primary, state.busy && { opacity: 0.65 }]}
            >
              {state.busy ? (
                <ActivityIndicator color={ws.navy950} />
              ) : (
                <>
                  <Ionicons name="lock-closed" size={14} color={ws.navy950} />
                  <Text style={styles.primaryText}>
                    {actionLabel} · {formatPrice(fee.amount, fee.currency)}
                  </Text>
                </>
              )}
            </Pressable>
          ) : null}

          {checkoutUrl ? (
            <Pressable onPress={state.openCheckout} style={styles.secondary}>
              <Ionicons name="open-outline" size={14} color={ws.navy800} />
              <Text style={styles.secondaryText}>Open secure payment page</Text>
            </Pressable>
          ) : null}
        </>
      )}

      {statusText ? (
        <View style={styles.statusRow}>
          {stage === "paid" ? (
            <Ionicons name="checkmark-circle" size={15} color={ws.success} />
          ) : (
            <ActivityIndicator size="small" color={ws.gold500} />
          )}
          <Text style={[styles.statusText, paid && { color: ws.success }]}>{statusText}</Text>
        </View>
      ) : null}

      {notice && !statusText ? <Text style={styles.notice}>{notice}</Text> : null}

      {error ? (
        <View style={styles.errorBox}>
          <Ionicons name="alert-circle" size={15} color={ws.error} />
          <Text style={styles.errorText}>{error}</Text>
        </View>
      ) : null}

      {stage === "unconfirmed" ? (
        <Pressable onPress={() => state.recheck()} style={styles.secondary}>
          <Ionicons name="refresh" size={14} color={ws.navy800} />
          <Text style={styles.secondaryText}>Check again</Text>
        </Pressable>
      ) : null}

      {onCancel && !paid ? (
        <Pressable onPress={onCancel} style={styles.cancel}>
          <Text style={styles.cancelText}>Cancel</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: {
    marginTop: 18,
    borderRadius: ws.radiusLg,
    borderWidth: 1,
    borderColor: "rgba(204,159,47,0.35)",
    backgroundColor: "#fffefa",
    padding: 16,
  },
  head: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  headIcon: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: ws.gold500,
    alignItems: "center",
    justifyContent: "center",
  },
  title: { color: ws.ink, fontSize: 14, fontWeight: "700" },
  subtitle: { color: ws.inkMuted, fontSize: 11, marginTop: 3, lineHeight: 16 },
  badge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    borderRadius: ws.radiusFull,
    backgroundColor: "rgba(204,159,47,0.14)",
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  badgePaid: { backgroundColor: ws.successSurface },
  badgeText: { color: ws.gold300, fontSize: 10, fontWeight: "700" },
  amountRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
    gap: 12,
    marginTop: 14,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: ws.glassBorderSoft,
  },
  amountLabel: { color: ws.navy300, fontSize: 10, fontWeight: "600", textTransform: "uppercase", letterSpacing: 0.6 },
  amount: { color: ws.ink, fontSize: 26, fontWeight: "700", letterSpacing: -0.6, marginTop: 4 },
  paidTo: { alignItems: "flex-end" },
  paidToName: { color: ws.ink, fontSize: 13, fontWeight: "700", marginTop: 4 },
  label: { color: ws.navy300, fontSize: 10, fontWeight: "600", marginTop: 14, marginBottom: 7, textTransform: "uppercase", letterSpacing: 0.6 },
  methods: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  method: {
    flexGrow: 1,
    flexBasis: 120,
    borderRadius: ws.radiusMd,
    borderWidth: 1,
    borderColor: ws.glassBorder,
    backgroundColor: "#ffffff",
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 4,
  },
  methodActive: { borderColor: ws.gold500, backgroundColor: "rgba(204,159,47,0.10)" },
  methodLabel: { color: ws.navy200, fontSize: 12, fontWeight: "600" },
  methodLabelActive: { color: ws.navy950 },
  methodHint: { color: ws.inkFaint, fontSize: 10 },
  phoneRow: {
    flexDirection: "row",
    alignItems: "center",
    height: 46,
    borderRadius: ws.radiusMd,
    borderWidth: 1,
    borderColor: ws.glassBorder,
    backgroundColor: "#ffffff",
    overflow: "hidden",
  },
  phonePrefix: {
    color: ws.navy200,
    fontSize: 13,
    fontWeight: "600",
    paddingHorizontal: 12,
    borderRightWidth: 1,
    borderRightColor: ws.glassBorderSoft,
  },
  phoneInput: { flex: 1, color: ws.ink, fontSize: 14, paddingHorizontal: 12 },
  help: { color: ws.inkMuted, fontSize: 11, lineHeight: 16, marginTop: 7 },
  primary: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderRadius: ws.radiusFull,
    backgroundColor: ws.gold500,
    paddingVertical: 13,
    paddingHorizontal: 18,
    marginTop: 16,
  },
  primaryText: { color: ws.navy950, fontSize: 13, fontWeight: "700" },
  secondary: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    borderRadius: ws.radiusFull,
    borderWidth: 1,
    borderColor: ws.glassBorder,
    backgroundColor: "#ffffff",
    paddingVertical: 11,
    marginTop: 10,
  },
  secondaryText: { color: ws.navy800, fontSize: 12, fontWeight: "600" },
  statusRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 12 },
  statusText: { color: ws.gold300, fontSize: 12, fontWeight: "600" },
  notice: { color: ws.navy200, fontSize: 12, marginTop: 10, lineHeight: 17 },
  errorBox: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    backgroundColor: ws.errorSurface,
    borderRadius: ws.radiusSm,
    padding: 10,
    marginTop: 10,
  },
  errorText: { flex: 1, color: ws.error, fontSize: 12, lineHeight: 17 },
  cancel: { alignSelf: "center", paddingVertical: 10, paddingHorizontal: 14, marginTop: 4 },
  cancelText: { color: ws.inkMuted, fontSize: 12, fontWeight: "600" },
});
