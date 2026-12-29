import { useState } from "react";
import { ActivityIndicator, Image, Pressable, StyleSheet, View } from "react-native";
import { Text } from "./AppText";
import { getApiBaseUrl } from "../../lib/api";
import { ws } from "./theme";

/**
 * Turns an image value from the API into something an <Image> can show.
 * Uploaded photos come back as short API paths (/api/events/1/poster?v=...),
 * so on a phone they need the API address in front of them. Data URLs and
 * full https links are used as they are.
 */
export function resolveImageSrc(value?: string | null): string | null {
  if (!value) return null;
  if (value.startsWith("/") && !value.startsWith("//")) return `${getApiBaseUrl()}${value}`;
  return value;
}

export async function pickImageDataUrl(): Promise<{ dataUrl: string | null; error: string }> {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const ImagePicker = require("expo-image-picker") as typeof import("expo-image-picker");
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      return { dataUrl: null, error: "Allow photo access to choose an image." };
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      quality: 0.7,
      allowsEditing: true,
      aspect: [16, 9],
      base64: true,
    });
    if (result.canceled || !result.assets?.length || !result.assets[0].base64) {
      return { dataUrl: null, error: "" };
    }
    return { dataUrl: `data:image/jpeg;base64,${result.assets[0].base64}`, error: "" };
  } catch {
    return { dataUrl: null, error: "Could not open the photo picker on this device. You can add an image link instead." };
  }
}

/**
 * One image upload box used everywhere: event poster, bus trip photo and bus
 * photo. The chosen picture is sent to the API and stored in the database;
 * the preview shows the picture that customers will see on the ticket.
 *
 * value: the current image (a data URL just picked, an /api/... path from the
 * server, an https link, or null). onChange receives the same kinds of value.
 */
export function ImageField({
  label,
  hint,
  value,
  onChange,
  onError,
}: {
  label: string;
  hint?: string;
  value?: string | null;
  onChange: (value: string | null) => void;
  onError?: (message: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const src = resolveImageSrc(value);
  const hasImage = Boolean(src);

  async function choose() {
    setBusy(true);
    const { dataUrl, error } = await pickImageDataUrl();
    setBusy(false);
    if (dataUrl) onChange(dataUrl);
    else if (error) onError?.(error);
  }

  return (
    <View>
      <Text style={styles.label}>{label}</Text>
      {src ? (
        <View style={styles.previewBox}>
          <Image source={{ uri: src }} style={styles.preview} resizeMode="contain" />
        </View>
      ) : (
        <View style={styles.emptyPreview}>
          <Text style={styles.emptyText}>No image yet</Text>
        </View>
      )}
      {hint ? <Text style={styles.hint}>{hint}</Text> : null}
      <View style={styles.row}>
        <Pressable onPress={choose} disabled={busy} style={[styles.btn, busy && { opacity: 0.6 }]}>
          {busy ? (
            <ActivityIndicator color={ws.gold300} size="small" />
          ) : (
            <Text style={styles.btnText}>{hasImage ? "Change image" : "Upload image"}</Text>
          )}
        </Pressable>
        {hasImage ? (
          <Pressable onPress={() => onChange(null)} style={styles.removeBtn}>
            <Text style={styles.removeText}>Remove</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  label: { color: ws.navy300, fontSize: 11, fontWeight: "600", marginTop: 12, marginBottom: 6 },
  previewBox: {
    width: "100%",
    height: 190,
    borderRadius: ws.radiusLg,
    backgroundColor: "#eef3fa",
    borderWidth: 1,
    borderColor: ws.glassBorder,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
  },
  preview: { width: "100%", height: "100%" },
  emptyPreview: {
    width: "100%",
    height: 190,
    borderRadius: ws.radiusLg,
    borderWidth: 1,
    borderColor: ws.glassBorder,
    borderStyle: "dashed",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#f8fafc",
  },
  emptyText: { color: ws.navy300, fontSize: 12, fontWeight: "600" },
  hint: { color: ws.inkMuted, fontSize: 11, marginTop: 6, lineHeight: 16 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, marginTop: 10 },
  btn: {
    borderRadius: ws.radiusFull,
    borderWidth: 1,
    borderColor: ws.glassBorder,
    paddingHorizontal: 16,
    paddingVertical: 9,
    backgroundColor: "#ffffff",
    minHeight: 38,
    justifyContent: "center",
  },
  btnText: { color: ws.gold300, fontSize: 12, fontWeight: "700" },
  removeBtn: { paddingVertical: 6 },
  removeText: { color: ws.error, fontSize: 12, fontWeight: "700" },
});
