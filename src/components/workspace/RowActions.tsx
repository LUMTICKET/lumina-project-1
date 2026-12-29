import { ActivityIndicator, Pressable, StyleSheet } from "react-native";
import { Text } from "./AppText";
import { AppIcon, type AppIconName } from "./NavIcon";
import { ws } from "./theme";

type Tone = "neutral" | "danger";

/**
 * One small icon button used for row actions (edit, delete, remove).
 * The icon carries the meaning, the label keeps it clear for everyone else.
 */
export function IconAction({
  icon,
  label,
  onPress,
  tone = "neutral",
  disabled = false,
  busy = false,
}: {
  icon: AppIconName;
  label: string;
  onPress: () => void;
  tone?: Tone;
  disabled?: boolean;
  busy?: boolean;
}) {
  const danger = tone === "danger";
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || busy}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={[
        styles.button,
        danger ? styles.buttonDanger : styles.buttonNeutral,
        (disabled || busy) && { opacity: 0.5 },
      ]}
    >
      {busy ? (
        <ActivityIndicator size="small" color={danger ? ws.error : ws.navy800} />
      ) : (
        <AppIcon name={icon} size={14} color={danger ? ws.error : ws.navy800} />
      )}
      <Text style={[styles.label, danger ? styles.labelDanger : styles.labelNeutral]}>{label}</Text>
    </Pressable>
  );
}

/** Pencil button. Use it on every row that can be changed. */
export function EditAction({
  onPress,
  label = "Edit",
  disabled = false,
  busy = false,
}: {
  onPress: () => void;
  label?: string;
  disabled?: boolean;
  busy?: boolean;
}) {
  return <IconAction icon="create-outline" label={busy ? "Opening…" : label} onPress={onPress} disabled={disabled} busy={busy} />;
}

/** Bin button. A `confirm` label makes the second tap obvious before anything is deleted. */
export function DeleteAction({
  onPress,
  label = "Delete",
  confirm = false,
  disabled = false,
  busy = false,
}: {
  onPress: () => void;
  label?: string;
  confirm?: boolean;
  disabled?: boolean;
  busy?: boolean;
}) {
  return (
    <IconAction
      icon={confirm ? "alert-circle-outline" : "trash-outline"}
      label={busy ? "Deleting…" : confirm ? "Tap to confirm" : label}
      onPress={onPress}
      disabled={disabled}
      busy={busy}
      tone="danger"
    />
  );
}

const styles = StyleSheet.create({
  button: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderRadius: ws.radiusFull,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  buttonNeutral: {
    borderColor: ws.glassBorder,
    backgroundColor: "#ffffff",
  },
  buttonDanger: {
    borderColor: "rgba(179,38,30,0.22)",
    backgroundColor: ws.errorSurface,
  },
  label: { fontSize: 12, fontWeight: "600" },
  labelNeutral: { color: ws.navy800 },
  labelDanger: { color: ws.error },
});
