import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useRouter, useLocalSearchParams } from "expo-router";
import { CameraView, useCameraPermissions } from "expo-camera";
import { Text as AppText } from "../components/workspace/AppText";
import { useWorkspaceSessionContext } from "../hooks/WorkspaceSessionContext";
import { boardPassenger } from "../lib/operations";
import { apiRequest, scanEventTicket, scanFlightBoarding, type ScanOutcome } from "../lib/api";
import { useOperationsData } from "../components/workspace/OperationsPanels";
import { ws } from "../components/workspace/theme";

type ScanResult = {
  ok: boolean;
  title: string;
  lines: string[];
};

const FLIGHT_TITLES: Record<string, string> = {
  boarded: "Passenger boarded",
  "already-boarded": "Already boarded — reject",
  invalid: "Invalid boarding pass — reject",
  cancelled: "Booking cancelled — reject",
  "not-checked-in": "Not checked in — reject",
  "wrong-flight": "Wrong flight — reject",
};

function eventTitle(outcome: ScanOutcome): string {
  if (outcome.result === "valid") return "Admit customer";
  if (outcome.result === "already-scanned") return "Already scanned — reject duplicate";
  if (outcome.result === "wrong-event") return "Wrong event — reject";
  if (outcome.result === "cancelled") return "Cancelled — reject";
  if (outcome.result === "unpaid") return "Payment not confirmed — reject";
  return "Invalid ticket — reject";
}

