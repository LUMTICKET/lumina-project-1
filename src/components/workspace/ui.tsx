import type { ReactNode } from "react";
import { StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { ws } from "./theme";

export function Card({ children, style }: { children: ReactNode; style?: object }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function PageHeader({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  const { width } = useWindowDimensions();
  return (
    <View style={styles.pageHeader}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={[styles.pageTitle, width < 400 && styles.pageTitleSmall]}>{title}</Text>
        {description ? <Text style={styles.pageDescription}>{description}</Text> : null}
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
