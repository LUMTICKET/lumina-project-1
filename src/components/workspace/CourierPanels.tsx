import { useCallback, useEffect, useRef, useState } from "react";
import { View, StyleSheet } from "react-native";
import type { WorkspaceSession } from "../../hooks/useWorkspaceSession";
import { apiRequest, type ParcelServiceRecord } from "../../lib/api";
import { normalizeList } from "../../lib/endpoints";
import { formatPrice } from "../../lib/format";
import { Text } from "./AppText";
import { DateField } from "./DateTimeFields";
import { CameraScanner } from "./EventOpsPanels";
import { SkeletonList } from "./Skeleton";
import { DeleteAction, EditAction } from "./RowActions";
import { ws } from "./theme";
import { Btn, Card, Chip, EmptyNote, FieldBox, FieldInput, PageHeader, Pill, Select, StatCard } from "./ui";

interface Parcel {
  id: number;
  reference: string;
  serviceId: number | null;
  serviceName: string | null;
  senderName: string;
  senderPhone: string | null;
  senderEmail: string | null;
  recipientName: string;
  recipientPhone: string | null;
  recipientEmail: string | null;
  origin: string;
  destination: string;
  pickupAddress: string | null;
  deliveryAddress: string | null;
  category: string | null;
  itemDescription: string | null;
  pickupWindow: string | null;
  deliveryInstructions: string | null;
  declaredValue?: number;
  weightKg: string | null;
  status: string;
  nextStatuses?: string[];
  paymentStatus?: string;
  deliveryAttempts?: number;
  proofOfDelivery?: { receivedBy?: string | null; note?: string | null; deliveredAt?: string | null } | null;
  courierId?: number | null;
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

interface Quote {
  base: number;
  weight: number;
  distance: number;
  pickup: number;
  handling: number;
  insurance: number;
  total: number;
  currency: string;
  billableWeightKg?: number;
}

const CATEGORY_LABELS: Record<string, string> = {
  documents: "Documents",
  clothing: "Clothing",
  electronics: "Electronics",
  food: "Food",
  cosmetics: "Cosmetics",
  books: "Books",
  household: "Household",
  fragile: "Fragile",
  auto_parts: "Auto parts",
  medical_supplies: "Medical supplies",
  general_goods: "General goods",
};

const STATUS_LABELS: Record<string, string> = {
  registered: "Registered",
  "picked-up": "Picked up",
  "in-transit": "In transit",
  "at-branch": "At destination branch",
  "out-for-delivery": "Out for delivery",
  delivered: "Delivered",
  "delivery-failed": "Delivery failed",
  failed: "Failed",
  cancelled: "Cancelled",
  returned: "Returned",
};

const categoryLabel = (value: string | null) => (value ? CATEGORY_LABELS[value] ?? value.replace(/_/g, " ") : "General");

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
  async function save(path: string, body: unknown, done: string, method = "POST") {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await apiRequest(path, { method, body: JSON.stringify(body) });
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

function Field({ label, value, onChange, placeholder, numeric, multiline }: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  numeric?: boolean;
  multiline?: boolean;
}) {
  return (
    <FieldBox label={label} style={styles.field}>
      <FieldInput
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        keyboardType={numeric ? "numeric" : "default"}
        multiline={multiline}
        style={multiline ? styles.multiline : undefined}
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

const statusTone = (status: string): "neutral" | "gold" | "success" | "error" | "info" => {
  if (status === "delivered" || status === "available" || status === "valid") return "success";
  if (status === "delivery-failed" || status === "failed" || status === "cancelled" || status === "invalid" || status === "duplicate") return "error";
  if (status === "registered") return "neutral";
  return "gold";
};

export function CourierOverview({ session, onNavigate }: { session: WorkspaceSession; onNavigate: (slug: string) => void }) {
  const parcels = useList<Parcel>("/api/parcels");
  const riders = useList<Rider>("/api/couriers");
  const services = useList<ParcelServiceRecord>("/api/parcel-services");
  const open = parcels.rows.filter((p) => !["delivered", "cancelled", "returned"].includes(p.status));
  const fees = parcels.rows.reduce((total, p) => total + Number(p.amount || 0), 0);
  const published = services.rows.filter((service) => service.status === "published").length;

  return (
    <View style={styles.page}>
      <PageHeader title="Courier workspace" description={session.profile?.businessName ?? "Parcel services, shipments, riders and handovers."} />
      <Messages error={parcels.error || riders.error || services.error} />
      <View style={styles.row}>
        <StatCard label="Published services" value={String(published)} icon="cloud-upload-outline" />
        <StatCard label="Parcels registered" value={String(parcels.rows.length)} icon="cube-outline" />
        <StatCard label="Still to deliver" value={String(open.length)} icon="truck-outline" />
        <StatCard label="Delivery fees billed" value={formatPrice(fees, "MWK")} icon="cash-outline" />
      </View>
      <Card>
        <Text style={styles.heading}>Set up your courier services</Text>
        <Text style={styles.meta}>
          Create services with coverage, accepted parcel categories, pricing, delivery estimates and branches. Pay the
          publishing fee once so customers can find and book them. Delivery fees go to your own PayChangu account;
          Lumticket invoices commission on settlement.
        </Text>
        <View style={styles.row}>
          <Btn label="Parcel services" icon="cube-outline" variant="gold" onPress={() => onNavigate("parcel-services")} />
          <Btn label="Open parcel queue" icon="truck-outline" onPress={() => onNavigate("parcels")} />
          <Btn label="Riders" icon="create-outline" variant="outline" onPress={() => onNavigate("dispatch")} />
          <Btn label="Scan a handover" icon="eye-outline" variant="outline" onPress={() => onNavigate("scanning")} />
        </View>
      </Card>
    </View>
  );
}

const EMPTY_PARCEL = {
  serviceId: "",
  senderName: "",
  senderPhone: "",
  recipientName: "",
  recipientPhone: "",
  origin: "",
  destination: "",
  pickupAddress: "",
  deliveryAddress: "",
  category: "",
  itemDescription: "",
  weightKg: "",
  declaredValue: "",
  distanceKm: "",
  pickupType: "drop_off",
  pickupWindow: "",
  deliveryInstructions: "",
  courierId: "",
  insured: false,
  addHandling: false,
  paymentStatus: "unpaid",
};

interface ActionState {
  reference: string;
  status: string;
  courierId: string;
  location: string;
  note: string;
  receivedBy: string;
  proofNote: string;
}

interface EditParcelState {
  senderName: string;
  senderPhone: string;
  recipientName: string;
  recipientPhone: string;
  pickupAddress: string;
  deliveryAddress: string;
  itemDescription: string;
  pickupWindow: string;
  deliveryInstructions: string;
  courierId: string;
}

const EMPTY_EDIT_PARCEL: EditParcelState = {
  senderName: "",
  senderPhone: "",
  recipientName: "",
  recipientPhone: "",
  pickupAddress: "",
  deliveryAddress: "",
  itemDescription: "",
  pickupWindow: "",
  deliveryInstructions: "",
  courierId: "",
};

interface TimelineEvent {
  id: number;
  status: string;
  location: string | null;
  note: string | null;
  scannedBy: string | null;
  occurredAt: string;
}

export function ParcelsPanel({ onNavigate }: { onNavigate?: (slug: string) => void } = {}) {
  const parcels = useList<Parcel>("/api/parcels");
  const riders = useList<Rider>("/api/couriers");
  const services = useList<ParcelServiceRecord>("/api/parcel-services");
  const form = useSave();
  const [value, setValue] = useState(EMPTY_PARCEL);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [quoteBusy, setQuoteBusy] = useState(false);
  const [quoteError, setQuoteError] = useState("");
  const [action, setAction] = useState<ActionState | null>(null);
  const [actionBusy, setActionBusy] = useState("");
  const [actionError, setActionError] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [editValue, setEditValue] = useState<EditParcelState>(EMPTY_EDIT_PARCEL);
  const [editBusy, setEditBusy] = useState("");
  const [editError, setEditError] = useState("");
  const [rowError, setRowError] = useState("");
  const [rowNotice, setRowNotice] = useState("");
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null);
  const [deleteBusy, setDeleteBusy] = useState("");
  const [detail, setDetail] = useState<{ reference: string; events: TimelineEvent[] } | null>(null);
  const [detailBusy, setDetailBusy] = useState("");
  const publishedServices = services.rows.filter((service) => service.status === "published");
  const selectedService = publishedServices.find((service) => String(service.id) === value.serviceId) ?? null;
  const set = (key: keyof typeof EMPTY_PARCEL) => (next: string | boolean) =>
    setValue((current) => ({ ...current, [key]: next }));

  function selectService(serviceId: string) {
    const service = publishedServices.find((item) => String(item.id) === serviceId) ?? null;
    setQuote(null);
    setQuoteError("");
    setValue((current) => ({
      ...current,
      serviceId,
      category: service?.acceptedParcelCategories.includes(current.category)
        ? current.category
        : service?.acceptedParcelCategories[0] ?? "",
      origin: current.origin || service?.originCoverage[0] || "",
      destination: current.destination || service?.destinationCoverage[0] || "",
      pickupType: service?.pickupEnabled ? current.pickupType : "drop_off",
    }));
  }

  async function calculateQuote() {
    if (!selectedService) {
      setQuoteError("Choose a published parcel service first.");
      return;
    }
    const weight = Number(value.weightKg);
    if (!Number.isFinite(weight) || weight <= 0) {
      setQuoteError("Enter the parcel weight in kilograms.");
      return;
    }
    setQuoteBusy(true);
    setQuoteError("");
    try {
      const result = await apiRequest<{ quote: Quote }>(`/api/catalog/parcel-services/${selectedService.id}/quote`, {
        method: "POST",
        body: JSON.stringify({
          weightKg: weight,
          ...(selectedService.pricingModel === "distance" ? { distanceKm: Number(value.distanceKm) } : {}),
          pickupType: value.pickupType,
          addHandling: value.addHandling,
          insured: value.insured,
          declaredValue: Number(value.declaredValue || 0),
        }),
      });
      setQuote(result.quote);
    } catch (err) {
      setQuote(null);
      setQuoteError(err instanceof Error ? err.message : "Could not calculate this price.");
    } finally {
      setQuoteBusy(false);
    }
  }

  async function submit() {
    form.setError("");
    setRowError("");
    setRowNotice("");
    if (!selectedService) {
      form.setError("Choose a published parcel service. If you do not have one, create and publish it on Parcel services.");
      return;
    }
    if (!value.senderName.trim() || !value.senderPhone.trim() || !value.recipientName.trim() || !value.recipientPhone.trim()) {
      form.setError("Add both the sender's and receiver's name and phone number.");
      return;
    }
    if (!value.origin.trim() || !value.destination.trim() || !value.deliveryAddress.trim()) {
      form.setError("Add the pick-up place, destination town and delivery address.");
      return;
    }
    if (!value.category) {
      form.setError("Choose the parcel category.");
      return;
    }
    const weight = Number(value.weightKg);
    if (!Number.isFinite(weight) || weight <= 0) {
      form.setError("Enter the parcel weight in kilograms.");
      return;
    }
    if (value.pickupType === "pickup" && !value.pickupAddress.trim()) {
      form.setError("Add the pick-up address for door collection.");
      return;
    }
    const saved = await form.save(
      "/api/parcels",
      {
        serviceId: selectedService.id,
        senderName: value.senderName.trim(),
        senderPhone: value.senderPhone.trim(),
        recipientName: value.recipientName.trim(),
        recipientPhone: value.recipientPhone.trim(),
        origin: value.origin.trim(),
        destination: value.destination.trim(),
        pickupAddress: value.pickupAddress.trim() || null,
        deliveryAddress: value.deliveryAddress.trim(),
        category: value.category,
        itemDescription: value.itemDescription.trim() || null,
        weightKg: weight,
        declaredValue: Number(value.declaredValue || 0),
        ...(selectedService.pricingModel === "distance" ? { distanceKm: Number(value.distanceKm) } : {}),
        pickupType: value.pickupType,
        pickupWindow: value.pickupWindow.trim() || null,
        deliveryInstructions: value.deliveryInstructions.trim() || null,
        addHandling: value.addHandling,
        insured: value.insured,
        ...(value.courierId ? { courierId: Number(value.courierId) } : {}),
        paymentStatus: value.paymentStatus,
      },
      "Shipment registered. Its tracking number is in the list below.",
    );
    if (saved) {
      setValue((current) => ({
        ...EMPTY_PARCEL,
        serviceId: current.serviceId,
        origin: current.origin,
        destination: current.destination,
        category: current.category,
      }));
      setQuote(null);
      await parcels.load();
    }
  }

  function openAction(parcel: Parcel) {
    setActionError("");
    setRowError("");
    setRowNotice("");
    setEditing(null);
    setDeleteConfirm(null);
    setAction({
      reference: parcel.reference,
      status: parcel.nextStatuses?.[0] ?? "",
      courierId: parcel.courierId ? String(parcel.courierId) : "",
      location: "",
      note: "",
      receivedBy: "",
      proofNote: "",
    });
  }

  function openEdit(parcel: Parcel) {
    setAction(null);
    setDeleteConfirm(null);
    setRowError("");
    setRowNotice("");
    setEditError("");
    setEditValue({
      senderName: parcel.senderName ?? "",
      senderPhone: parcel.senderPhone ?? "",
      recipientName: parcel.recipientName ?? "",
      recipientPhone: parcel.recipientPhone ?? "",
      pickupAddress: parcel.pickupAddress ?? "",
      deliveryAddress: parcel.deliveryAddress ?? "",
      itemDescription: parcel.itemDescription ?? "",
      pickupWindow: "",
      deliveryInstructions: "",
      courierId: parcel.courierId ? String(parcel.courierId) : "",
    });
    setEditing(parcel.reference);
  }

  function setEditField(key: keyof EditParcelState, next: string) {
    setEditValue((current) => ({ ...current, [key]: next }));
  }

  async function submitEdit(parcel: Parcel) {
    if (!editValue.senderName.trim() || !editValue.recipientName.trim()) {
      setEditError("Add both the sender's and receiver's name.");
      return;
    }
    setEditBusy(parcel.reference);
    setEditError("");
    setRowError("");
    try {
      await apiRequest(`/api/parcels/${encodeURIComponent(parcel.reference)}`, {
        method: "PATCH",
        body: JSON.stringify({
          senderName: editValue.senderName.trim(),
          senderPhone: editValue.senderPhone.trim() || null,
          recipientName: editValue.recipientName.trim(),
          recipientPhone: editValue.recipientPhone.trim() || null,
          pickupAddress: editValue.pickupAddress.trim() || null,
          deliveryAddress: editValue.deliveryAddress.trim() || null,
          itemDescription: editValue.itemDescription.trim() || null,
          pickupWindow: editValue.pickupWindow.trim() || null,
          deliveryInstructions: editValue.deliveryInstructions.trim() || null,
          courierId: editValue.courierId ? Number(editValue.courierId) : null,
        }),
      });
      setEditing(null);
      setRowNotice(`Parcel ${parcel.reference} updated. The price and payment status did not change.`);
      await parcels.load();
    } catch (err) {
      setEditError(err instanceof Error ? err.message : "Could not update this parcel.");
    } finally {
      setEditBusy("");
    }
  }

  async function openDetail(parcel: Parcel) {
    if (detail?.reference === parcel.reference) {
      setDetail(null);
      return;
    }
    setDetailBusy(parcel.reference);
    setRowError("");
    setRowNotice("");
    setAction(null);
    setEditing(null);
    setDeleteConfirm(null);
    try {
      const result = await apiRequest<{ parcel: Parcel; timeline?: TimelineEvent[] }>(
        `/api/parcels/${encodeURIComponent(parcel.reference)}`,
      );
      setDetail({ reference: parcel.reference, events: result.timeline ?? [] });
    } catch (err) {
      setRowError(err instanceof Error ? err.message : "Could not load this parcel.");
    } finally {
      setDetailBusy("");
    }
  }

  async function deleteParcel(parcel: Parcel) {
    setDeleteBusy(parcel.reference);
    setRowError("");
    setRowNotice("");
    try {
      await apiRequest(`/api/parcels/${encodeURIComponent(parcel.reference)}`, { method: "DELETE" });
      setDeleteConfirm(null);
      setDetail(null);
      setEditing(null);
      setRowNotice(`Parcel ${parcel.reference} deleted.`);
      await parcels.load();
    } catch (err) {
      setRowError(err instanceof Error ? err.message : "Could not delete this parcel.");
    } finally {
      setDeleteBusy("");
    }
  }

  async function submitAction(parcel: Parcel) {
    if (!action) return;
    if (!action.status) {
      setActionError("Choose the next delivery stage.");
      return;
    }
    if (action.status === "delivered" && action.receivedBy.trim().length < 2) {
      setActionError("Enter who received the parcel to complete delivery.");
      return;
    }
    if (action.status === "delivery-failed" && !action.note.trim()) {
      setActionError("Add a reason for the failed delivery attempt.");
      return;
    }
    setActionBusy(parcel.reference);
    setActionError("");
    try {
      await apiRequest(`/api/parcels/${encodeURIComponent(parcel.reference)}/status`, {
        method: "POST",
        body: JSON.stringify({
          status: action.status,
          courierId: action.courierId ? Number(action.courierId) : null,
          ...(action.location.trim() ? { location: action.location.trim() } : {}),
          ...(action.note.trim() ? { note: action.note.trim() } : {}),
          ...(action.receivedBy.trim() ? { receivedBy: action.receivedBy.trim() } : {}),
          ...(action.proofNote.trim() ? { proofNote: action.proofNote.trim() } : {}),
        }),
      });
      form.setError("");
      setAction(null);
      await parcels.load();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Could not update this parcel.");
    } finally {
      setActionBusy("");
    }
  }

  return (
    <View style={styles.page}>
      <PageHeader
        title="Parcels"
        description="Register shipments on your courier services and move every parcel through pick-up, transit, delivery or return."
      />
      <Messages error={form.error} notice={form.notice} />

      {!services.loading && publishedServices.length === 0 ? (
        <Card style={styles.warningCard}>
          <Text style={styles.heading}>Publish a parcel service first</Text>
          <Text style={styles.meta}>
            Shipments are priced from your published courier services. Create your coverage, rates and branches, then
            pay the publishing fee.
          </Text>
          {onNavigate ? <Btn label="Go to parcel services" icon="cube-outline" variant="gold" onPress={() => onNavigate("parcel-services")} /> : null}
        </Card>
      ) : null}

      <Card>
        <Text style={styles.heading}>Register a shipment</Text>
        <Select
          label="Parcel service"
          value={value.serviceId}
          options={publishedServices.map((service) => ({
            value: String(service.id),
            label: service.name,
            hint: `${service.originCoverage.join(", ")} → ${service.destinationCoverage.join(", ")}`,
          }))}
          placeholder="Choose a published service"
          emptyNote="Publish a parcel service first."
          onChange={selectService}
        />
        {selectedService ? (
          <Text style={styles.meta}>
            {selectedService.minimumWeightKg}–{selectedService.maximumWeightKg} kg ·{" "}
            {selectedService.pricingModel === "flat"
              ? `${formatPrice(selectedService.baseFee, "MWK")} flat`
              : selectedService.pricingModel === "distance"
                ? `${formatPrice(selectedService.baseFee, "MWK")} + ${formatPrice(selectedService.perKmFee, "MWK")}/km`
                : `${formatPrice(selectedService.baseFee, "MWK")} + ${formatPrice(selectedService.perKgFee, "MWK")}/kg`}{" "}
            · {selectedService.expectedDeliveryMinDays}–{selectedService.expectedDeliveryMaxDays} days
          </Text>
        ) : null}

        <View style={styles.row}>
          <Field label="Sender name" value={value.senderName} onChange={set("senderName") as (v: string) => void} />
          <Field label="Sender phone" value={value.senderPhone} onChange={set("senderPhone") as (v: string) => void} numeric />
          <Field label="Receiver name" value={value.recipientName} onChange={set("recipientName") as (v: string) => void} />
          <Field label="Receiver phone" value={value.recipientPhone} onChange={set("recipientPhone") as (v: string) => void} numeric />
          <Field label="Pick-up from" value={value.origin} onChange={set("origin") as (v: string) => void} placeholder="Town, city or zone" />
          <Field label="Deliver to" value={value.destination} onChange={set("destination") as (v: string) => void} placeholder="Town, city or zone" />
          <Field label="Weight (kg)" value={value.weightKg} onChange={set("weightKg") as (v: string) => void} numeric placeholder="e.g. 2.5" />
          {selectedService?.pricingModel === "distance" ? (
            <Field label="Distance (km)" value={value.distanceKm} onChange={set("distanceKm") as (v: string) => void} numeric placeholder="e.g. 45" />
          ) : null}
          <Field label="Declared value (MWK)" value={value.declaredValue} onChange={set("declaredValue") as (v: string) => void} numeric placeholder="Optional" />
        </View>

        {selectedService ? (
          <Select
            label="Parcel category"
            value={value.category}
            options={selectedService.acceptedParcelCategories.map((category) => ({ value: category, label: categoryLabel(category) }))}
            placeholder="Choose a category"
            emptyNote="This service has no accepted categories."
            onChange={(next) => set("category")(next)}
          />
        ) : null}

        <View style={styles.row}>
          <Field label="Delivery address / landmark" value={value.deliveryAddress} onChange={set("deliveryAddress") as (v: string) => void} placeholder="Street, area, landmark" />
          <Field label="Pick-up window (optional)" value={value.pickupWindow} onChange={set("pickupWindow") as (v: string) => void} placeholder="e.g. Today, 14:00–17:00" />
        </View>
        <Field label="Item description (optional)" value={value.itemDescription} onChange={set("itemDescription") as (v: string) => void} placeholder="What is inside the parcel?" />

        <Text style={styles.label}>Handover</Text>
        <View style={styles.chipRow}>
          <Chip label="Customer drops off at branch" active={value.pickupType === "drop_off"} onPress={() => set("pickupType")("drop_off")} />
          {selectedService?.pickupEnabled ? (
            <Chip label="Collect from sender" active={value.pickupType === "pickup"} onPress={() => set("pickupType")("pickup")} />
          ) : null}
        </View>
        {value.pickupType === "pickup" ? (
          <Field label="Pick-up address" value={value.pickupAddress} onChange={set("pickupAddress") as (v: string) => void} placeholder="Street, area, landmark" />
        ) : null}

        <Text style={styles.label}>Add-ons</Text>
        <View style={styles.chipRow}>
          {selectedService && selectedService.handlingFee > 0 ? (
            <Chip
              label={`Handling +${formatPrice(selectedService.handlingFee, "MWK")}`}
              active={value.addHandling}
              onPress={() => {
                set("addHandling")(!value.addHandling);
                setQuote(null);
              }}
            />
          ) : null}
          {selectedService && selectedService.insuranceRatePercent > 0 ? (
            <Chip
              label={`Insurance ${selectedService.insuranceRatePercent}% of declared value`}
              active={value.insured}
              onPress={() => {
                set("insured")(!value.insured);
                setQuote(null);
              }}
            />
          ) : null}
          <Chip
            label={value.paymentStatus === "paid" ? "Fee collected now" : "Fee due on delivery / later"}
            active={value.paymentStatus === "paid"}
            onPress={() => set("paymentStatus")(value.paymentStatus === "paid" ? "unpaid" : "paid")}
          />
        </View>

        <Select
          label="Rider (optional)"
          value={value.courierId}
          options={[{ value: "", label: "No rider yet" }, ...riders.rows.map((rider) => ({ value: String(rider.id), label: rider.name, hint: [rider.zone, rider.vehicle].filter(Boolean).join(" · ") }))]}
          placeholder="No rider yet"
          emptyNote="Add riders on the Riders tab."
          onChange={(next) => set("courierId")(next)}
        />

        <Field label="Delivery instructions (optional)" value={value.deliveryInstructions} onChange={set("deliveryInstructions") as (v: string) => void} placeholder="Call on arrival, leave with reception, etc." />

        {quote ? (
          <View style={styles.quoteBox}>
            <Text style={styles.heading}>Price for this shipment</Text>
            <Text style={styles.meta}>Base {formatPrice(quote.base, quote.currency)}{quote.weight ? ` · Weight ${formatPrice(quote.weight, quote.currency)}` : ""}{quote.distance ? ` · Distance ${formatPrice(quote.distance, quote.currency)}` : ""}{quote.pickup ? ` · Pickup ${formatPrice(quote.pickup, quote.currency)}` : ""}{quote.handling ? ` · Handling ${formatPrice(quote.handling, quote.currency)}` : ""}{quote.insurance ? ` · Insurance ${formatPrice(quote.insurance, quote.currency)}` : ""}</Text>
            <Text style={styles.quoteTotal}>{formatPrice(quote.total, quote.currency)}</Text>
          </View>
        ) : null}
        {quoteError ? <Text style={styles.error}>{quoteError}</Text> : null}

        <Messages error={form.error} notice={form.notice} />
        <View style={styles.row}>
          <Btn label="Calculate price" icon="calculator-outline" variant="outline" onPress={() => void calculateQuote()} busy={quoteBusy} disabled={!selectedService} />
          <Btn label="Register shipment" icon="add-outline" variant="gold" onPress={() => void submit()} busy={form.busy} disabled={!selectedService} />
        </View>
      </Card>

      <Messages error={rowError || parcels.error} notice={rowNotice || (parcels.loading ? "" : form.notice)} />
      {parcels.loading ? <SkeletonList /> : null}
      {!parcels.loading && parcels.rows.length === 0 ? <EmptyNote>No parcels registered yet.</EmptyNote> : null}
      {parcels.rows.map((parcel) => {
        const open = action?.reference === parcel.reference;
        const nextStatuses = parcel.nextStatuses ?? [];
        return (
          <Card key={parcel.id}>
            <View style={styles.between}>
              <View style={{ flex: 1, minWidth: 200 }}>
                <Text style={styles.heading}>{parcel.reference}</Text>
                <Text style={styles.meta}>{parcel.serviceName ?? "Walk-in parcel"}</Text>
              </View>
              <Pill label={STATUS_LABELS[parcel.status] ?? parcel.status} tone={statusTone(parcel.status)} />
            </View>
            <Text style={styles.route}>{parcel.origin} → {parcel.destination}</Text>
            <Text style={styles.meta}>
              {parcel.senderName} to {parcel.recipientName} · {categoryLabel(parcel.category)}
              {parcel.weightKg ? ` · ${parcel.weightKg} kg` : ""}
            </Text>
            <Text style={styles.meta}>
              {formatPrice(Number(parcel.amount), parcel.currency)} · {parcel.paymentStatus === "paid" ? "Delivery fee paid" : "Delivery fee unpaid"} ·{" "}
              {parcel.courierName ?? "No rider assigned"}
            </Text>
            {parcel.proofOfDelivery?.receivedBy ? (
              <Text style={styles.meta}>Received by {parcel.proofOfDelivery.receivedBy}{parcel.proofOfDelivery.note ? ` · ${parcel.proofOfDelivery.note}` : ""}</Text>
            ) : null}
            {parcel.status === "delivery-failed" && parcel.deliveryAttempts ? (
              <Text style={styles.meta}>Failed delivery attempts: {parcel.deliveryAttempts}</Text>
            ) : null}

            {nextStatuses.length > 0 || editing !== parcel.reference ? (
              <View style={styles.row}>
                {nextStatuses.length > 0 ? (
                  <Btn
                    label={open ? "Close update" : "Update status"}
                    icon={open ? "close-outline" : "refresh"}
                    variant={open ? "outline" : "navy"}
                    onPress={() => (open ? setAction(null) : openAction(parcel))}
                  />
                ) : null}
                <Btn
                  label={detail?.reference === parcel.reference ? "Hide details" : "View"}
                  icon={detail?.reference === parcel.reference ? "close-outline" : "eye-outline"}
                  variant="outline"
                  onPress={() => void openDetail(parcel)}
                  busy={detailBusy === parcel.reference}
                />
                {!["delivered", "cancelled", "returned"].includes(parcel.status) ? (
                  <EditAction label="Edit parcel" onPress={() => openEdit(parcel)} disabled={editBusy === parcel.reference} />
                ) : null}
                {parcel.status === "registered" && parcel.paymentStatus !== "paid" ? (
                  <DeleteAction
                    label="Delete parcel"
                    confirm={deleteConfirm === parcel.reference}
                    busy={deleteBusy === parcel.reference}
                    onPress={() => {
                      if (deleteConfirm === parcel.reference) void deleteParcel(parcel);
                      else {
                        setDeleteConfirm(parcel.reference);
                        setRowError("");
                        setRowNotice("");
                      }
                    }}
                  />
                ) : null}
              </View>
            ) : null}

            {detail?.reference === parcel.reference ? (
              <View style={styles.actionBox}>
                <Text style={styles.heading}>Shipment timeline</Text>
                {detail.events.length === 0 ? (
                  <Text style={styles.meta}>No timeline events yet.</Text>
                ) : (
                  detail.events.map((event) => (
                    <View key={event.id} style={styles.timelineRow}>
                      <Text style={styles.timelineStatus}>{STATUS_LABELS[event.status] ?? event.status}</Text>
                      <Text style={styles.meta}>
                        {[event.location, event.note].filter(Boolean).join(" · ") || "No location or note"}
                      </Text>
                      <Text style={styles.meta}>
                        {new Date(event.occurredAt).toLocaleString()}
                        {event.scannedBy ? ` · ${event.scannedBy}` : ""}
                      </Text>
                    </View>
                  ))
                )}
              </View>
            ) : null}

            {editing === parcel.reference ? (
              <View style={styles.actionBox}>
                <Text style={styles.heading}>Edit parcel details</Text>
                <Text style={styles.meta}>
                  Price, payment status and parcel weight cannot be changed here. Contact, address and rider changes are saved on the server.
                </Text>
                <View style={styles.row}>
                  <Field label="Sender name" value={editValue.senderName} onChange={(next) => setEditField("senderName", next)} />
                  <Field label="Sender phone" value={editValue.senderPhone} onChange={(next) => setEditField("senderPhone", next)} numeric />
                  <Field label="Receiver name" value={editValue.recipientName} onChange={(next) => setEditField("recipientName", next)} />
                  <Field label="Receiver phone" value={editValue.recipientPhone} onChange={(next) => setEditField("recipientPhone", next)} numeric />
                  <Field label="Pick-up address" value={editValue.pickupAddress} onChange={(next) => setEditField("pickupAddress", next)} placeholder="Street, area, landmark" />
                  <Field label="Delivery address" value={editValue.deliveryAddress} onChange={(next) => setEditField("deliveryAddress", next)} placeholder="Street, area, landmark" />
                  <Field label="Pick-up window" value={editValue.pickupWindow} onChange={(next) => setEditField("pickupWindow", next)} placeholder="e.g. Today, 14:00–17:00" />
                  <Field label="Item description" value={editValue.itemDescription} onChange={(next) => setEditField("itemDescription", next)} placeholder="What is inside the parcel?" />
                </View>
                <Select
                  label="Rider"
                  value={editValue.courierId}
                  options={[{ value: "", label: "No rider assigned" }, ...riders.rows.map((rider) => ({ value: String(rider.id), label: rider.name, hint: [rider.zone, rider.vehicle].filter(Boolean).join(" · ") }))]}
                  placeholder="No rider assigned"
                  emptyNote="Add riders on the Riders tab."
                  onChange={(next) => setEditField("courierId", next)}
                />
                <Field label="Delivery instructions" value={editValue.deliveryInstructions} onChange={(next) => setEditField("deliveryInstructions", next)} placeholder="Call on arrival, leave with reception, etc." multiline />
                {editError ? <Text style={styles.error}>{editError}</Text> : null}
                <View style={styles.row}>
                  <Btn label="Save changes" icon="save-outline" variant="gold" onPress={() => void submitEdit(parcel)} busy={editBusy === parcel.reference} />
                  <Btn label="Cancel" icon="close-outline" variant="outline" onPress={() => setEditing(null)} disabled={editBusy === parcel.reference} />
                </View>
              </View>
            ) : null}

            {open && action ? (
              <View style={styles.actionBox}>
                <Messages error={actionError} />
                <Select
                  label="Next stage"
                  value={action.status}
                  options={nextStatuses.map((status) => ({ value: status, label: STATUS_LABELS[status] ?? status }))}
                  placeholder="Choose the next stage"
                  emptyNote="No further stages."
                  onChange={(next) => setAction((current) => (current ? { ...current, status: next } : current))}
                />
                <Select
                  label="Rider"
                  value={action.courierId}
                  options={[{ value: "", label: "No rider assigned" }, ...riders.rows.map((rider) => ({ value: String(rider.id), label: rider.name, hint: [rider.zone, rider.vehicle].filter(Boolean).join(" · ") }))]}
                  placeholder="No rider assigned"
                  emptyNote="Add riders on the Riders tab."
                  onChange={(next) => setAction((current) => (current ? { ...current, courierId: next } : current))}
                />
                <View style={styles.row}>
                  <Field label="Location (optional)" value={action.location} onChange={(next) => setAction((current) => (current ? { ...current, location: next } : current))} placeholder="Branch, town or hub" />
                  {action.status === "delivered" ? (
                    <>
                      <Field label="Received by (required)" value={action.receivedBy} onChange={(next) => setAction((current) => (current ? { ...current, receivedBy: next } : current))} placeholder="Full name of receiver" />
                      <Field label="Proof note (optional)" value={action.proofNote} onChange={(next) => setAction((current) => (current ? { ...current, proofNote: next } : current))} placeholder="ID checked, parcel condition…" />
                    </>
                  ) : null}
                </View>
                <Field
                  label={action.status === "delivery-failed" ? "Reason for failed delivery (required)" : "Timeline note (optional)"}
                  value={action.note}
                  onChange={(next) => setAction((current) => (current ? { ...current, note: next } : current))}
                  placeholder={action.status === "delivery-failed" ? "Recipient absent, wrong address, refused…" : "Anything the customer should see on tracking"}
                  multiline
                />
                <View style={styles.row}>
                  <Btn label="Save update" icon="save-outline" variant="gold" onPress={() => void submitAction(parcel)} busy={actionBusy === parcel.reference} />
                  <Btn label="Cancel" icon="close-outline" variant="outline" onPress={() => setAction(null)} disabled={actionBusy === parcel.reference} />
                </View>
              </View>
            ) : null}
          </Card>
        );
      })}
    </View>
  );
}

const EMPTY_RIDER = { name: "", zone: "", vehicle: "", status: "available" };

const RIDER_STATUSES = [
  { value: "available", label: "Available" },
  { value: "on-route", label: "On route" },
  { value: "off-duty", label: "Off duty" },
];

export function RidersPanel() {
  const riders = useList<Rider>("/api/couriers");
  const form = useSave();
  const [value, setValue] = useState(EMPTY_RIDER);
  const [editId, setEditId] = useState<number | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<number | null>(null);
  const [deleteBusy, setDeleteBusy] = useState<number | null>(null);
  const [rowError, setRowError] = useState("");
  const [rowNotice, setRowNotice] = useState("");
  const set = (key: keyof typeof EMPTY_RIDER) => (next: string) => setValue((current) => ({ ...current, [key]: next }));

  function startEdit(rider: Rider) {
    setEditId(rider.id);
    setValue({
      name: rider.name,
      zone: rider.zone ?? "",
      vehicle: rider.vehicle ?? "",
      status: rider.status,
    });
    setConfirmDelete(null);
    setRowError("");
    setRowNotice("");
  }

  function cancelEdit() {
    setEditId(null);
    setValue(EMPTY_RIDER);
  }

  async function submit() {
    setRowError("");
    setRowNotice("");
    if (!value.name.trim()) {
      form.setError("Enter the rider's name.");
      return;
    }
    const saved = await form.save(
      editId ? `/api/couriers?id=${editId}` : "/api/couriers",
      {
        name: value.name.trim(),
        zone: value.zone.trim() || null,
        vehicle: value.vehicle.trim() || null,
        status: value.status,
      },
      editId ? "Rider updated." : "Rider added.",
      editId ? "PUT" : "POST",
    );
    if (saved) {
      setEditId(null);
      setValue(EMPTY_RIDER);
      await riders.load();
    }
  }

  async function remove(rider: Rider) {
    if (confirmDelete !== rider.id) {
      setConfirmDelete(rider.id);
      setRowError("");
      setRowNotice("");
      return;
    }
    setDeleteBusy(rider.id);
    setRowError("");
    setRowNotice("");
    try {
      await apiRequest(`/api/couriers?id=${rider.id}`, { method: "DELETE" });
      setConfirmDelete(null);
      if (editId === rider.id) {
        setEditId(null);
        setValue(EMPTY_RIDER);
      }
      setRowNotice("Rider deleted. Their parcels now have no rider assigned. Parcel history is kept.");
      await riders.load();
    } catch (err) {
      setRowError(err instanceof Error ? err.message : "Could not delete this rider.");
    } finally {
      setDeleteBusy(null);
    }
  }

  return (
    <View style={styles.page}>
      <PageHeader title="Riders" description="The people who carry your parcels, and the areas they cover." />
      <Card>
        <Text style={styles.heading}>{editId ? "Edit rider" : "Add a rider"}</Text>
        <View style={styles.row}>
          <Field label="Full name" value={value.name} onChange={set("name")} />
          <Field label="Delivery area" value={value.zone} onChange={set("zone")} placeholder="e.g. Area 47" />
          <Field label="Vehicle" value={value.vehicle} onChange={set("vehicle")} placeholder="Motorbike, van and plate" />
        </View>
        <Select
          label="Rider status"
          value={value.status}
          options={RIDER_STATUSES}
          placeholder="Choose a status"
          emptyNote="No statuses available."
          onChange={set("status")}
        />
        <Messages error={form.error} notice={form.notice} />
        <View style={styles.row}>
          <Btn
            label={editId ? "Save changes" : "Add rider"}
            icon={editId ? "save-outline" : "add-outline"}
            onPress={() => void submit()}
            busy={form.busy}
          />
          {editId ? <Btn label="Cancel edit" icon="close-outline" variant="outline" onPress={cancelEdit} disabled={form.busy} /> : null}
        </View>
      </Card>
      <Messages error={rowError || riders.error} notice={rowNotice} />
      {riders.loading ? <SkeletonList /> : null}
      {!riders.loading && riders.rows.length === 0 ? <EmptyNote>No riders added yet.</EmptyNote> : null}
      {riders.rows.map((r) => (
        <Card key={r.id}>
          <View style={styles.between}>
            <Text style={styles.heading}>{r.name}</Text>
            <Pill label={RIDER_STATUSES.find((item) => item.value === r.status)?.label ?? r.status} tone={statusTone(r.status)} />
          </View>
          <Text style={styles.meta}>
            {[r.zone, r.vehicle].filter(Boolean).join(" · ") || "No area or vehicle yet"} · {r.activeParcels} parcels to deliver
          </Text>
          <View style={styles.row}>
            <EditAction label="Edit rider" onPress={() => startEdit(r)} disabled={deleteBusy === r.id} />
            <DeleteAction
              label="Delete rider"
              confirm={confirmDelete === r.id}
              busy={deleteBusy === r.id}
              onPress={() => void remove(r)}
            />
          </View>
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
          <Btn label="Check parcel" icon="eye-outline" onPress={() => void submit(code)} busy={form.busy} />
          <Btn label="Use camera" icon="eye-outline" variant="outline" onPress={() => setCamera(true)} />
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
        <Btn label="Save document" icon="save-outline" onPress={() => void submit()} busy={form.busy} />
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
  row: { flexDirection: "row", flexWrap: "wrap", gap: 10, alignItems: "flex-end", marginTop: 8 },
  between: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" },
  field: { flexGrow: 1, flexBasis: 220 },
  multiline: { minHeight: 76, textAlignVertical: "top" },
  heading: { color: ws.ink, fontSize: 15, fontWeight: "600" },
  meta: { color: ws.inkMuted, fontSize: 12, marginTop: 3 },
  label: { color: ws.inkMuted, fontSize: 12, fontWeight: "600", marginTop: 10, marginBottom: 4 },
  route: { color: ws.ink, fontSize: 14, fontWeight: "600", marginTop: 6 },
  error: { color: ws.error, backgroundColor: ws.errorSurface, borderRadius: 12, padding: 10, fontSize: 13 },
  notice: { color: ws.success, backgroundColor: ws.successSurface, borderRadius: 12, padding: 10, fontSize: 13 },
  warningCard: { backgroundColor: ws.warningSurface, borderColor: ws.gold400, gap: 6 },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 6 },
  quoteBox: { backgroundColor: ws.blueSurface, borderRadius: 12, padding: 12, marginTop: 10, gap: 4 },
  quoteTotal: { color: ws.navy950, fontSize: 22, fontWeight: "700", marginTop: 2 },
  actionBox: { backgroundColor: ws.canvas, borderRadius: 12, padding: 12, marginTop: 10, borderWidth: 1, borderColor: ws.glassBorderSoft },
  timelineRow: { paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: ws.glassBorderSoft },
  timelineStatus: { color: ws.ink, fontSize: 13, fontWeight: "600" },
});
