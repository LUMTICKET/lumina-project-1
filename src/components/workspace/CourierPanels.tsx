import { useCallback, useEffect, useRef, useState } from "react";
import { View, StyleSheet } from "react-native";
import type { WorkspaceSession } from "../../hooks/useWorkspaceSession";
import { apiRequest } from "../../lib/api";
import { normalizeList } from "../../lib/endpoints";
import { formatPrice } from "../../lib/format";
import { Text } from "./AppText";
import { DateField } from "./DateTimeFields";
import { CameraScanner } from "./EventOpsPanels";
import { SkeletonList } from "./Skeleton";
import { ws } from "./theme";
import { Btn, Card, EmptyNote, FieldBox, FieldInput, PageHeader, Pill, Select, StatCard } from "./ui";

interface Parcel {
  id: number;
  reference: string;
  senderName: string;
  recipientName: string;
  origin: string;
  destination: string;
  weightKg: string | null;
  status: string;
  courierName: string | null;
  amount: number;
  currency: string;
}

interface Rider {
  id: number;
  name: string;
  zone: string | null;
  vehicle: string | null;
  status: string;
  activeParcels: number;
}

/** Loads one list once (the API layer caches it) and reloads after a change. */
function useList<T>(path: string) {
  const [rows, setRows] = useState<T[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    try {
      setError("");
      const payload = await apiRequest<unknown>(path);
      const object = (payload ?? {}) as Record<string, unknown>;
      // These endpoints name their list: { parcels }, { couriers }, { documents }.
      const named = Object.values(object).find(Array.isArray);
      setRows((Array.isArray(payload) ? payload : (named ?? normalizeList(payload))) as T[]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load this page.");
    } finally {
      setLoading(false);
    }
  }, [path]);
  useEffect(() => {
    void load();
  }, [load]);
  return { rows, loading, error, load };
}

/** Sends a form; returns false and keeps the typed values when it fails. */
function useSave() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  async function save(path: string, body: unknown, done: string) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await apiRequest(path, { method: "POST", body: JSON.stringify(body) });
      setNotice(done);
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save.");
      return false;
    } finally {
      setBusy(false);
    }
  }
  return { busy, error, notice, save, setError };
}

function Field({ label, value, onChange, placeholder, numeric }: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  numeric?: boolean;
}) {
  return (
    <FieldBox label={label} style={styles.field}>
      <FieldInput
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        keyboardType={numeric ? "numeric" : "default"}
        accessibilityLabel={label}
      />
    </FieldBox>
  );
}

function Messages({ error, notice }: { error?: string; notice?: string }) {
  return (
    <>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {notice ? <Text style={styles.notice}>{notice}</Text> : null}
    </>
  );
}

const statusTone = (status: string) =>
  status === "delivered" || status === "available" || status === "valid"
    ? "success"
    : status === "failed" || status === "invalid" || status === "duplicate"
      ? "error"
      : "gold";

export function CourierOverview({ session, onNavigate }: { session: WorkspaceSession; onNavigate: (slug: string) => void }) {
  const parcels = useList<Parcel>("/api/parcels");
  const riders = useList<Rider>("/api/couriers");
  const open = parcels.rows.filter((p) => p.status !== "delivered" && p.status !== "failed");
  const fees = parcels.rows.reduce((total, p) => total + Number(p.amount || 0), 0);

  return (
    <View style={styles.page}>
      <PageHeader title="Courier workspace" description={session.profile?.businessName ?? "Parcels, riders and handovers."} />
      <Messages error={parcels.error || riders.error} />
      <View style={styles.row}>
        <StatCard label="Parcels registered" value={String(parcels.rows.length)} />
        <StatCard label="Still to deliver" value={String(open.length)} />
        <StatCard label="Riders available" value={String(riders.rows.filter((r) => r.status === "available").length)} />
        <StatCard label="Delivery fees billed" value={formatPrice(fees, "MWK")} />
      </View>
      <View style={styles.row}>
        <Btn label="Register a parcel" onPress={() => onNavigate("parcels")} />
        <Btn label="Riders" variant="outline" onPress={() => onNavigate("dispatch")} />
        <Btn label="Scan a handover" variant="gold" onPress={() => onNavigate("scanning")} />
      </View>
    </View>
  );
}

const EMPTY_PARCEL = { senderName: "", recipientName: "", origin: "", destination: "", weightKg: "", amount: "", courierId: "" };

