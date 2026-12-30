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
import { ws } from "./theme";
import { Btn, Card, Chip, EmptyNote, FieldBox, FieldInput, PageHeader, Pill, Select, StatCard } from "./ui";

interface Parcel {
  id: number;
  reference: string;
  serviceId: number | null;
  serviceName: string | null;
  senderName: string;
  senderPhone: string | null;
  recipientName: string;
  recipientPhone: string | null;
  origin: string;
  destination: string;
  pickupAddress: string | null;
  deliveryAddress: string | null;
  category: string | null;
  itemDescription: string | null;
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
        <StatCard label="Published services" value={String(published)} />
        <StatCard label="Parcels registered" value={String(parcels.rows.length)} />
        <StatCard label="Still to deliver" value={String(open.length)} />
        <StatCard label="Delivery fees billed" value={formatPrice(fees, "MWK")} />
      </View>
      <Card>
        <Text style={styles.heading}>Set up your courier services</Text>
        <Text style={styles.meta}>
          Create services with coverage, accepted parcel categories, pricing, delivery estimates and branches. Pay the
          publishing fee once so customers can find and book them. Delivery fees go to your own PayChangu account;
          Lumticket invoices commission on settlement.
        </Text>
        <View style={styles.row}>
          <Btn label="Parcel services" variant="gold" onPress={() => onNavigate("parcel-services")} />
          <Btn label="Open parcel queue" onPress={() => onNavigate("parcels")} />
          <Btn label="Riders" variant="outline" onPress={() => onNavigate("dispatch")} />
          <Btn label="Scan a handover" variant="outline" onPress={() => onNavigate("scanning")} />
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
          {onNavigate ? <Btn label="Go to parcel services" variant="gold" onPress={() => onNavigate("parcel-services")} /> : null}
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
          <Btn label="Calculate price" variant="outline" onPress={() => void calculateQuote()} busy={quoteBusy} disabled={!selectedService} />
          <Btn label="Register shipment" variant="gold" onPress={() => void submit()} busy={form.busy} disabled={!selectedService} />
        </View>
      </Card>

      <Messages error={parcels.error} notice={parcels.loading ? "" : form.notice} />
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

            {nextStatuses.length > 0 ? (
              <View style={styles.row}>
                <Btn
                  label={open ? "Close update" : "Update status"}
                  variant={open ? "outline" : "navy"}
                  onPress={() => (open ? setAction(null) : openAction(parcel))}
                />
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
                  <Btn label="Save update" variant="gold" onPress={() => void submitAction(parcel)} busy={actionBusy === parcel.reference} />
                  <Btn label="Cancel" variant="outline" onPress={() => setAction(null)} disabled={actionBusy === parcel.reference} />
                </View>
              </View>
            ) : null}
          </Card>
        );
      })}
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
});
