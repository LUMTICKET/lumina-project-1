import type { ReactNode } from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  TextInput,
  useWindowDimensions,
  View,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from "react-native";
import { Text } from "./AppText";
import { ws } from "./theme";

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

/** Blue information banner, as on the Payment settings page of the design. */
export function InfoBanner({ children }: { children: string }) {
  return (
    <View style={styles.infoBanner}>
      <Text style={styles.infoBannerText}>{children}</Text>
    </View>
  );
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
    <View style={{ gap: 12 }}>
      <View style={styles.pageHeader}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={[styles.pageTitle, width < 400 && styles.pageTitleSmall]}>{title}</Text>
        </View>
        {action}
      </View>
      {description ? <InfoBanner>{description}</InfoBanner> : null}
    </View>
  );
}

export function StatCard({
  label,
  value,
  hint,
  warning = false,
}: {
  label: string;
  value: string;
  hint?: string;
  featured?: boolean;
  warning?: boolean;
}) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={[styles.statValue, warning && { color: ws.warning }]} numberOfLines={1}>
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
    neutral: { bg: ws.blueSurface, fg: ws.navy950 },
    info: { bg: ws.blueSurface, fg: ws.navy950 },
    gold: { bg: ws.warningSurface, fg: ws.warning },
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

/** Pill button: navy (primary), gold/amber (main action), outline or danger. */
export function Btn({
  label,
  onPress,
  variant = "navy",
  disabled,
  busy,
  style,
}: {
  label: string;
  onPress: () => void;
  variant?: "navy" | "gold" | "outline" | "danger";
  disabled?: boolean;
  busy?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const spinner = variant === "navy" ? "#ffffff" : variant === "gold" ? ws.ink : ws.navy950;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || busy}
      style={[styles.btn, btnStyles[variant], (disabled || busy) && { opacity: 0.55 }, style]}
    >
      {busy ? (
        <ActivityIndicator color={spinner} size="small" />
      ) : (
        <Text style={[styles.btnText, btnTextStyles[variant]]}>{label}</Text>
      )}
    </Pressable>
  );
}

/** Selectable pill chip, as used for gateway, category and day choices in the design. */
export function Chip({
  label,
  active,
  onPress,
}: {
  label: string;
  active?: boolean;
  onPress?: () => void;
}) {
  return (
    <Pressable onPress={onPress} style={[styles.chip, active && styles.chipActive]}>
      <Text style={[styles.chipText, active && styles.chipTextActive]}>{label}</Text>
    </Pressable>
  );
}

/** White rounded card for a table or list, as in the provider design. */
export function TableCard({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.tableCard, style]}>{children}</View>;
}

/** Label-inside-the-border field box from the design forms. */
export function FieldBox({
  label,
  children,
  style,
}: {
  label: string;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[styles.fieldBox, style]}>
      <Text style={styles.fieldLabel}>{label}</Text>
      {children}
    </View>
  );
}

export function FieldInput({ style, multiline, ...rest }: TextInputProps) {
  return (
    <TextInput
      placeholderTextColor="#8a97a8"
      multiline={multiline}
      {...rest}
      style={[styles.fieldInput, multiline && styles.fieldInputMultiline, style]}
    />
  );
}

export const tableStyles = StyleSheet.create({
  headRow: {
    flexDirection: "row",
    alignItems: "center",
    borderBottomWidth: 1,
    borderBottomColor: "#e3e7ef",
  },
  th: { color: ws.inkMuted, fontSize: 12, paddingVertical: 10, paddingHorizontal: 6 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    borderBottomWidth: 1,
    borderBottomColor: "#eef1f7",
  },
  cell: { paddingVertical: 11, paddingHorizontal: 6 },
  td: { color: ws.ink, fontSize: 13 },
  tdStrong: { color: ws.ink, fontSize: 13, fontWeight: "600" },
  tdHint: { color: ws.inkMuted, fontSize: 11, marginTop: 2 },
});

const btnStyles = StyleSheet.create({
  navy: { backgroundColor: ws.navy950, borderColor: ws.navy950 },
  gold: { backgroundColor: ws.gold500, borderColor: ws.gold500 },
  outline: { backgroundColor: "#ffffff", borderColor: ws.navy950 },
  danger: { backgroundColor: "#ffffff", borderColor: ws.error },
});

const btnTextStyles = StyleSheet.create({
  navy: { color: "#ffffff" },
  gold: { color: ws.ink },
  outline: { color: ws.navy950 },
  danger: { color: ws.error },
});

const styles = StyleSheet.create({
  card: {
    backgroundColor: "#ffffff",
    borderRadius: 16,
    padding: 18,
    gap: 10,
    overflow: "hidden",
  },
  infoBanner: {
    backgroundColor: "#e6ebf5",
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  infoBannerText: {
    color: ws.navy950,
    fontSize: 13,
    fontWeight: "500",
    lineHeight: 19,
  },
  pageHeader: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  pageTitle: {
    color: ws.ink,
    fontSize: 22,
    fontWeight: "600",
  },
  pageTitleSmall: { fontSize: 20 },
  stat: {
    backgroundColor: "#ffffff",
    borderRadius: 16,
    padding: 18,
    flex: 1,
    minWidth: 138,
    gap: 4,
  },
  statLabel: {
    color: ws.inkMuted,
    fontSize: 12,
    fontWeight: "400",
  },
  statValue: {
    color: ws.navy950,
    fontSize: 24,
    fontWeight: "700",
  },
  statHint: {
    color: ws.inkMuted,
    fontSize: 12,
    marginTop: 2,
    lineHeight: 16,
  },
  pill: {
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 3,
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
    backgroundColor: "#ffffff",
    borderRadius: 16,
    paddingVertical: 34,
    paddingHorizontal: 16,
  },
  emptyText: {
    color: ws.inkMuted,
    fontSize: 13,
    textAlign: "center",
  },
  btn: {
    minHeight: 44,
    paddingHorizontal: 22,
    borderRadius: 24,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "flex-start",
  },
  btnText: { fontSize: 14, fontWeight: "600" },
  chip: {
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 22,
    backgroundColor: ws.chip,
  },
  chipActive: {
    backgroundColor: ws.navy950,
  },
  chipText: { color: ws.ink, fontSize: 13, fontWeight: "500" },
  chipTextActive: { color: "#ffffff", fontWeight: "600" },
  tableCard: {
    backgroundColor: "#ffffff",
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 4,
  },
  fieldBox: {
    borderWidth: 1,
    borderColor: "#d5dbe6",
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 7,
    backgroundColor: "#ffffff",
    minWidth: 0,
  },
  fieldLabel: { fontSize: 11, color: ws.inkMuted },
  fieldInput: {
    padding: 0,
    marginTop: 2,
    fontSize: 15,
    fontWeight: "500",
    color: ws.ink,
    minHeight: 24,
    ...(Platform.OS === "web" ? ({ outlineStyle: "none" } as object) : null),
  },
  fieldInputMultiline: {
    minHeight: 66,
    paddingTop: 4,
    textAlignVertical: "top",
  },
});