export function ParcelsPanel() {
  const parcels = useList<Parcel>("/api/parcels");
  const riders = useList<Rider>("/api/couriers");
  const form = useSave();
  const [value, setValue] = useState(EMPTY_PARCEL);
  const set = (key: keyof typeof EMPTY_PARCEL) => (next: string) => setValue((current) => ({ ...current, [key]: next }));

  async function submit() {
    if (!value.senderName.trim() || !value.recipientName.trim() || !value.origin.trim() || !value.destination.trim()) {
      form.setError("Add the sender, receiver, pick-up and drop-off.");
      return;
    }
    if (!/^\d+$/.test(value.amount.trim())) {
      form.setError("Enter the delivery fee as a whole number of kwacha.");
      return;
    }
    const weight = value.weightKg.trim() ? Number(value.weightKg) : undefined;
    if (weight !== undefined && !(weight >= 0)) {
      form.setError("Weight must be a number, such as 2.5.");
      return;
    }
    const saved = await form.save(
      "/api/parcels",
      {
        senderName: value.senderName.trim(),
        recipientName: value.recipientName.trim(),
        origin: value.origin.trim(),
        destination: value.destination.trim(),
        amount: Number(value.amount),
        ...(weight !== undefined ? { weightKg: weight } : {}),
        ...(value.courierId ? { courierId: Number(value.courierId) } : {}),
      },
      "Parcel registered. Its tracking number is in the list below.",
    );
    if (saved) {
      setValue(EMPTY_PARCEL);
      await parcels.load();
    }
  }

  return (
    <View style={styles.page}>
      <PageHeader title="Parcels" description="Register a parcel and give it to a rider." />
      <Card>
        <Text style={styles.heading}>New parcel</Text>
        <View style={styles.row}>
          <Field label="Sender name" value={value.senderName} onChange={set("senderName")} />
          <Field label="Receiver name" value={value.recipientName} onChange={set("recipientName")} />
          <Field label="Pick-up from" value={value.origin} onChange={set("origin")} placeholder="Town or depot" />
          <Field label="Deliver to" value={value.destination} onChange={set("destination")} placeholder="Town or address" />
          <Field label="Weight (kg)" value={value.weightKg} onChange={set("weightKg")} numeric />
          <Field label="Delivery fee (MWK)" value={value.amount} onChange={set("amount")} numeric />
        </View>
        <Select
          label="Rider"
          value={value.courierId}
          options={riders.rows.map((r) => ({ value: String(r.id), label: r.name }))}
          placeholder="Choose a rider (optional)"
          emptyNote="Add riders on the Riders tab."
          onChange={set("courierId")}
        />
        <Messages error={form.error} notice={form.notice} />
        <Btn label="Register parcel" onPress={() => void submit()} busy={form.busy} />
      </Card>

      <Messages error={parcels.error} />
      {parcels.loading ? <SkeletonList /> : null}
      {!parcels.loading && parcels.rows.length === 0 ? <EmptyNote>No parcels registered yet.</EmptyNote> : null}
      {parcels.rows.map((p) => (
        <Card key={p.id}>
          <View style={styles.between}>
            <Text style={styles.heading}>{p.reference}</Text>
            <Pill label={p.status} tone={statusTone(p.status)} />
          </View>
          <Text style={styles.meta}>{p.origin} → {p.destination} · {p.senderName} to {p.recipientName}</Text>
          <Text style={styles.meta}>
            {formatPrice(Number(p.amount), p.currency)}
            {p.weightKg ? ` · ${p.weightKg} kg` : ""} · {p.courierName ?? "No rider"}
          </Text>
        </Card>
      ))}
    </View>
  );
}

const EMPTY_RIDER = { name: "", zone: "", vehicle: "" };

export function RidersPanel() {
  const riders = useList<Rider>("/api/couriers");
  const form = useSave();
  const [value, setValue] = useState(EMPTY_RIDER);
  const set = (key: keyof typeof EMPTY_RIDER) => (next: string) => setValue((current) => ({ ...current, [key]: next }));

  async function submit() {
    if (!value.name.trim()) {
      form.setError("Enter the rider's name.");
      return;
    }
    const saved = await form.save(
      "/api/couriers",
      { name: value.name.trim(), zone: value.zone.trim() || null, vehicle: value.vehicle.trim() || null },
      "Rider added.",
    );
    if (saved) {
      setValue(EMPTY_RIDER);
      await riders.load();
    }
  }

  return (
    <View style={styles.page}>
      <PageHeader title="Riders" description="The people who carry your parcels, and the areas they cover." />
      <Card>
        <Text style={styles.heading}>Add a rider</Text>
        <View style={styles.row}>
          <Field label="Full name" value={value.name} onChange={set("name")} />
          <Field label="Delivery area" value={value.zone} onChange={set("zone")} placeholder="e.g. Area 47" />
          <Field label="Vehicle" value={value.vehicle} onChange={set("vehicle")} placeholder="Motorbike, van and plate" />
        </View>
        <Messages error={form.error} notice={form.notice} />
        <Btn label="Add rider" onPress={() => void submit()} busy={form.busy} />
      </Card>
      <Messages error={riders.error} />
      {riders.loading ? <SkeletonList /> : null}
      {!riders.loading && riders.rows.length === 0 ? <EmptyNote>No riders added yet.</EmptyNote> : null}
      {riders.rows.map((r) => (
        <Card key={r.id}>
          <View style={styles.between}>
            <Text style={styles.heading}>{r.name}</Text>
            <Pill label={r.status} tone={statusTone(r.status)} />
          </View>
          <Text style={styles.meta}>
            {[r.zone, r.vehicle].filter(Boolean).join(" · ") || "No area or vehicle yet"} · {r.activeParcels} parcels to deliver
          </Text>
        </Card>
      ))}
    </View>
  );
}

