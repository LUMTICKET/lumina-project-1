import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useRouter, useLocalSearchParams } from "expo-router";
import { CameraView, useCameraPermissions } from "expo-camera";
import { Text as AppText } from "../components/workspace/AppText";
import { useWorkspaceSessionContext } from "../hooks/WorkspaceSessionContext";
import { boardPassenger } from "../lib/operations";
import { scanEventTicket, type ScanOutcome } from "../lib/api";
import { useOperationsData } from "../components/workspace/OperationsPanels";
import { useDashboardData } from "../lib/useDashboardData";
import { ws } from "../components/workspace/theme";

export default function ScanScreen() {
  const router = useRouter();
  const session = useWorkspaceSessionContext();
  const params = useLocalSearchParams<{ kind?: string; scheduleId?: string; eventId?: string; entrance?: string }>();
  const kind = (params.kind ?? "event") as "bus" | "event";
  const scheduleId = params.scheduleId ?? "";
  const eventId = params.eventId ?? "";
  const entrance = params.entrance ?? "";

  const [permission, requestPermission] = useCameraPermissions();
  const [scanning, setScanning] = useState(true);
  const [processing, setProcessing] = useState(false);
  const [manualCode, setManualCode] = useState("");
  const [result, setResult] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<ScanOutcome | null>(null);
  const [error, setError] = useState("");
  const handledRef = useRef(false);

  const data = useOperationsData(session);
  const dashboard = useDashboardData(session.token, session.profile?.id ?? null);

  const handleCode = useCallback(
    async (code: string) => {
      if (handledRef.current || processing) return;
      handledRef.current = true;
      setScanning(false);
      setProcessing(true);
      setError("");
      setResult(null);
      setOutcome(null);
      const trimmed = code.trim().toUpperCase();
      try {
        if (kind === "bus") {
          const booking = data.bookings.find(
            (item: any) =>
              (scheduleId ? String(item.scheduleId) === String(scheduleId) : true) &&
              (item.passengers ?? []).some((p: any) => String(p.ticketCode).toUpperCase() === trimmed),
          );
          const passenger = booking?.passengers?.find((p: any) => String(p.ticketCode).toUpperCase() === trimmed);
          if (!booking || !passenger) {
            setResult(`No passenger with ticket ${trimmed} on this trip.`);
          } else if (passenger.boardedAt) {
            setResult(`${passenger.name} is already on board.`);
          } else {
            await boardPassenger(booking.id, passenger.id);
            setResult(`${passenger.name} (seat ${passenger.seatNumber}) is on board.`);
            data.reload();
          }
        } else {
          const res = await scanEventTicket(session.token, eventId, trimmed, entrance.trim() || undefined);
          setOutcome(res);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not check this ticket.");
      } finally {
        setProcessing(false);
      }
    },
    [kind, scheduleId, eventId, entrance, data, session.token, processing],
  );

  useEffect(() => {
    if (!permission) return;
    if (!permission.granted) {
      requestPermission();
    }
  }, [permission, requestPermission]);

  function reset() {
    handledRef.current = false;
    setScanning(true);
    setResult(null);
    setOutcome(null);
    setError("");
  }

  if (kind === "bus" && data.loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={ws.gold500} />
        <AppText style={styles.text}>Loading trip data…</AppText>
      </View>
    );
  }

  if (!permission) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={ws.gold500} />
      </View>
    );
  }
  if (!permission.granted) {
    return (
      <View style={styles.center}>
        <AppText style={styles.text}>Camera access was denied. Allow camera in phone settings.</AppText>
        <Pressable onPress={() => router.back()} style={styles.btn}>
          <AppText style={styles.btnText}>Back</AppText>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} style={styles.backBtn}>
          <AppText style={styles.backText}>← Back</AppText>
        </Pressable>
        <AppText style={styles.title}>
          {kind === "bus" ? "Scan bus ticket" : "Scan event ticket"}
        </AppText>
      </View>

      <View style={styles.cameraWrap}>
        {scanning ? (
          <CameraView
            style={styles.camera}
            barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
            onBarcodeScanned={({ data }: { data: string }) => void handleCode(data)}
          />
        ) : (
          <View style={styles.cameraPlaceholder} />
        )}

        {scanning ? (
          <View style={styles.overlay} pointerEvents="none">
            <View style={styles.frame}>
              <View style={[styles.corner, styles.cornerTL]} />
              <View style={[styles.corner, styles.cornerTR]} />
              <View style={[styles.corner, styles.cornerBL]} />
              <View style={[styles.corner, styles.cornerBR]} />
            </View>
            <AppText style={styles.hint}>Align the QR code inside the square</AppText>
          </View>
        ) : null}
      </View>

      <View style={styles.bottom}>
        {processing ? <ActivityIndicator color={ws.gold500} /> : null}
        {result ? <AppText style={styles.resultText}>{result}</AppText> : null}
        {outcome ? (
          <>
            <AppText style={styles.resultTitle}>
              {outcome.result === "valid"
                ? "Admit customer"
                : outcome.result === "already-scanned"
                  ? "Already scanned — reject duplicate"
                  : outcome.result === "wrong-event"
                    ? "Wrong event — reject"
                    : outcome.result === "cancelled"
                      ? "Cancelled — reject"
                      : outcome.result === "unpaid"
                        ? "Payment not confirmed — reject"
                        : "Invalid ticket — reject"}
            </AppText>
            <AppText style={styles.resultText}>{outcome.message}</AppText>
            {outcome.ticket?.ticketName ? <AppText style={styles.resultText}>{outcome.ticket.ticketName}</AppText> : null}
            {outcome.bookingReference ? <AppText style={styles.resultText}>Order {outcome.bookingReference}</AppText> : null}
          </>
        ) : null}
        {error ? <AppText style={styles.error}>{error}</AppText> : null}

        <View style={styles.manualRow}>
          <TextInput
            value={manualCode}
            onChangeText={setManualCode}
            placeholder="Or type ticket code"
            placeholderTextColor="#8a97a8"
            style={styles.manualInput}
            autoCapitalize="characters"
          />
          <Pressable
            onPress={() => { if (manualCode.trim()) void handleCode(manualCode); }}
            disabled={processing || !manualCode.trim()}
            style={[styles.btn, (processing || !manualCode.trim()) && { opacity: 0.6 }]}
          >
            <AppText style={styles.btnText}>Check</AppText>
          </Pressable>
        </View>

        {!processing && !scanning ? (
          <View style={styles.actions}>
            <Pressable onPress={reset} style={styles.btn}>
              <AppText style={styles.btnText}>Scan another</AppText>
            </Pressable>
            <Pressable onPress={() => router.back()} style={[styles.btn, styles.btnSecondary]}>
              <AppText style={styles.btnText}>Done</AppText>
            </Pressable>
          </View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#000000" },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 16,
    backgroundColor: "rgba(0,0,0,0.6)",
  },
  backBtn: { paddingHorizontal: 8, paddingVertical: 6 },
  backText: { color: "#ffffff", fontSize: 14, fontWeight: "600" },
  title: { color: "#ffffff", fontSize: 16, fontWeight: "700" },
  camera: { flex: 1 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12, padding: 24, backgroundColor: "#f3f5f9" },
  text: { color: "#14213d", fontSize: 14, textAlign: "center" },
  resultBox: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12, padding: 24, backgroundColor: "#f3f5f9" },
  resultTitle: { color: "#14213d", fontSize: 18, fontWeight: "700", textAlign: "center" },
  resultText: { color: "#55607a", fontSize: 14, textAlign: "center" },
  error: { color: "#b00020", fontSize: 14, textAlign: "center" },
  actions: { flexDirection: "row", gap: 12, marginTop: 12 },
  btn: {
    minHeight: 44,
    borderRadius: 24,
    backgroundColor: "#002868",
    paddingHorizontal: 22,
    paddingVertical: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  btnSecondary: { backgroundColor: "#55607a" },
  btnText: { color: "#ffffff", fontSize: 14, fontWeight: "600" },
  cameraWrap: { flex: 1, position: "relative", backgroundColor: "#000000" },
  cameraPlaceholder: { flex: 1, backgroundColor: "#000000" },
  overlay: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: "center",
    justifyContent: "center",
  },
  frame: {
    width: 240,
    height: 240,
    position: "relative",
  },
  corner: {
    position: "absolute",
    width: 36,
    height: 36,
    borderColor: "#ffffff",
  },
  cornerTL: { top: 0, left: 0, borderTopWidth: 4, borderLeftWidth: 4 },
  cornerTR: { top: 0, right: 0, borderTopWidth: 4, borderRightWidth: 4 },
  cornerBL: { bottom: 0, left: 0, borderBottomWidth: 4, borderLeftWidth: 4 },
  cornerBR: { bottom: 0, right: 0, borderBottomWidth: 4, borderRightWidth: 4 },
  hint: { color: "#ffffff", fontSize: 14, marginTop: 24, textAlign: "center" },
  bottom: {
    backgroundColor: "#f3f5f9",
    padding: 16,
    gap: 12,
  },
  manualRow: { flexDirection: "row", gap: 8, alignItems: "center" },
  manualInput: {
    flex: 1,
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#d5dbe6",
    backgroundColor: "#ffffff",
    paddingHorizontal: 12,
    color: "#14213d",
    fontSize: 14,
  },
});
