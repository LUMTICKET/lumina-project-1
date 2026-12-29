import type { ReactNode } from "react";
import { Pressable, StyleSheet, TextInput, View } from "react-native";
import { Text } from "./AppText";
import { ws } from "./theme";

/** Small labelled input used by the transport forms. */
export function Field({
  label,
  value,
  onChangeText,
  placeholder,
  keyboardType,
  multiline,
  autoCapitalize,
  hint,
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
  keyboardType?: "default" | "numeric" | "phone-pad" | "email-address";
  multiline?: boolean;
  autoCapitalize?: "none" | "sentences" | "words";
  hint?: string;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor="#8a97a8"
        keyboardType={keyboardType}
        multiline={multiline}
        autoCapitalize={autoCapitalize}
        style={[styles.input, multiline && styles.inputMultiline]}
      />
      {hint ? <Text style={styles.hint}>{hint}</Text> : null}
    </View>
  );
}

/** A row of pill buttons; one option is chosen. */
export function ChoiceRow<T extends string>({
  label,
  options,
  value,
  onChange,
  renderLabel,
}: {
  label?: string;
  options: readonly T[];
  value: T;
  onChange: (value: T) => void;
  renderLabel?: (value: T) => string;
}) {
  return (
    <View style={styles.field}>
      {label ? <Text style={styles.label}>{label}</Text> : null}
      <View style={styles.choiceRow}>
        {options.map((option) => {
          const active = option === value;
          return (
            <Pressable
              key={option}
              onPress={() => onChange(option)}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              style={[styles.choice, active && styles.choiceActive]}
            >
              <Text style={[styles.choiceText, active && styles.choiceTextActive]}>
                {renderLabel ? renderLabel(option) : option}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** Multi-select pills, used for operating days. */
export function DayPicker({
  value,
  onChange,
  options,
  labels,
}: {
  value: string[];
  onChange: (value: string[]) => void;
  options: readonly string[];
  labels: Record<string, string>;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>Operating days</Text>
      <View style={styles.choiceRow}>
        {options.map((option) => {
          const active = value.includes(option);
          return (
            <Pressable
              key={option}
              onPress={() =>
                onChange(active ? value.filter((day) => day !== option) : [...value, option])
              }
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              style={[styles.choice, styles.choiceTight, active && styles.choiceActive]}
            >
              <Text style={[styles.choiceText, active && styles.choiceTextActive]}>{labels[option]}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export function FormSection({
  title,
  action,
  children,
}: {
  title: string;
  /** Accepted for older call sites but not shown: section titles stay clean. */
  description?: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <View style={styles.card}>
      <View style={styles.headRow}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.cardTitle}>{title}</Text>
        </View>
        {action}
      </View>
      <View style={{ marginTop: 4 }}>{children}</View>
    </View>
  );
}

export function Notice({ tone, children }: { tone: "error" | "success" | "warning"; children: string }) {
  return (
    <View
      style={[
        styles.notice,
        tone === "error" && { backgroundColor: ws.errorSurface },
        tone === "success" && { backgroundColor: ws.successSurface },
        tone === "warning" && { backgroundColor: ws.warningSurface },
      ]}
    >
      <Text
        style={[
          styles.noticeText,
          tone === "error" && { color: ws.error },
          tone === "success" && { color: ws.success },
          tone === "warning" && { color: ws.warning },
        ]}
      >
        {children}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  field: { marginTop: 12, width: "100%" },
  label: { color: ws.navy300, fontSize: 11, fontWeight: "600", marginBottom: 6 },
  input: {
    fontFamily: "Poppins_400Regular",
    width: "100%",
    minHeight: 44,
    borderRadius: ws.radiusMd,
    borderWidth: 1,
    borderColor: ws.glassBorder,
    backgroundColor: "#ffffff",
    paddingHorizontal: 12,
    color: ws.ink,
    fontSize: 14,
  },
  inputMultiline: { height: 84, textAlignVertical: "top", paddingTop: 12 },
  hint: { color: ws.inkMuted, fontSize: 11, marginTop: 5 },
  choiceRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  choice: {
    borderRadius: ws.radiusFull,
    borderWidth: 1,
    borderColor: ws.glassBorder,
    paddingHorizontal: 14,
    paddingVertical: 7,
    backgroundColor: "#ffffff",
  },
  choiceTight: { paddingHorizontal: 11 },
  choiceActive: { backgroundColor: ws.gold500, borderColor: ws.gold500 },
  choiceText: { color: ws.ink, fontSize: 12, fontWeight: "600", textTransform: "capitalize" },
  choiceTextActive: { color: ws.navy950 },
  card: {
    backgroundColor: ws.glass,
    borderWidth: 1,
    borderColor: ws.glassBorderSoft,
    borderRadius: ws.radiusXl,
    padding: 18,
  },
  headRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: 10,
  },
  cardTitle: { color: ws.ink, fontSize: 15, fontWeight: "600" },
  cardSub: { color: ws.inkMuted, fontSize: 12, marginTop: 4, lineHeight: 17 },
  notice: {
    borderRadius: ws.radiusMd,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginTop: 12,
  },
  noticeText: { fontSize: 12, lineHeight: 17 },
});
