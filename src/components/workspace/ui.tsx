import { useState, type ReactNode } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { ws } from "./theme";

export function Card({ children, style }: { children: ReactNode; style?: object }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function PageHeader({
  title,
  action,
}: {
  title: string;
  /** Accepted for older call sites but not shown: page titles stay clean. */
  description?: string;
  action?: ReactNode;
}) {
  const { width } = useWindowDimensions();
  // The mobile top bar already shows the page name, so the title is desktop only.
  if (width < 1024) {
    return action ? (
      <View style={styles.pageHeader}>
        <View style={{ flex: 1 }} />
        {action}
      </View>
    ) : null;
  }
  return (
    <View style={styles.pageHeader}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={styles.pageTitle}>{title}</Text>
      </View>
      {action}
    </View>
  );
}

export function StatCard({
  label,
  value,
  hint,
  featured = false,
  warning = false,
}: {
  label: string;
  value: string;
  hint?: string;
  featured?: boolean;
  warning?: boolean;
}) {
  return (
    <View style={[styles.stat, featured && styles.statFeatured]}>
      <View style={styles.statLabelRow}>
        <View
          style={[
            styles.dot,
            { backgroundColor: warning ? ws.warning : featured ? ws.gold400 : ws.navy300 },
          ]}
        />
        <Text style={styles.statLabel}>{label}</Text>
      </View>
      <Text
        style={[
          styles.statValue,
          warning && { color: ws.warning },
          featured && { color: ws.gold200 },
        ]}
      >
        {value}
      </Text>
      {hint ? <Text style={styles.statHint}>{hint}</Text> : null}
    </View>
  );
}

export function Pill({
  label,
  tone = "neutral",
}: {
  label: string;
  tone?: "neutral" | "gold" | "success" | "error" | "info";
}) {
  const tones: Record<string, { bg: string; fg: string }> = {
    neutral: { bg: ws.glass, fg: ws.inkMuted },
    info: { bg: "rgba(55,98,155,0.10)", fg: ws.navy200 },
    gold: { bg: "rgba(204,159,47,0.14)", fg: ws.gold300 },
    success: { bg: ws.successSurface, fg: ws.success },
    error: { bg: ws.errorSurface, fg: ws.error },
  };
  const t = tones[tone];
  return (
    <View style={[styles.pill, { backgroundColor: t.bg }]}>
      <Text style={[styles.pillText, { color: t.fg }]}>{label}</Text>
    </View>
  );
}

export function StatusPill({ status }: { status: string }) {
  const ok = status === "succeeded";
  const bad = status === "failed" || status === "cancelled" || status === "reversed";
  return <Pill label={ok ? "Paid" : bad ? "Failed" : "Pending"} tone={ok ? "success" : bad ? "error" : "gold"} />;
}

export function Dot({ tone = "gold" }: { tone?: "gold" | "green" | "blue" }) {
  return (
    <View
      style={[
        styles.dot,
        {
          backgroundColor:
            tone === "gold" ? ws.gold400 : tone === "green" ? ws.success : ws.navy300,
        },
      ]}
    />
  );
}

export interface SelectOption {
  value: string;
  label: string;
  hint?: string;
}

/**
 * A dropdown for values that come from records the owner already saved
 * (buses, routes, drivers, terminals). No typing needed.
 */
export function Select({
  label,
  value,
  options,
  placeholder = "Choose one",
  emptyNote = "Nothing to choose yet.",
  onChange,
}: {
  label: string;
  value: string;
  options: SelectOption[];
  placeholder?: string;
  emptyNote?: string;
  onChange: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const current = options.find((option) => option.value === value);

  return (
    <View style={{ marginTop: 6 }}>
      <Text style={styles.selectLabel}>{label}</Text>
      <Pressable
        onPress={() => setOpen(true)}
        style={styles.selectButton}
        accessibilityLabel={`Choose ${label}`}
        accessibilityRole="button"
      >
        <Text style={[styles.selectValue, !current && { color: ws.navy300 }]} numberOfLines={1}>
          {current ? current.label : placeholder}
        </Text>
        <Text style={styles.selectCaret}>▾</Text>
      </Pressable>

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <View style={styles.selectBackdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setOpen(false)} />
          <View style={styles.selectSheet}>
            <Text style={styles.selectSheetTitle}>{label}</Text>
            {options.length === 0 ? (
              <Text style={styles.selectEmpty}>{emptyNote}</Text>
            ) : (
              <ScrollView style={{ maxHeight: 360 }} showsVerticalScrollIndicator={false}>
                {options.map((option) => {
                  const active = option.value === value;
                  return (
                    <Pressable
                      key={option.value}
                      onPress={() => {
                        onChange(option.value);
                        setOpen(false);
                      }}
                      style={[styles.selectRow, active && styles.selectRowActive]}
                    >
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={[styles.selectRowText, active && { fontWeight: "700" }]}>{option.label}</Text>
                        {option.hint ? <Text style={styles.selectRowHint}>{option.hint}</Text> : null}
                      </View>
                      {active ? <Text style={styles.selectCheck}>✓</Text> : null}
                    </Pressable>
                  );
                })}
              </ScrollView>
            )}
            <Pressable onPress={() => setOpen(false)} style={styles.selectClose}>
              <Text style={styles.selectCloseText}>Close</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </View>
  );
}

export function EmptyNote({ children }: { children: string }) {
  return (
    <View style={styles.empty}>
      <Text style={styles.emptyText}>{children}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: ws.glass,
    borderWidth: 1,
    borderColor: ws.glassBorderSoft,
    borderRadius: ws.radiusXl,
    padding: 20,
    overflow: "hidden",
  },
  pageHeader: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 12,
  },
  pageTitle: {
    color: ws.ink,
    fontSize: 30,
    fontWeight: "700",
    letterSpacing: -0.6,
  },
  pageTitleSmall: { fontSize: 23, letterSpacing: -0.4 },
  pageDescription: {
    color: ws.inkMuted,
    fontSize: 14,
    marginTop: 4,
    maxWidth: 640,
    lineHeight: 20,
  },
  stat: {
    backgroundColor: ws.glass,
    borderWidth: 1,
    borderColor: ws.glassBorderSoft,
    borderRadius: ws.radiusLg,
    padding: 18,
    minHeight: 128,
    justifyContent: "space-between",
    flex: 1,
    minWidth: 138,
  },
  statFeatured: {
    borderColor: "rgba(204,159,47,0.45)",
  },
  statLabelRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  statLabel: {
    color: ws.inkMuted,
    fontSize: 12,
    fontWeight: "500",
  },
  statValue: {
    color: ws.ink,
    fontSize: 26,
    fontWeight: "600",
    letterSpacing: -0.5,
    marginTop: 14,
  },
  statHint: {
    color: ws.inkMuted,
    fontSize: 12,
    marginTop: 6,
    lineHeight: 16,
  },
  pill: {
    borderRadius: ws.radiusFull,
    paddingHorizontal: 10,
    paddingVertical: 4,
    alignSelf: "flex-start",
  },
  pillText: {
    fontSize: 11,
    fontWeight: "600",
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  selectLabel: { color: ws.navy300, fontSize: 11, fontWeight: "600", marginBottom: 6 },
  selectButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minHeight: 46,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: ws.glassBorderSoft,
    backgroundColor: "#ffffff",
    paddingHorizontal: 14,
  },
  selectValue: { flex: 1, color: ws.ink, fontSize: 14, fontWeight: "600" },
  selectCaret: { color: ws.navy300, fontSize: 12 },
  selectBackdrop: { flex: 1, backgroundColor: "rgba(9,24,40,0.45)", justifyContent: "center", padding: 22 },
  selectSheet: {
    backgroundColor: "#ffffff",
    borderRadius: 24,
    padding: 18,
    gap: 10,
    maxWidth: 460,
    width: "100%",
    alignSelf: "center",
  },
  selectSheetTitle: { color: ws.ink, fontSize: 16, fontWeight: "700" },
  selectEmpty: { color: ws.inkMuted, fontSize: 13, paddingVertical: 16 },
  selectRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 12,
    paddingHorizontal: 10,
    borderRadius: 12,
  },
  selectRowActive: { backgroundColor: "rgba(204,159,47,0.16)" },
  selectRowText: { color: ws.ink, fontSize: 14 },
  selectRowHint: { color: ws.inkMuted, fontSize: 11, marginTop: 2 },
  selectCheck: { color: ws.gold500, fontSize: 15, fontWeight: "700" },
  selectClose: { alignSelf: "flex-end", paddingHorizontal: 14, paddingVertical: 10 },
  selectCloseText: { color: ws.navy300, fontSize: 13, fontWeight: "600" },
  empty: {
    backgroundColor: "#f8fafc",
    borderRadius: ws.radiusLg,
    paddingVertical: 34,
    paddingHorizontal: 16,
    marginTop: 16,
  },
  emptyText: {
    color: ws.navy200,
    fontSize: 14,
    textAlign: "center",
  },
});