export default function ScanScreen() {
  const router = useRouter();
  const isWeb = Platform.OS === "web";
  const session = useWorkspaceSessionContext();
  const params = useLocalSearchParams<{
    kind?: string;
    scheduleId?: string;
    eventId?: string;
    entrance?: string;
    flightId?: string;
    device?: string;
  }>();
  const kind = (params.kind ?? "event") as "bus" | "event" | "parcel" | "flight";
  const scheduleId = params.scheduleId ?? "";
  const eventId = params.eventId ?? "";
  const entrance = params.entrance ?? "";
  const flightId = params.flightId ?? "";
  const device = params.device ?? "";

  const [permission, requestPermission] = useCameraPermissions();
  const [scanning, setScanning] = useState(true);
  const [processing, setProcessing] = useState(false);
  const [manualCode, setManualCode] = useState("");
  const [result, setResult] = useState<ScanResult | null>(null);
  const [error, setError] = useState("");
  const handledRef = useRef(false);

  const data = useOperationsData(session);

  const handleCode = useCallback(
    async (raw: string) => {
      const trimmed = raw.trim();
      if (!trimmed || handledRef.current || processing) return;
      handledRef.current = true;
      setScanning(false);
      setProcessing(true);
      setError("");
      setResult(null);
      try {
        if (kind === "bus") {
          const code = trimmed.toUpperCase();
          const booking = data.bookings.find(
            (item: any) =>
              (scheduleId ? String(item.scheduleId) === String(scheduleId) : true) &&
              (item.passengers ?? []).some((p: any) => String(p.ticketCode).toUpperCase() === code),
          );
          const passenger = booking?.passengers?.find((p: any) => String(p.ticketCode).toUpperCase() === code);
          if (!booking || !passenger) {
            setResult({ ok: false, title: "Ticket not found", lines: [`No passenger with ticket ${code} on this trip.`] });
          } else if (passenger.boardedAt) {
            setResult({ ok: false, title: "Already on board", lines: [`${passenger.name} is already on board.`] });
          } else {
            await boardPassenger(booking.id, passenger.id);
            setResult({
              ok: true,
              title: "Passenger boarded",
              lines: [`${passenger.name} (seat ${passenger.seatNumber}) is on board.`],
            });
            data.reload();
          }
        } else if (kind === "parcel") {
          const response = await apiRequest<Record<string, unknown>>("/api/validations", {
            method: "POST",
            body: JSON.stringify({ code: trimmed, kind: "parcel", mode: "manual" }),
          });
          const row = (response?.validation ?? response ?? {}) as Record<string, unknown>;
          const status = typeof row.result === "string" ? row.result : "checked";
          const message = typeof row.message === "string" ? row.message : "Handover recorded.";
          setResult({ ok: !/invalid|fail|error|duplicate/i.test(status), title: `Code ${trimmed}`, lines: [message] });
          setManualCode("");
        } else if (kind === "flight") {
          if (!flightId) {
            setResult({ ok: false, title: "No flight chosen", lines: ["Go back and choose the flight first."] });
          } else {
            const outcome = await scanFlightBoarding(Number(flightId), trimmed, device || undefined);
            const lines = [outcome.message];
            if (outcome.passenger?.name) lines.push(`${outcome.passenger.name}${outcome.passenger.seatNumber ? ` · seat ${outcome.passenger.seatNumber}` : ""}`);
            setResult({
              ok: outcome.result === "boarded",
              title: FLIGHT_TITLES[outcome.result] ?? outcome.result.replace(/-/g, " "),
              lines,
            });
          }
          setManualCode("");
        } else {
          const res = await scanEventTicket(session.token, eventId, trimmed.toUpperCase(), entrance.trim() || undefined);
          if (!res) {
            setResult({ ok: false, title: "No result", lines: ["The server did not return a ticket result. Try again."] });
          } else {
            const lines = [res.message];
            if (res.ticket?.ticketName) lines.push(res.ticket.ticketName);
            if (res.ticket?.reference) lines.push(res.ticket.reference);
            if (res.bookingReference) lines.push(`Order ${res.bookingReference}`);
            setResult({ ok: res.result === "valid", title: eventTitle(res), lines });
            setManualCode("");
          }
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not check this code.");
      } finally {
        setProcessing(false);
      }
    },
    [kind, scheduleId, eventId, entrance, flightId, device, data, session.token, processing],
  );

  useEffect(() => {
    if (isWeb || !permission) return;
    if (!permission.granted) requestPermission();
  }, [isWeb, permission, requestPermission]);

  function reset() {
    handledRef.current = false;
    setScanning(true);
    setResult(null);
    setError("");
  }

  function pressScan() {
    const typed = manualCode.trim();
    if (typed) {
      void handleCode(typed);
      return;
    }
    if (!scanning && !processing) {
      reset();
      return;
    }
    setError("Hold the code inside the frame, or type it in the box below.");
  }

  if (kind === "bus" && data.loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={ws.gold500} />
        <AppText style={styles.darkText}>Loading trip data…</AppText>
      </View>
    );
  }

  const title =
    kind === "bus"
      ? "Scan bus ticket"
      : kind === "parcel"
        ? "Scan parcel code"
        : kind === "flight"
          ? "Scan boarding pass"
          : "Scan event ticket";

  const cameraReady = !isWeb && permission?.granted === true;
  const cameraMessage = isWeb
    ? "Camera scanning is available on the mobile app. Type the code below to scan."
    : !permission
      ? "Checking camera permission…"
      : !permission.granted
        ? "Camera access is off. Allow the camera in phone settings, or type the code below."
        : null;

  return (
    <View style={styles.root}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} style={styles.backBtn}>
          <AppText style={styles.backText}>← Back</AppText>
        </Pressable>
        <AppText style={styles.title}>{title}</AppText>
      </View>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={styles.scrollBody}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.cameraCard}>
          {cameraReady ? (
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
                  <AppText style={styles.hint}>Align the QR code inside the frame</AppText>
                </View>
              ) : null}
            </View>
          ) : (
            <View style={styles.cameraOff}>
              {!permission && !isWeb ? <ActivityIndicator color={ws.gold500} /> : null}
              <AppText style={styles.cameraOffText}>{cameraMessage}</AppText>
            </View>
          )}

          <Pressable
            onPress={pressScan}
            disabled={processing}
            style={[styles.scanBtn, processing && { opacity: 0.6 }]}
          >
            {processing ? (
              <ActivityIndicator color={ws.navy950} size="small" />
            ) : (
              <AppText style={styles.scanBtnText}>Scan</AppText>
            )}
          </Pressable>
          <AppText style={styles.scanHint}>
            {scanning && cameraReady
              ? "Automatic scan is on. Press Scan to check a typed code."
              : "Press Scan to check the code you typed."}
          </AppText>

          <TextInput
            value={manualCode}
            onChangeText={setManualCode}
            placeholder="Enter code if auto scan fails"
            placeholderTextColor="#8a97a8"
            style={styles.manualInput}
            autoCapitalize="characters"
            autoCorrect={false}
            returnKeyType="done"
            onSubmitEditing={() => pressScan()}
          />
        </View>

        {processing ? (
          <View style={{ alignItems: "center" }}>
            <ActivityIndicator color={ws.gold500} />
          </View>
        ) : null}

        {result ? (
          <View style={[styles.resultBox, result.ok ? styles.resultOk : styles.resultBad]}>
            <AppText style={styles.resultTitle}>{result.title}</AppText>
            {result.lines.filter(Boolean).map((line, index) => (
              <AppText key={index} style={styles.resultText}>
                {line}
              </AppText>
            ))}
          </View>
        ) : null}
        {error ? <AppText style={styles.error}>{error}</AppText> : null}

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
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#000000" },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: "#14213d",
  },
  backBtn: { paddingHorizontal: 6, paddingVertical: 6 },
  backText: { color: "#ffffff", fontSize: 14, fontWeight: "600" },
  title: { color: "#ffffff", fontSize: 16, fontWeight: "700" },
  scrollBody: { padding: 16, gap: 14, backgroundColor: "#f3f5f9", flexGrow: 1 },
  cameraCard: { backgroundColor: "#ffffff", borderRadius: 16, padding: 12, gap: 10, borderWidth: 1, borderColor: "#e1e6ef" },
  cameraWrap: { position: "relative", borderRadius: 12, overflow: "hidden", backgroundColor: "#000000", height: 320 },
  camera: { flex: 1 },
  cameraPlaceholder: { flex: 1, backgroundColor: "#000000" },
  cameraOff: {
    minHeight: 180,
    borderRadius: 12,
    backgroundColor: "#14213d",
    alignItems: "center",
    justifyContent: "center",
    padding: 20,
    gap: 10,
  },
  cameraOffText: { color: "#ffffff", fontSize: 13, textAlign: "center", lineHeight: 19 },
  overlay: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: "center",
    justifyContent: "center",
  },
  frame: { width: 220, height: 220, position: "relative" },
  corner: { position: "absolute", width: 34, height: 34, borderColor: "#ffffff" },
  cornerTL: { top: 0, left: 0, borderTopWidth: 4, borderLeftWidth: 4 },
  cornerTR: { top: 0, right: 0, borderTopWidth: 4, borderRightWidth: 4 },
  cornerBL: { bottom: 0, left: 0, borderBottomWidth: 4, borderLeftWidth: 4 },
  cornerBR: { bottom: 0, right: 0, borderBottomWidth: 4, borderRightWidth: 4 },
  hint: { color: "#ffffff", fontSize: 13, marginTop: 16, textAlign: "center" },
  scanBtn: {
    minHeight: 46,
    borderRadius: 24,
    backgroundColor: "#f0b429",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 20,
  },
  scanBtnText: { color: "#14213d", fontSize: 15, fontWeight: "700" },
  scanHint: { color: "#55607a", fontSize: 12, textAlign: "center" },
  manualInput: {
    height: 46,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#d5dbe6",
    backgroundColor: "#ffffff",
    paddingHorizontal: 12,
    color: "#14213d",
    fontSize: 14,
  },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12, padding: 24, backgroundColor: "#f3f5f9" },
  darkText: { color: "#14213d", fontSize: 14, textAlign: "center" },
  resultBox: {
    borderRadius: 14,
    padding: 14,
    gap: 4,
    borderWidth: 1,
    backgroundColor: "#ffffff",
  },
  resultOk: { backgroundColor: "#e7f6ec", borderColor: "#2e7d46" },
  resultBad: { backgroundColor: "#fdecea", borderColor: "#b3261e" },
  resultTitle: { color: "#14213d", fontSize: 16, fontWeight: "700" },
  resultText: { color: "#14213d", fontSize: 13 },
  error: { color: "#b00020", fontSize: 13, textAlign: "center" },
  actions: { flexDirection: "row", gap: 12, justifyContent: "center" },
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
});
