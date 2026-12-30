import { HeaderBell } from "./NotificationBell";
import { useState, type ReactNode } from "react";
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  useWindowDimensions,
  View,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from "react-native";
import { Text } from "./AppText";
import { AppIcon, type AppIconName } from "./NavIcon";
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
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          {action}
          <HeaderBell />
        </View>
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
  icon,
}: {
  label: string;
  value: string;
  hint?: string;
  featured?: boolean;
  warning?: boolean;
  icon?: AppIconName;
}) {
  return (
    <View style={styles.stat}>
      <View style={styles.statLabelRow}>
        {icon ? (
          <View style={styles.statIcon}>
            <AppIcon name={icon} size={14} color={ws.navy800} />
          </View>
        ) : null}
        <Text style={styles.statLabel}>{label}</Text>
      </View>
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
      <Text style={selectStyles.label}>{label}</Text>
      <Pressable
        onPress={() => setOpen(true)}
        style={selectStyles.button}
        accessibilityLabel={`Choose ${label}`}
        accessibilityRole="button"
      >
        <Text style={[selectStyles.value, !current && { color: ws.inkMuted }]} numberOfLines={1}>
          {current ? current.label : placeholder}
        </Text>
        <Text style={selectStyles.caret}>▾</Text>
      </Pressable>

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <View style={selectStyles.backdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setOpen(false)} />
          <View style={selectStyles.sheet}>
            <Text style={selectStyles.sheetTitle}>{label}</Text>
            {options.length === 0 ? (
              <Text style={selectStyles.empty}>{emptyNote}</Text>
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
                      style={[selectStyles.row, active && selectStyles.rowActive]}
                    >
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={[selectStyles.rowText, active && { fontWeight: "600" }]}>{option.label}</Text>
                        {option.hint ? <Text style={selectStyles.rowHint}>{option.hint}</Text> : null}
                      </View>
                      {active ? <Text style={selectStyles.check}>✓</Text> : null}
                    </Pressable>
                  );
                })}
              </ScrollView>
            )}
            <Pressable onPress={() => setOpen(false)} style={selectStyles.close}>
              <Text style={selectStyles.closeText}>Close</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const selectStyles = StyleSheet.create({
  label: { color: ws.inkMuted, fontSize: 11, fontWeight: "600", marginBottom: 6 },
  button: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minHeight: 46,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: ws.glassBorder,
    backgroundColor: "#ffffff",
    paddingHorizontal: 14,
  },
  value: { flex: 1, color: ws.ink, fontSize: 14, fontWeight: "500" },
  caret: { color: ws.inkMuted, fontSize: 12 },
  backdrop: { flex: 1, backgroundColor: "rgba(20,33,61,0.45)", justifyContent: "center", padding: 22 },
  sheet: {
    backgroundColor: "#ffffff",
    borderRadius: 16,
    padding: 18,
    gap: 10,
    maxWidth: 460,
    width: "100%",
    alignSelf: "center",
  },
  sheetTitle: { color: ws.ink, fontSize: 16, fontWeight: "600" },
  empty: { color: ws.inkMuted, fontSize: 13, paddingVertical: 16 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 12,
    paddingHorizontal: 10,
    borderRadius: 12,
  },
  rowActive: { backgroundColor: ws.blueSurface },
  rowText: { color: ws.ink, fontSize: 14 },
  rowHint: { color: ws.inkMuted, fontSize: 11, marginTop: 2 },
  check: { color: ws.navy950, fontSize: 15, fontWeight: "600" },
  close: { alignSelf: "flex-end", paddingHorizontal: 14, paddingVertical: 10 },
  closeText: { color: ws.inkMuted, fontSize: 13, fontWeight: "600" },
});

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
  icon,
}: {
  label: string;
  onPress: () => void;
  variant?: "navy" | "gold" | "outline" | "danger";
  disabled?: boolean;
  busy?: boolean;
  style?: StyleProp<ViewStyle>;
  icon?: AppIconName;
}) {
  const spinner = variant === "navy" ? "#ffffff" : variant === "gold" ? ws.ink : ws.navy950;
  const iconColor = variant === "navy" ? "#ffffff" : variant === "gold" ? ws.ink : variant === "danger" ? ws.error : ws.navy950;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || busy}
      style={[styles.btn, btnStyles[variant], (disabled || busy) && { opacity: 0.55 }, style]}
    >
      {busy ? (
        <ActivityIndicator color={spinner} size="small" />
      ) : (
        <View style={styles.btnContent}>
          {icon ? <AppIcon name={icon} size={15} color={iconColor} /> : null}
          <Text style={[styles.btnText, btnTextStyles[variant]]}>{label}</Text>
        </View>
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
  statLabelRow: { flexDirection: "row", alignItems: "center", gap: 7 },
  statIcon: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: ws.blueSurface,
    alignItems: "center",
    justifyContent: "center",
  },
  statLabel: {
    flex: 1,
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
  btnContent: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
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
    fontFamily: "Poppins_400Regular",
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
