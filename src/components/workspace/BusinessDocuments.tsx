import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import * as DocumentPicker from "expo-document-picker";
import {
  listBusinessDocuments,
  uploadBusinessDocument,
  type BusinessDocument,
} from "../../lib/api";
import { Pill } from "./ui";
import { ws } from "./theme";

export const BUSINESS_DOCUMENT_TYPES = [
  { key: "registration_certificate", title: "Business registration certificate" },
  { key: "tax_registration", title: "Tax registration" },
  { key: "owner_id", title: "Owner or director ID" },
  { key: "operating_licence", title: "Operating licence or permit" },
] as const;

interface Props {
  /** Re-load documents when this changes (usually the business profile id). */
  profileId?: number | string | null;
  onDocumentsChange?: (documents: BusinessDocument[]) => void;
}

/**
 * Business verification documents (design: BizDocs).
 * Each row uploads a PDF or image to /api/kyb/documents. Uploaded files are
 * stored with the business profile and reviewed with its KYC submission.
 */
export function BusinessDocuments({ profileId, onDocumentsChange }: Props) {
  const [documents, setDocuments] = useState<BusinessDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyType, setBusyType] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const rows = await listBusinessDocuments();
      setDocuments(rows);
      onDocumentsChange?.(rows);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load your documents.");
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profileId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function pickUpload(type: string, title: string) {
    setError("");
    setNotice("");
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ["application/pdf", "image/jpeg", "image/png", "image/webp"],
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (result.canceled || !result.assets?.[0]) return;
      const asset = result.assets[0];
      const size = asset.size ?? 0;
      if (size > 3_000_000) {
        setError("The file is too large. Use a file under 3 MB.");
        return;
      }
      setBusyType(type);
      const mimeType = asset.mimeType || guessMime(asset.name);
      const webFile = (asset as { file?: File }).file;
      const file =
        Platform.OS === "web" && webFile
          ? webFile
          : { uri: asset.uri, name: asset.name || "document", type: mimeType };
      await uploadBusinessDocument({
        type,
        title,
        fileName: asset.name || "document",
        mimeType,
        file,
      });
      setNotice(`${title} uploaded.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not upload the document.");
    } finally {
      setBusyType("");
    }
  }

  return (
    <View style={{ gap: 10 }}>
      {loading ? (
        <View style={styles.loadingRow}>
          <ActivityIndicator color={ws.gold500} size="small" />
          <Text style={styles.muted}>Loading documents…</Text>
        </View>
      ) : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {notice ? <Text style={styles.notice}>{notice}</Text> : null}

      {BUSINESS_DOCUMENT_TYPES.map((item) => {
        const uploaded = documents.find((doc) => doc.type === item.key);
        const busy = busyType === item.key;
        return (
          <View key={item.key} style={styles.row}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.rowTitle}>{item.title}</Text>
              {uploaded ? (
                <View style={styles.fileRow}>
                  <Pill
                    label={uploaded.status === "approved" ? "Approved" : uploaded.status === "rejected" ? "Rejected" : "Uploaded"}
                    tone={uploaded.status === "approved" ? "success" : uploaded.status === "rejected" ? "error" : "success"}
                  />
                  <Text style={styles.fileName} numberOfLines={1}>
                    {uploaded.fileName || "Uploaded file"}
                  </Text>
                </View>
              ) : (
                <Text style={styles.rowHint}>PDF, JPEG or PNG · up to 3 MB</Text>
              )}
            </View>
            <Pressable
              onPress={() => pickUpload(item.key, item.title)}
              disabled={Boolean(busyType)}
              style={[styles.outlineBtn, busy && { opacity: 0.6 }]}
            >
              {busy ? (
                <ActivityIndicator color={ws.navy950} size="small" />
              ) : (
                <Text style={styles.outlineText}>{uploaded ? "Replace" : "Upload"}</Text>
              )}
            </Pressable>
          </View>
        );
      })}

      <Text style={styles.note}>Required documents depend on country and service.</Text>
    </View>
  );
}

function guessMime(name?: string) {
  const lower = (name ?? "").toLowerCase();
  if (lower.endsWith(".pdf")) return "application/pdf";
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".webp")) return "image/webp";
  return "image/jpeg";
}

const styles = StyleSheet.create({
  loadingRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  muted: { color: ws.inkMuted, fontSize: 12 },
  error: {
    color: ws.error,
    backgroundColor: ws.errorSurface,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 12,
  },
  notice: {
    color: ws.success,
    backgroundColor: ws.successSurface,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 12,
  },
  row: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    borderWidth: 1,
    borderColor: ws.glassBorderSoft,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: "#ffffff",
  },
  rowTitle: { color: ws.ink, fontSize: 14, fontWeight: "600" },
  rowHint: { color: ws.inkMuted, fontSize: 11, marginTop: 3 },
  fileRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 5, flexWrap: "wrap" },
  fileName: { color: ws.inkMuted, fontSize: 11, maxWidth: 200 },
  outlineBtn: {
    minHeight: 44,
    paddingHorizontal: 22,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: ws.navy950,
    backgroundColor: "#ffffff",
    alignItems: "center",
    justifyContent: "center",
  },
  outlineText: { color: ws.navy950, fontSize: 14, fontWeight: "600" },
  note: { color: ws.inkMuted, fontSize: 13, marginTop: 2 },
});
