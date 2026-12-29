import { createElement } from "react";
import { Platform, StyleSheet, View } from "react-native";
import { Text } from "./AppText";
import DateTimePicker, { type DateTimePickerEvent } from "@react-native-community/datetimepicker";
import { ws } from "./theme";

/**
 * Date and time inputs for workspace forms.
 * Phones and tablets get the native date/time picker.
 * Web gets the browser's own date/time picker.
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

function PickerBox({
  label,
  value,
  placeholder,
  hint,
  error,
  style,
  children,
}: {
  label?: string;
  value: string;
  placeholder: string;
  hint?: string;
  error?: string | null;
  style?: object;
  children: React.ReactNode;
}) {
  return (
    <View style={styles.field}>
      {label ? <Text style={styles.label}>{label}</Text> : null}
      <View style={[styles.box, style as never, error ? styles.boxError : null]}>
        {children}
        <Text
          style={[
            styles.value,
            !value && styles.placeholder,
            Platform.OS === "web" && styles.valueHidden,
          ]}
          numberOfLines={1}
        >
          {value || placeholder}
        </Text>
      </View>
      {error ? <Text style={styles.error}>{error}</Text> : hint ? <Text style={styles.hint}>{hint}</Text> : null}
    </View>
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
  if (Platform.OS === "web") {
    return (
      <PickerBox label={label} value={value} placeholder={placeholder} hint={hint} error={error} style={style}>
        {createElement("input", {
          type: "date",
          value,
          min: minimumDate ? dateValue(minimumDate) : undefined,
          "aria-label": label ?? placeholder,
          onChange: (event: { currentTarget: { value: string } }) => onChange(event.currentTarget.value),
          style: {
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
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
      </PickerBox>
    );
  }

  const parsed = parseDate(value);
  const pickerValue = parsed ?? minimumDate ?? new Date();

  return (
    <PickerBox label={label} value={value} placeholder={placeholder} hint={hint} error={error} style={style}>
      <View style={styles.nativePickerWrap}>
        <DateTimePicker
          value={pickerValue}
          mode="date"
          display="default"
          minimumDate={minimumDate}
          onChange={(event: DateTimePickerEvent, next?: Date) => {
            if (event.type === "set" && next) onChange(dateValue(next));
          }}
        />
      </View>
    </PickerBox>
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
  if (Platform.OS === "web") {
    return (
      <PickerBox label={label} value={value} placeholder={placeholder} hint={hint} error={error} style={style}>
        {createElement("input", {
          type: "time",
          value,
          "aria-label": label ?? placeholder,
          onChange: (event: { currentTarget: { value: string } }) => onChange(event.currentTarget.value.slice(0, 5)),
          style: {
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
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
      </PickerBox>
    );
  }

  const parsed = parseTime(value);
  const pickerValue = parsed ?? new Date();

  return (
    <PickerBox label={label} value={value} placeholder={placeholder} hint={hint} error={error} style={style}>
      <View style={styles.nativePickerWrap}>
        <DateTimePicker
          value={pickerValue}
          mode="time"
          display="default"
          is24Hour
          onChange={(event: DateTimePickerEvent, next?: Date) => {
            if (event.type === "set" && next) onChange(timeValue(next));
          }}
        />
      </View>
    </PickerBox>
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
  },
  boxError: { borderColor: ws.error },
  value: { color: ws.ink, fontSize: 14, paddingHorizontal: 12, paddingVertical: 10 },
  valueHidden: { opacity: 0 },
  placeholder: { color: "#8a97a8" },
  nativePickerWrap: { paddingHorizontal: 8, paddingVertical: 4 },
  hint: { color: ws.inkMuted, fontSize: 11, marginTop: 5 },
  error: { color: ws.error, fontSize: 11, marginTop: 5 },
});
