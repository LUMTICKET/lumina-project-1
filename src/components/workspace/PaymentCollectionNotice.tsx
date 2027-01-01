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

/** Reads the business's collection key state used to gate publishing. */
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

/** Says what is still missing before the owner can pay the fee and publish. */
export function PaymentCollectionNotice({ status, verified }: { status: PaymentCollectionStatus; verified: boolean }) {
  if (status.loading) {
    return (
      <View style={styles.checkingRow}>
        <ActivityIndicator size="small" color={ws.gold500} />
        <Text style={styles.checkingText}>Checking your payment collection key…</Text>
      </View>
    );
  }

  const missing: string[] = [];
  if (!verified) missing.push("get your business verified");
  if (status.settings && !status.settings.ownAccountReady) missing.push("save your PayChangu secret key in Settings → Security key");
  const message = missing.length ? `Before you can pay the fee and publish, ${missing.join(" and ")}.` : status.error;
  if (!message) return null;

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
    borderColor: "rgba(229,161,0,0.45)",
    backgroundColor: "#fff8e6",
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  warningText: { flex: 1, color: "#6b4a00", fontSize: 12, lineHeight: 17 },
});
