import { LinearGradient } from "expo-linear-gradient";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View
} from "react-native";
import { Text } from "./AppText";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { listBusinessTypes } from "../../lib/api";
import { BrandLockup } from "./BrandLockup";
import { ws } from "./theme";

type Venture = { slug: string; label: string; hint?: string };

/** Shown until /api/business-types answers, or if it cannot be reached. */
const SIGNUP_VENTURES: Venture[] = [
  { slug: "event-organizer", label: "Event Organizer" },
  { slug: "bus-operator", label: "Bus Operator" },
  { slug: "flight-operator", label: "Airline / Flight Operator" },
  { slug: "tour-operator", label: "Tourism / Tour Operator" },
  { slug: "parcel-operator", label: "Courier / Parcel Operator" },
];

interface BusinessTypePickerProps {
  busy: boolean;
  /** Saves the picked business type and opens the workspace. */
  onChoose: (slug: string) => Promise<void>;
  onSignOut?: () => void;
}

/**
 * The page a signed-in account sees when it has no business type yet — for
 * example a new Google account. The workspace opens only after one is picked.
 */
export function BusinessTypePicker({ busy, onChoose, onSignOut }: BusinessTypePickerProps) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [ventures, setVentures] = useState<Venture[]>(SIGNUP_VENTURES);
  const [selected, setSelected] = useState("");
  const [error, setError] = useState("");

  // The list comes from /api/business-types; the seeded list is the fallback.
  useEffect(() => {
    let cancelled = false;
    listBusinessTypes()
      .then((rows) => {
        if (cancelled || rows.length === 0) return;
        setVentures(
          rows.map<Venture>((row) => ({
            slug: row.slug,
            label: row.name,
            ...(row.description ? { hint: row.description } : {}),
          })),
        );
      })
      .catch(() => {
        // Keep the seeded list when the API is unreachable.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function confirm() {
    setError("");
    if (!selected) {
      setError("Choose your business type first.");
      return;
    }
    try {
      await onChoose(selected);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save your business type. Try again.");
    }
  }

  const cardWidth = width >= 720 ? "48%" : "100%";

  return (
    <LinearGradient colors={[ws.canvasDeep, ws.canvas, ws.canvasEnd]} style={styles.wrap}>
      <View style={styles.glowGold} />
      <ScrollView
        contentContainerStyle={[
          styles.scroll,
          { paddingTop: insets.top + 32, paddingBottom: insets.bottom + 32 },
          width < 360 && { paddingHorizontal: 12 },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={[styles.card, width < 420 && { padding: 18 }]}>
          <View style={styles.brandRow}>
            <BrandLockup markSize={36} fontSize={23} />
          </View>

          <Text style={styles.heading}>Choose your business type</Text>
          <Text style={styles.sub}>
            You are signed in. Pick the business you run and we will set up the right workspace for you. You can
            complete your business details in the next step.
          </Text>

          {error ? (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : null}

          <View style={styles.grid}>
            {ventures.map((item) => {
              const active = selected === item.slug;
              return (
                <Pressable
                  key={item.slug}
                  onPress={() => setSelected(item.slug)}
                  disabled={busy}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: active }}
                  style={[styles.option, { width: cardWidth }, active && styles.optionActive]}
                >
                  <View style={styles.optionTop}>
                    <Text style={[styles.optionText, active && { color: ws.gold300 }]}>{item.label}</Text>
                    <View style={[styles.radio, active && styles.radioActive]}>
                      {active ? <View style={styles.radioDot} /> : null}
                    </View>
                  </View>
                  {item.hint ? <Text style={styles.optionHint}>{item.hint}</Text> : null}
                </Pressable>
              );
            })}
          </View>

          <Pressable
            onPress={confirm}
            disabled={busy || !selected}
            style={[styles.primaryBtn, (busy || !selected) && { opacity: 0.6 }]}
          >
            {busy ? <ActivityIndicator color={ws.onGold} /> : <Text style={styles.primaryText}>Continue</Text>}
          </Pressable>

          {onSignOut ? (
            <Pressable onPress={onSignOut} disabled={busy} style={styles.signOutRow}>
              <Text style={styles.signOutText}>Use another account</Text>
            </Pressable>
          ) : null}
        </View>
      </ScrollView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, overflow: "hidden" },
  glowGold: {
    position: "absolute",
    top: -140,
    right: -80,
    width: 380,
    height: 380,
    borderRadius: 190,
    backgroundColor: "rgba(204,159,47,0.14)",
  },
  scroll: { flexGrow: 1, justifyContent: "center", alignItems: "center", padding: 20 },
  card: {
    width: "100%",
    maxWidth: 640,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: ws.glassBorderSoft,
    borderRadius: ws.radiusXl,
    padding: 28,
  },
  brandRow: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 22 },
  heading: { color: ws.ink, fontSize: 26, fontWeight: "700", letterSpacing: -0.5 },
  sub: { color: ws.inkMuted, fontSize: 14, marginTop: 6, marginBottom: 18, lineHeight: 20 },
  errorBox: {
    backgroundColor: ws.errorSurface,
    borderRadius: ws.radiusMd,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginBottom: 14,
  },
  errorText: { color: "#b3261e", fontSize: 13 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  option: {
    borderRadius: ws.radiusLg,
    borderWidth: 1,
    borderColor: ws.glassBorder,
    backgroundColor: "#f8fafc",
    padding: 16,
    gap: 6,
  },
  optionActive: { borderColor: ws.gold500, backgroundColor: "rgba(204,159,47,0.10)" },
  optionTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  optionText: { color: ws.ink, fontSize: 15, fontWeight: "700" },
  optionHint: { color: ws.inkMuted, fontSize: 12, lineHeight: 17 },
  radio: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: ws.navy300,
    alignItems: "center",
    justifyContent: "center",
  },
  radioActive: { borderColor: ws.gold500 },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: ws.gold500 },
  primaryBtn: {
    height: 48,
    borderRadius: ws.radiusFull,
    backgroundColor: ws.gold500,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 22,
  },
  primaryText: { color: ws.onGold, fontSize: 15, fontWeight: "700" },
  signOutRow: { alignItems: "center", marginTop: 16 },
  signOutText: { color: ws.navy300, fontSize: 13, fontWeight: "600" },
});