export function DeliveryScanPanel() {
  const log = useList<{ id: number; code: string; kind: string; result: string }>("/api/validations");
  const form = useSave();
  const [code, setCode] = useState("");
  const [camera, setCamera] = useState(false);
  const sending = useRef(false);
  const scans = log.rows.filter((row) => row.kind === "parcel");

  async function submit(raw: string) {
    const tracking = raw.trim();
    if (!tracking || sending.current) return;
    sending.current = true;
    setCamera(false);
    if (await form.save("/api/validations", { code: tracking, kind: "parcel", mode: "manual" }, "Scan recorded. See the result below.")) {
      setCode("");
      await log.load();
    }
    sending.current = false;
  }

  return (
    <View style={styles.page}>
      <PageHeader title="Handover scanning" description="Check a parcel's tracking number when it changes hands." />
      <Card>
        <Field label="Tracking number" value={code} onChange={setCode} placeholder="LMT-PCL-…" />
        <Messages error={form.error} notice={form.notice} />
        <View style={styles.row}>
          <Btn label="Check parcel" onPress={() => void submit(code)} busy={form.busy} />
          <Btn label="Use camera" variant="outline" onPress={() => setCamera(true)} />
        </View>
        <CameraScanner
          active={camera}
          permissionDenied={false}
          onDenied={() => form.setError("Camera is not available. Type the tracking number.")}
          onCode={(value) => void submit(value)}
          onClose={() => setCamera(false)}
        />
      </Card>
      <Messages error={log.error} />
      {!log.loading && scans.length === 0 ? <EmptyNote>No parcels scanned yet.</EmptyNote> : null}
      {scans.slice(0, 20).map((row) => (
        <Card key={row.id}>
          <View style={styles.between}>
            <Text style={styles.heading}>{row.code}</Text>
            <Pill label={row.result} tone={statusTone(row.result)} />
          </View>
        </Card>
      ))}
    </View>
  );
}

const EMPTY_PAPER = { subject: "", kind: "", expiresAt: "" };

export function CourierPapersPanel() {
  const papers = useList<{ id: number; subject: string; kind: string; expiresAt: string; daysLeft: number }>("/api/compliance");
  const form = useSave();
  const [value, setValue] = useState(EMPTY_PAPER);
  const set = (key: keyof typeof EMPTY_PAPER) => (next: string) => setValue((current) => ({ ...current, [key]: next }));

  async function submit() {
    if (!value.subject.trim() || !value.kind.trim() || !value.expiresAt) {
      form.setError("Add who or what it covers, the document and its expiry date.");
      return;
    }
    if (await form.save("/api/compliance", value, "Document saved.")) {
      setValue(EMPTY_PAPER);
      await papers.load();
    }
  }

  return (
    <View style={styles.page}>
      <PageHeader title="Licences & insurance" description="Rider licences, vehicle registrations and cover, with expiry dates." />
      <Card>
        <Text style={styles.heading}>Add a document</Text>
        <View style={styles.row}>
          <Field label="Rider or vehicle" value={value.subject} onChange={set("subject")} />
          <Field label="Document" value={value.kind} onChange={set("kind")} placeholder="Licence, insurance…" />
        </View>
        <DateField label="Expires on" value={value.expiresAt} onChange={set("expiresAt")} placeholder="Select date" />
        <Messages error={form.error} notice={form.notice} />
        <Btn label="Save document" onPress={() => void submit()} busy={form.busy} />
      </Card>
      <Messages error={papers.error} />
      {!papers.loading && papers.rows.length === 0 ? <EmptyNote>No documents added yet.</EmptyNote> : null}
      {papers.rows.map((d) => (
        <Card key={d.id}>
          <View style={styles.between}>
            <Text style={styles.heading}>{d.subject} · {d.kind}</Text>
            <Pill
              label={d.daysLeft < 0 ? "Expired" : `${d.daysLeft} days left`}
              tone={d.daysLeft < 0 ? "error" : d.daysLeft <= 30 ? "gold" : "success"}
            />
          </View>
          <Text style={styles.meta}>Expires {d.expiresAt}</Text>
        </Card>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { gap: 14 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  between: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" },
  field: { flexGrow: 1, flexBasis: 240 },
  heading: { color: ws.ink, fontSize: 15, fontWeight: "600" },
  meta: { color: ws.inkMuted, fontSize: 12 },
  error: { color: ws.error, backgroundColor: ws.errorSurface, borderRadius: 12, padding: 10, fontSize: 13 },
  notice: { color: ws.success, backgroundColor: ws.successSurface, borderRadius: 12, padding: 10, fontSize: 13 },
});
