import { createElement, useEffect, useState } from "react";
import { Modal, Platform, Pressable, StyleSheet, View } from "react-native";
import { Text } from "./AppText";
import DateTimePicker, { type DateTimePickerEvent } from "@react-native-community/datetimepicker";
import { ws } from "./theme";

/**
 * Date and time inputs for workspace forms.
 * Phones and tablets: tap the box to open the native date or time picker.
 * Web: the box itself is the browser's date or time input.
 * Values use "YYYY-MM-DD" for dates and "HH:mm" (24 hour) for times.
 */

function parseDate(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00`);
  return Number.isNaN(date.getTime()) ? null : date;
}

function parseTime(value: string): Date | null {
  const match = /^(\d{1,2}):(\d{2})/.exec(value);
  if (!match) return null;
  const date = new Date();
  date.setHours(Number(match[1]), Number(match[2]), 0, 0);
  return date;
}

function dateValue(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function timeValue(date: Date): string {
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

function todayValue(): string {
  return dateValue(new Date());
}

function FieldFrame({
  label,
  hint,
  error,
  children,
}: {
  label?: string;
  hint?: string;
  error?: string | null;
  children: React.ReactNode;
}) {
  return (
    <View style={styles.field}>
      {label ? <Text style={styles.label}>{label}</Text> : null}
      {children}
      {error ? <Text style={styles.error}>{error}</Text> : hint ? <Text style={styles.hint}>{hint}</Text> : null}
    </View>
  );
}

function PickerButton({
  value,
  placeholder,
  error,
  style,
  onPress,
}: {
  value: string;
  placeholder: string;
  error?: string | null;
  style?: object;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={[styles.box, style as never, error ? styles.boxError : null]}
      accessibilityRole="button"
    >
      <Text style={[styles.value, !value && styles.placeholder]} numberOfLines={1}>
        {value || placeholder}
      </Text>
      <Text style={styles.chevron}>▾</Text>
    </Pressable>
  );
}

function NativePickerSheet({
  visible,
  mode,
  value,
  minimumDate,
  onCancel,
  onDone,
}: {
  visible: boolean;
  mode: "date" | "time";
  value: Date;
  minimumDate?: Date;
  onCancel: () => void;
  onDone: (next: Date) => void;
}) {
  const [draft, setDraft] = useState<Date>(value);

  // Start from the current field value each time the picker opens.
  useEffect(() => {
    if (visible) setDraft(value);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  if (Platform.OS === "android") {
    if (!visible) return null;
    return (
      <DateTimePicker
        value={value}
        mode={mode}
        display="default"
        is24Hour={mode === "time"}
        minimumDate={mode === "date" ? minimumDate : undefined}
        onChange={(event: DateTimePickerEvent, next?: Date) => {
          if (event.type === "set" && next) onDone(next);
          else onCancel();
        }}
      />
    );
  }

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <View style={styles.modalBackdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onCancel} />
        <View style={styles.sheet}>
          <Text style={styles.sheetTitle}>{mode === "date" ? "Choose a date" : "Choose a time"}</Text>
          <DateTimePicker
            value={draft}
            mode={mode}
            display="spinner"
            is24Hour={mode === "time"}
            minimumDate={mode === "date" ? minimumDate : undefined}
            onChange={(_event: DateTimePickerEvent, next?: Date) => {
              if (next) setDraft(next);
            }}
          />
          <View style={styles.sheetActions}>
            <Pressable onPress={onCancel} style={[styles.sheetBtn, styles.sheetBtnGhost]}>
              <Text style={styles.sheetBtnGhostText}>Cancel</Text>
            </Pressable>
            <Pressable onPress={() => onDone(draft)} style={[styles.sheetBtn, styles.sheetBtnPrimary]}>
              <Text style={styles.sheetBtnPrimaryText}>Done</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

export function DateField({
  label,
  value,
  onChange,
  placeholder = "Select date",
  minimumDate,
  hint,
  error,
  style,
}: {
  label?: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  minimumDate?: Date;
  hint?: string;
  error?: string | null;
  style?: object;
}) {
  const [open, setOpen] = useState(false);

  if (Platform.OS === "web") {
    return (
      <FieldFrame label={label} hint={hint} error={error}>
        <View style={[styles.box, style as never, error ? styles.boxError : null]}>
          {createElement("input", {
            type: "date",
            value,
            min: minimumDate ? dateValue(minimumDate) : undefined,
            "aria-label": label ?? placeholder,
            onChange: (event: { currentTarget: { value: string } }) => onChange(event.currentTarget.value),
            style: {
              width: "100%",
              height: 44,
              border: "none",
              outline: "none",
              background: "transparent",
              color: ws.ink,
              fontFamily: "inherit",
              fontSize: 14,
              padding: "0 12px",
              boxSizing: "border-box",
              cursor: "pointer",
            },
          })}
        </View>
      </FieldFrame>
    );
  }

  const parsed = parseDate(value);
  const pickerValue = parsed ?? minimumDate ?? new Date();

  return (
    <FieldFrame label={label} hint={hint} error={error}>
      <PickerButton
        value={value}
        placeholder={placeholder}
        error={error}
        style={style}
        onPress={() => setOpen(true)}
      />
      <NativePickerSheet
        visible={open}
        mode="date"
        value={pickerValue}
        minimumDate={minimumDate}
        onCancel={() => setOpen(false)}
        onDone={(next) => {
          setOpen(false);
          onChange(dateValue(next));
        }}
      />
    </FieldFrame>
  );
}

export function TimeField({
  label,
  value,
  onChange,
  placeholder = "Select time",
  hint,
  error,
  style,
}: {
  label?: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  hint?: string;
  error?: string | null;
  style?: object;
}) {
  const [open, setOpen] = useState(false);

  if (Platform.OS === "web") {
    return (
      <FieldFrame label={label} hint={hint} error={error}>
        <View style={[styles.box, style as never, error ? styles.boxError : null]}>
          {createElement("input", {
            type: "time",
            value,
            "aria-label": label ?? placeholder,
            onChange: (event: { currentTarget: { value: string } }) => onChange(event.currentTarget.value.slice(0, 5)),
            style: {
              width: "100%",
              height: 44,
              border: "none",
              outline: "none",
              background: "transparent",
              color: ws.ink,
              fontFamily: "inherit",
              fontSize: 14,
              padding: "0 12px",
              boxSizing: "border-box",
              cursor: "pointer",
            },
          })}
        </View>
      </FieldFrame>
    );
  }

  const parsed = parseTime(value);
  const pickerValue = parsed ?? new Date();

  return (
    <FieldFrame label={label} hint={hint} error={error}>
      <PickerButton
        value={value}
        placeholder={placeholder}
        error={error}
        style={style}
        onPress={() => setOpen(true)}
      />
      <NativePickerSheet
        visible={open}
        mode="time"
        value={pickerValue}
        onCancel={() => setOpen(false)}
        onDone={(next) => {
          setOpen(false);
          onChange(timeValue(next));
        }}
      />
    </FieldFrame>
  );
}

/** True when a "YYYY-MM-DD" value is a real date. */
export function isValidDateValue(value: string): boolean {
  return parseDate(value) !== null;
}

/** Minimum date for new records, if needed by a form. */
export function todayDateValue(): string {
  return todayValue();
}

const styles = StyleSheet.create({
  field: { marginTop: 12, width: "100%" },
  label: { color: ws.navy300, fontSize: 11, fontWeight: "600", marginBottom: 6 },
  box: {
    width: "100%",
    minHeight: 44,
    borderRadius: ws.radiusMd,
    borderWidth: 1,
    borderColor: ws.glassBorder,
    backgroundColor: "#ffffff",
    justifyContent: "center",
    overflow: "hidden",
    flexDirection: "row",
    alignItems: "center",
  },
  boxError: { borderColor: ws.error },
  value: { flex: 1, color: ws.ink, fontSize: 14, paddingHorizontal: 12, paddingVertical: 10 },
  placeholder: { color: "#8a97a8" },
  chevron: { color: ws.inkMuted, fontSize: 12, paddingRight: 12 },
  hint: { color: ws.inkMuted, fontSize: 11, marginTop: 5 },
  error: { color: ws.error, fontSize: 11, marginTop: 5 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(20,33,61,0.35)",
    justifyContent: "flex-end",
  },
  sheet: {
    backgroundColor: "#ffffff",
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 24,
  },
  sheetTitle: { color: ws.ink, fontSize: 15, fontWeight: "600", textAlign: "center" },
  sheetActions: { flexDirection: "row", gap: 10, marginTop: 10 },
  sheetBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  sheetBtnGhost: { borderWidth: 1, borderColor: ws.glassBorder, backgroundColor: "#ffffff" },
  sheetBtnGhostText: { color: ws.navy800, fontSize: 14, fontWeight: "600" },
  sheetBtnPrimary: { backgroundColor: ws.navy950 },
  sheetBtnPrimaryText: { color: "#ffffff", fontSize: 14, fontWeight: "600" },
});
