import { useEffect, useState } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { Text } from "./AppText";
import { AppIcon } from "./NavIcon";
import {
  getMerchantPaymentSettings,
  type MerchantPaymentSettings,
} from "../../lib/api";
import { ws } from "./theme";

export interface PaymentCollectionStatus {
  settings: MerchantPaymentSettings | null;
  loading: boolean;
  error: string;
}

/** Reads the business's collection key state without blocking publishing. */
export function usePaymentCollectionStatus(profileId?: number | string | null): PaymentCollectionStatus {
  const [settings, setSettings] = useState<MerchantPaymentSettings | null>(null);
  const [loading, setLoading] = useState(Boolean(profileId));
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    setSettings(null);
    setError("");
    if (!profileId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    getMerchantPaymentSettings()
      .then((next) => {
        if (!cancelled) setSettings(next);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Could not check your payment collection key.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [profileId]);

  return { settings, loading, error };
}

/**
 * Warns the owner that an event can be published now, but ticket money cannot
 * be collected until the PayChangu secret key is saved and verified.
 */
export function PaymentCollectionNotice({ status }: { status: PaymentCollectionStatus }) {
  if (status.loading) {
    return (
      <View style={styles.checkingRow}>
        <ActivityIndicator size="small" color={ws.gold500} />
        <Text style={styles.checkingText}>Checking your payment collection key…</Text>
      </View>
    );
  }

  if (!status.settings) {
    if (!status.error) return null;
    return (
      <View style={styles.warning}>
        <AppIcon name="alert-circle-outline" size={17} color={ws.gold300} />
        <Text style={styles.warningText}>
          Could not check your payment collection key. You can still publish, but no ticket payments will be received
          until your secret key is set in Settings → Security key.
        </Text>
      </View>
    );
  }

  if (status.settings.ownAccountReady) return null;

  const message = !status.settings.keySet
    ? "No payment collection secret key is set. You can publish now, but you will not receive any ticket payments until you add your secret key in Settings → Security key."
    : "Your payment collection secret key is not verified. You can publish now, but you will not receive any ticket payments until it is verified in Settings → Security key.";

  return (
    <View style={styles.warning}>
      <AppIcon name="alert-circle-outline" size={17} color={ws.gold300} />
      <Text style={styles.warningText}>{message}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  checkingRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 12 },
  checkingText: { color: ws.inkMuted, fontSize: 12 },
  warning: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    marginTop: 12,
    borderRadius: ws.radiusMd,
    borderWidth: 1,
    borderColor: "rgba(204,159,47,0.45)",
    backgroundColor: "#fff8e6",
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  warningText: { flex: 1, color: "#6b4a00", fontSize: 12, lineHeight: 17 },
});
