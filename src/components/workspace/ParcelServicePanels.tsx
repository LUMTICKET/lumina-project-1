import { useCallback, useEffect, useState } from "react";
import { Image, StyleSheet, View } from "react-native";
import type { WorkspaceSession } from "../../hooks/useWorkspaceSession";
import {
  ApiError,
  archiveParcelService,
  getParcelPublishingPayment,
  getParcelService,
  listParcelServices,
  pauseParcelService,
  publishParcelService,
  resumeParcelService,
  saveParcelService,
  startParcelServicePublishingPayment,
  type ParcelPublishingPayment,
  type ParcelServiceDetail,
  type ParcelServiceReadiness,
  type ParcelServiceRecord,
  type PaymentMethod,
} from "../../lib/api";
import { formatPrice, formatShortDate } from "../../lib/format";
import { Text } from "./AppText";
import { ImageField, resolveImageSrc } from "./ImageField";
import { SkeletonList } from "./Skeleton";
import { AppIcon, type AppIconName } from "./NavIcon";
import { ws } from "./theme";
import { Btn, Card, Chip, EmptyNote, FieldBox, FieldInput, PageHeader, Pill, StatCard } from "./ui";

const CATEGORIES: { value: string; label: string }[] = [
  { value: "documents", label: "Documents" },
  { value: "clothing", label: "Clothing" },
  { value: "electronics", label: "Electronics" },
  { value: "food", label: "Food" },
  { value: "cosmetics", label: "Cosmetics" },
  { value: "books", label: "Books" },
  { value: "household", label: "Household" },
  { value: "fragile", label: "Fragile" },
  { value: "auto_parts", label: "Auto parts" },
  { value: "medical_supplies", label: "Medical supplies" },
  { value: "general_goods", label: "General goods" },
];

const DAYS: { value: string; label: string }[] = [
  { value: "mon", label: "Mon" },
  { value: "tue", label: "Tue" },
  { value: "wed", label: "Wed" },
  { value: "thu", label: "Thu" },
  { value: "fri", label: "Fri" },
  { value: "sat", label: "Sat" },
  { value: "sun", label: "Sun" },
];

const PRICING_MODELS: { value: ParcelServiceRecord["pricingModel"]; label: string; hint: string }[] = [
  { value: "base_per_kg", label: "Base + per kg", hint: "Base fee plus a rate for every kilogram." },
  { value: "flat", label: "Flat fee", hint: "One fixed fee per parcel." },
  { value: "distance", label: "Base + per km", hint: "Base fee plus a rate for the delivery distance." },
];

const STATUS_LABEL: Record<string, string> = {
  draft: "Draft",
  pending_payment: "Payment pending",
  ready_to_publish: "Ready to publish",
  published: "Published",
  paused: "Paused",
  rejected: "Rejected",
  expired: "Expired",
  archived: "Archived",
};

function statusTone(status: string): "neutral" | "gold" | "success" | "error" | "info" {
  if (status === "published") return "success";
  if (status === "rejected") return "error";
  if (status === "draft" || status === "archived") return "neutral";
  if (status === "paused" || status === "expired") return "gold";
  return "info";
}

function categoryLabel(value: string) {
  return CATEGORIES.find((item) => item.value === value)?.label ?? value.replace(/_/g, " ");
}

function parseList(value: string) {
  return value.split(/[\n,]+/).map((item) => item.trim()).filter(Boolean);
}

function joinList(values: string[] | null | undefined) {
  return (values ?? []).join(", ");
}

function pricingSummary(service: {
  pricingModel: ParcelServiceRecord["pricingModel"];
  baseFee: number;
  perKgFee: number;
  perKmFee: number;
  currency: string;
}) {
  if (service.pricingModel === "flat") return `${formatPrice(service.baseFee, service.currency)} flat`;
  if (service.pricingModel === "distance") {
    return `${formatPrice(service.baseFee, service.currency)} + ${formatPrice(service.perKmFee, service.currency)}/km`;
  }
  return `${formatPrice(service.baseFee, service.currency)} + ${formatPrice(service.perKgFee, service.currency)}/kg`;
}

interface FormState {
  name: string;
  description: string;
  originCoverageText: string;
  destinationCoverageText: string;
  categories: string[];
  prohibitedItemsPolicy: string;
  pricingModel: ParcelServiceRecord["pricingModel"];
  baseFee: string;
  perKgFee: string;
  perKmFee: string;
  pickupSurcharge: string;
  handlingFee: string;
  insuranceRatePercent: string;
  minimumWeightKg: string;
  maximumWeightKg: string;
  expectedDeliveryMinDays: string;
  expectedDeliveryMaxDays: string;
  operatingDays: string[];
  branches: { name: string; address: string; city: string; phone: string; hours: string }[];
  contactName: string;
  contactPhone: string;
  cancellationPolicy: string;
  failedDeliveryPolicy: string;
  refundPolicy: string;
  maxLengthCm: string;
  maxWidthCm: string;
  maxHeightCm: string;
  declaredValueLimit: string;
  pickupEnabled: boolean;
  localDelivery: boolean;
  dailyCapacity: string;
  image: string | null;
  tagsText: string;
}

function emptyBranch() {
  return { name: "", address: "", city: "", phone: "", hours: "" };
}

function emptyForm(session: WorkspaceSession): FormState {
  return {
    name: "",
    description: "",
    originCoverageText: "",
    destinationCoverageText: "",
    categories: ["documents", "general_goods"],
    prohibitedItemsPolicy: "No cash, weapons, illegal drugs, explosives, live animals or hazardous chemicals.",
    pricingModel: "base_per_kg",
    baseFee: "5000",
    perKgFee: "1500",
    perKmFee: "0",
    pickupSurcharge: "0",
    handlingFee: "0",
    insuranceRatePercent: "0",
    minimumWeightKg: "0.5",
    maximumWeightKg: "30",
    expectedDeliveryMinDays: "1",
    expectedDeliveryMaxDays: "3",
    operatingDays: ["mon", "tue", "wed", "thu", "fri", "sat"],
    branches: [emptyBranch()],
    contactName: session.user?.name ?? "",
    contactPhone: session.profile?.phone ?? "",
    cancellationPolicy: "Free cancellation before the parcel is collected. After collection, charges may apply.",
    failedDeliveryPolicy: "We try again or return the parcel to the nearest branch. Return charges may apply.",
    refundPolicy: "Refunds are reviewed within 5 working days for lost, damaged or undelivered parcels.",
    maxLengthCm: "",
    maxWidthCm: "",
    maxHeightCm: "",
    declaredValueLimit: "",
    pickupEnabled: false,
    localDelivery: false,
    dailyCapacity: "",
    image: null,
    tagsText: "",
  };
}

function formFromService(service: ParcelServiceRecord): FormState {
  return {
    name: service.name,
    description: service.description,
    originCoverageText: joinList(service.originCoverage),
    destinationCoverageText: joinList(service.destinationCoverage),
    categories: service.acceptedParcelCategories ?? [],
    prohibitedItemsPolicy: service.prohibitedItemsPolicy,
    pricingModel: service.pricingModel,
    baseFee: String(service.baseFee),
    perKgFee: String(service.perKgFee),
    perKmFee: String(service.perKmFee),
    pickupSurcharge: String(service.pickupSurcharge),
    handlingFee: String(service.handlingFee),
    insuranceRatePercent: String(service.insuranceRatePercent ?? 0),
    minimumWeightKg: String(service.minimumWeightKg),
    maximumWeightKg: String(service.maximumWeightKg),
    expectedDeliveryMinDays: String(service.expectedDeliveryMinDays),
    expectedDeliveryMaxDays: String(service.expectedDeliveryMaxDays),
    operatingDays: service.operatingDays ?? [],
    branches:
      service.branches?.length > 0
        ? service.branches.map((branch) => ({
            name: branch.name ?? "",
            address: branch.address ?? "",
            city: branch.city ?? "",
            phone: branch.phone ?? "",
            hours: branch.hours ?? "",
          }))
        : [emptyBranch()],
    contactName: service.contactName,
    contactPhone: service.contactPhone,
    cancellationPolicy: service.cancellationPolicy,
    failedDeliveryPolicy: service.failedDeliveryPolicy,
    refundPolicy: service.refundPolicy,
    maxLengthCm: service.maxLengthCm === null || service.maxLengthCm === undefined ? "" : String(service.maxLengthCm),
    maxWidthCm: service.maxWidthCm === null || service.maxWidthCm === undefined ? "" : String(service.maxWidthCm),
    maxHeightCm: service.maxHeightCm === null || service.maxHeightCm === undefined ? "" : String(service.maxHeightCm),
    declaredValueLimit:
      service.declaredValueLimit === null || service.declaredValueLimit === undefined ? "" : String(service.declaredValueLimit),
    pickupEnabled: Boolean(service.pickupEnabled),
    localDelivery: Boolean(service.localDelivery),
    dailyCapacity: service.dailyCapacity === null || service.dailyCapacity === undefined ? "" : String(service.dailyCapacity),
    image: service.image ?? null,
    tagsText: joinList(service.tags),
  };
}

function optionalNumber(value: string): number | null {
  return value.trim() === "" ? null : Number(value);
}

function formPayload(form: FormState) {
  return {
    name: form.name.trim(),
    description: form.description.trim(),
    originCoverage: parseList(form.originCoverageText),
    destinationCoverage: parseList(form.destinationCoverageText),
    acceptedParcelCategories: form.categories,
    prohibitedItemsPolicy: form.prohibitedItemsPolicy.trim(),
    pricingModel: form.pricingModel,
    baseFee: Number(form.baseFee || 0),
    perKgFee: Number(form.perKgFee || 0),
    perKmFee: Number(form.perKmFee || 0),
    pickupSurcharge: Number(form.pickupSurcharge || 0),
    handlingFee: Number(form.handlingFee || 0),
    insuranceRatePercent: Number(form.insuranceRatePercent || 0),
    currency: "MWK",
    minimumWeightKg: Number(form.minimumWeightKg || 0),
    maximumWeightKg: Number(form.maximumWeightKg || 0),
    expectedDeliveryMinDays: Number(form.expectedDeliveryMinDays || 0),
    expectedDeliveryMaxDays: Number(form.expectedDeliveryMaxDays || 0),
    operatingDays: form.operatingDays,
    branches: form.branches.map((branch) => ({
      name: branch.name.trim(),
      address: branch.address.trim(),
      city: branch.city.trim() || null,
      phone: branch.phone.trim() || null,
      hours: branch.hours.trim() || null,
    })),
    contactName: form.contactName.trim(),
    contactPhone: form.contactPhone.trim(),
    cancellationPolicy: form.cancellationPolicy.trim(),
    failedDeliveryPolicy: form.failedDeliveryPolicy.trim(),
    refundPolicy: form.refundPolicy.trim(),
    maxLengthCm: optionalNumber(form.maxLengthCm),
    maxWidthCm: optionalNumber(form.maxWidthCm),
    maxHeightCm: optionalNumber(form.maxHeightCm),
    declaredValueLimit: optionalNumber(form.declaredValueLimit),
    pickupEnabled: form.pickupEnabled,
    localDelivery: form.localDelivery,
    dailyCapacity: optionalNumber(form.dailyCapacity),
    image: form.image,
    tags: parseList(form.tagsText),
  };
}

function TextField({
  label,
  value,
  onChange,
  placeholder,
  numeric,
  multiline,
}: {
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

function Heading({ children, icon }: { children: string; icon?: AppIconName }) {
  return (
    <View style={styles.headingRow}>
      {icon ? (
        <View style={styles.headingIcon}>
          <AppIcon name={icon} size={15} color={ws.navy800} />
        </View>
      ) : null}
      <Text style={styles.sectionHeading}>{children}</Text>
    </View>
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

async function pollPublishingPayment(serviceId: number, paymentId: number, timeoutMs: number) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 3000));
    try {
      const payment = await getParcelPublishingPayment(serviceId, paymentId);
      if (payment.status === "succeeded" || payment.status === "failed") return payment.status;
    } catch (err) {
      if (err instanceof ApiError && (err.status === 401 || err.status === 403)) throw err;
    }
  }
  return "timeout" as const;
}

export function ParcelServicesPanel({ session }: { session: WorkspaceSession }) {
  const [rows, setRows] = useState<ParcelServiceRecord[]>([]);
  const [readiness, setReadiness] = useState<ParcelServiceReadiness | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [mode, setMode] = useState<"list" | "form" | "preview" | "publish">("list");
  const [current, setCurrent] = useState<ParcelServiceRecord | null>(null);
  const [detail, setDetail] = useState<ParcelServiceDetail | null>(null);
  const [form, setForm] = useState<FormState>(() => emptyForm(session));
  const [saving, setSaving] = useState(false);
  const [republishPrompt, setRepublishPrompt] = useState(false);
  const [actionBusy, setActionBusy] = useState("");
  const [confirm, setConfirm] = useState<{ id: number; kind: "archive" | "pause" } | null>(null);
  const [showArchived, setShowArchived] = useState(false);

  const [payMethod, setPayMethod] = useState<PaymentMethod>("tnm");
  const [payPhone, setPayPhone] = useState(session.profile?.phone ?? "");
  const [payStage, setPayStage] = useState<"idle" | "starting" | "waiting" | "verified" | "failed">("idle");
  const [payError, setPayError] = useState("");
  const [payNotice, setPayNotice] = useState("");
  const [paymentId, setPaymentId] = useState<number | null>(null);
  const [verifiedPaymentId, setVerifiedPaymentId] = useState<number | null>(null);
  const [publishing, setPublishing] = useState(false);

  const load = useCallback(async () => {
    try {
      setError("");
      const result = await listParcelServices();
      setRows(result.parcelServices ?? []);
      setReadiness(result.readiness ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load parcel services.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  function backToList() {
    setMode("list");
    setCurrent(null);
    setDetail(null);
    setRepublishPrompt(false);
    setError("");
    setNotice("");
  }

  function openCreate() {
    setCurrent(null);
    setDetail(null);
    setForm(emptyForm(session));
    setRepublishPrompt(false);
    setError("");
    setNotice("");
    setMode("form");
  }

  async function loadDetail(id: number): Promise<ParcelServiceDetail | null> {
    try {
      const result = await getParcelService(id);
      setDetail(result);
      setCurrent(result.parcelService);
      setReadiness(result.readiness ?? readiness);
      return result;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load this parcel service.");
      return null;
    }
  }

  async function openEdit(row: ParcelServiceRecord) {
    setError("");
    setNotice("");
    const result = await loadDetail(row.id);
    if (!result) return;
    setForm(formFromService(result.parcelService));
    setRepublishPrompt(false);
    setMode("form");
  }

  async function openPreview(row?: ParcelServiceRecord) {
    setError("");
    setNotice("");
    const target = row ?? current;
    if (!target) return;
    const result = target.id === current?.id && detail ? detail : await loadDetail(target.id);
    if (!result) return;
    setMode("preview");
  }

  function resetPaymentState(payments: ParcelPublishingPayment[]) {
    setPayError("");
    setPayNotice("");
    const unusedSucceeded = payments.find((payment) => {
      const meta = (payment.metadata ?? {}) as Record<string, unknown>;
      return payment.status === "succeeded" && !meta.usedFor && !meta.usedForParcelServiceId;
    });
    const pending = payments.find((payment) => payment.status === "pending");
    if (unusedSucceeded) {
      setVerifiedPaymentId(unusedSucceeded.id);
      setPaymentId(unusedSucceeded.id);
      setPayStage("verified");
      setPayNotice("A verified publishing-fee payment is ready for this service. Press Publish to go live.");
      return;
    }
    setVerifiedPaymentId(null);
    if (pending) {
      setPaymentId(pending.id);
      setPayStage("waiting");
      setPayNotice("A publishing payment is still pending. Approve it on your phone, then press Check payment.");
      return;
    }
    setPaymentId(null);
    setPayStage("idle");
  }

  async function openPublish(row?: ParcelServiceRecord) {
    setError("");
    setNotice("");
    const target = row ?? current;
    if (!target) return;
    const result = target.id === current?.id && detail ? detail : await loadDetail(target.id);
    if (!result) return;
    resetPaymentState(result.publishingPayments ?? []);
    setMode("publish");
  }

  async function save(republish = false) {
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const result = await saveParcelService(current?.id ?? null, {
        ...formPayload(form),
        ...(republish ? { republish: true } : {}),
      });
      setCurrent(result.parcelService);
      setDetail(result);
      setReadiness(result.readiness ?? readiness);
      setForm(formFromService(result.parcelService));
      setRepublishPrompt(false);
      await load();
      if (republish) {
        resetPaymentState(result.publishingPayments ?? []);
        setMode("publish");
        setNotice("Saved. This change needs a new publishing fee before the service goes live again.");
      } else {
        setNotice(
          current
            ? "Parcel service saved."
            : "Draft saved. Preview it, then pay the publishing fee to make it public.",
        );
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not save the parcel service.";
      setError(message);
      if (
        err instanceof ApiError &&
        err.status === 409 &&
        /republish/i.test(message) &&
        (current?.status === "published" || current?.status === "paused")
      ) {
        setRepublishPrompt(true);
      }
    } finally {
      setSaving(false);
    }
  }

  async function pay() {
    if (!current) return;
    if (!payPhone.trim()) {
      setPayError("Enter the mobile money number that will pay the publishing fee.");
      return;
    }
    setPayError("");
    setPayNotice("");
    setVerifiedPaymentId(null);
    setPayStage("starting");
    try {
      const payment = await startParcelServicePublishingPayment(current.id, {
        method: payMethod,
        phone: payPhone.trim(),
      });
      if (!payment?.id) throw new Error("PayChangu did not create the payment. Try again.");
      const id = Number(payment.id);
      setPaymentId(id);
      setPayStage("waiting");
      setPayNotice("A push payment is on its way to your phone. Enter your mobile money PIN to approve it.");
      const result = await pollPublishingPayment(current.id, id, 180_000);
      if (result === "succeeded") {
        setPayStage("verified");
        setVerifiedPaymentId(id);
        setPayNotice("Publishing fee paid and verified. Press Publish to make your service public.");
        await loadDetail(current.id);
      } else {
        setPayStage(result === "failed" ? "failed" : "waiting");
        setPayError(
          result === "failed"
            ? "The publishing payment failed. Start a new payment."
            : "PayChangu has not confirmed the payment yet. Press Check payment in a moment.",
        );
      }
    } catch (err) {
      setPayStage("idle");
      setPayError(err instanceof Error ? err.message : "Could not start the payment.");
    }
  }

  async function checkPayment() {
    if (!current || !paymentId) return;
    setPayError("");
    setPayNotice("");
    setPayStage("waiting");
    try {
      const result = await pollPublishingPayment(current.id, paymentId, 60_000);
      if (result === "succeeded") {
        setPayStage("verified");
        setVerifiedPaymentId(paymentId);
        setPayNotice("Publishing fee paid and verified. Press Publish to make your service public.");
        await loadDetail(current.id);
      } else if (result === "failed") {
        setPayStage("failed");
        setPayError("The publishing payment failed. Start a new payment.");
      } else {
        setPayNotice("Still waiting for PayChangu. If you approved the prompt, wait a minute and check again.");
        setPayStage("waiting");
      }
    } catch (err) {
      setPayError(err instanceof Error ? err.message : "Could not check the payment.");
      setPayStage("waiting");
    }
  }

  async function publishNow() {
    if (!current || !verifiedPaymentId) return;
    setPublishing(true);
    setPayError("");
    try {
      const result = await publishParcelService(current.id, verifiedPaymentId);
      setCurrent(result.parcelService);
      setNotice("Parcel service published. Customers can now find it.");
      await load();
      setMode("list");
      setDetail(null);
      setCurrent(null);
    } catch (err) {
      setPayError(err instanceof Error ? err.message : "Could not publish this service.");
    } finally {
      setPublishing(false);
    }
  }

  async function runAction(kind: "pause" | "resume" | "archive", row: ParcelServiceRecord) {
    setActionBusy(`${kind}:${row.id}`);
    setError("");
    setNotice("");
    try {
      if (kind === "pause") {
        await pauseParcelService(row.id);
        setNotice("Service paused. It is hidden from customers until you resume it.");
      } else if (kind === "resume") {
        await resumeParcelService(row.id);
        setNotice("Service resumed and visible to customers again.");
      } else {
        await archiveParcelService(row.id);
        setNotice("Service deleted from your active list. Its payment and shipment history is kept. Turn on Show archived to see it.");
      }
      setConfirm(null);
      await load();
      if (current?.id === row.id) {
        setCurrent(null);
        setDetail(null);
        if (mode !== "list") setMode("list");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update this service.");
    } finally {
      setActionBusy("");
    }
  }

  /* ── Form screen ── */

  if (mode === "form") {
    const setField = <K extends keyof FormState>(key: K, value: FormState[K]) =>
      setForm((existing) => ({ ...existing, [key]: value }));
    const toggleList = (key: "categories" | "operatingDays", value: string) =>
      setForm((existing) => {
        const list = existing[key];
        return { ...existing, [key]: list.includes(value) ? list.filter((item) => item !== value) : [...list, value] };
      });
    const setBranch = (index: number, key: keyof FormState["branches"][number], value: string) =>
      setForm((existing) => ({
        ...existing,
        branches: existing.branches.map((branch, i) => (i === index ? { ...branch, [key]: value } : branch)),
      }));

    return (
      <View style={styles.page}>
        <PageHeader
          title={current ? "Edit parcel service" : "Create parcel service"}
          description={
            current
              ? "Changes are saved on the server. Material changes to a published service need a new publishing fee."
              : "Describe your courier service in detail. It stays private as a draft until the publishing fee is verified."
          }
        />
        <Messages error={error} notice={notice} />
        {republishPrompt ? (
          <Card style={styles.warningCard}>
            <Text style={styles.heading}>This change needs a republish</Text>
            <Text style={styles.meta}>
              Coverage, pricing, limits, operating days or service identity changed. Saving now hides the listing until a
              new publishing fee is paid.
            </Text>
            <View style={styles.row}>
              <Btn label="Save and republish (new fee)" icon="save-outline" variant="gold" onPress={() => void save(true)} busy={saving} />
              <Btn label="Keep old listing" variant="outline" onPress={() => setRepublishPrompt(false)} />
            </View>
          </Card>
        ) : null}

        <Card>
          <Heading icon="information-circle-outline">Service details</Heading>
          <View style={styles.row}>
            <TextField label="Service name" value={form.name} onChange={(value) => setField("name", value)} placeholder="e.g. City-to-city parcel express" />
            <TextField label="Contact name" value={form.contactName} onChange={(value) => setField("contactName", value)} />
            <TextField label="Contact phone" value={form.contactPhone} onChange={(value) => setField("contactPhone", value)} numeric />
            <TextField label="Tags (comma separated)" value={form.tagsText} onChange={(value) => setField("tagsText", value)} placeholder="same-day, fragile, intercity" />
          </View>
          <TextField label="Description" value={form.description} onChange={(value) => setField("description", value)} multiline placeholder="What the service offers, how parcels are handled, and who it is for." />
          <ImageField
            label="Service image (optional)"
            hint="Shown on the public listing. Use a clear photo of your branch, van or riders."
            value={form.image}
            onChange={(value) => setField("image", value)}
            onError={(message) => setError(message)}
          />
        </Card>

        <Card>
          <Heading icon="location-outline">Coverage</Heading>
          <Text style={styles.meta}>Separate places with commas. A value like “Nationwide” covers every origin or destination.</Text>
          <View style={styles.row}>
            <TextField label="Pick-up coverage" value={form.originCoverageText} onChange={(value) => setField("originCoverageText", value)} placeholder="Lilongwe, Salima, Mchinji" />
            <TextField label="Delivery coverage" value={form.destinationCoverageText} onChange={(value) => setField("destinationCoverageText", value)} placeholder="Blantyre, Zomba, Mzuzu" />
          </View>
          <View style={styles.row}>
            <View style={styles.field}>
              <Text style={styles.label}>Local delivery (same city pick-up and drop-off)</Text>
              <View style={styles.chipRow}>
                <Chip label="No" active={!form.localDelivery} onPress={() => setField("localDelivery", false)} />
                <Chip label="Yes, same-city delivery" active={form.localDelivery} onPress={() => setField("localDelivery", true)} />
              </View>
            </View>
            <View style={styles.field}>
              <Text style={styles.label}>Door pick-up from sender</Text>
              <View style={styles.chipRow}>
                <Chip label="Not offered" active={!form.pickupEnabled} onPress={() => setField("pickupEnabled", false)} />
                <Chip label="Offered" active={form.pickupEnabled} onPress={() => setField("pickupEnabled", true)} />
              </View>
            </View>
          </View>
        </Card>

        <Card>
          <Heading icon="cube-outline">Parcel rules</Heading>
          <Text style={styles.label}>Accepted parcel categories</Text>
          <View style={styles.chipRow}>
            {CATEGORIES.map((category) => (
              <Chip
                key={category.value}
                label={category.label}
                active={form.categories.includes(category.value)}
                onPress={() => toggleList("categories", category.value)}
              />
            ))}
          </View>
          <TextField
            label="Prohibited items policy"
            value={form.prohibitedItemsPolicy}
            onChange={(value) => setField("prohibitedItemsPolicy", value)}
            multiline
            placeholder="Tell customers what you never carry."
          />
        </Card>

        <Card>
          <Heading icon="cash-outline">Pricing</Heading>
          <Text style={styles.label}>Pricing model</Text>
          <View style={styles.chipRow}>
            {PRICING_MODELS.map((model) => (
              <Chip
                key={model.value}
                label={model.label}
                active={form.pricingModel === model.value}
                onPress={() => setField("pricingModel", model.value)}
              />
            ))}
          </View>
          <Text style={styles.meta}>{PRICING_MODELS.find((model) => model.value === form.pricingModel)?.hint}</Text>
          <Text style={styles.meta}>All amounts are whole MWK. Customers always receive a server-calculated quote.</Text>
          <View style={styles.row}>
            <TextField label="Base fee (MWK)" value={form.baseFee} onChange={(value) => setField("baseFee", value)} numeric />
            {form.pricingModel === "base_per_kg" ? (
              <TextField label="Per-kg fee (MWK)" value={form.perKgFee} onChange={(value) => setField("perKgFee", value)} numeric />
            ) : null}
            {form.pricingModel === "distance" ? (
              <TextField label="Per-km fee (MWK)" value={form.perKmFee} onChange={(value) => setField("perKmFee", value)} numeric />
            ) : null}
            {form.pickupEnabled ? (
              <TextField label="Pickup surcharge (MWK)" value={form.pickupSurcharge} onChange={(value) => setField("pickupSurcharge", value)} numeric />
            ) : null}
            <TextField label="Handling add-on (MWK)" value={form.handlingFee} onChange={(value) => setField("handlingFee", value)} numeric />
            <TextField label="Insurance rate (% of declared value)" value={form.insuranceRatePercent} onChange={(value) => setField("insuranceRatePercent", value)} numeric />
          </View>
        </Card>

        <Card>
          <Heading icon="calculator-outline">Weight, limits & capacity</Heading>
          <View style={styles.row}>
            <TextField label="Minimum weight (kg)" value={form.minimumWeightKg} onChange={(value) => setField("minimumWeightKg", value)} numeric />
            <TextField label="Maximum weight (kg)" value={form.maximumWeightKg} onChange={(value) => setField("maximumWeightKg", value)} numeric />
            <TextField label="Max length (cm, optional)" value={form.maxLengthCm} onChange={(value) => setField("maxLengthCm", value)} numeric />
            <TextField label="Max width (cm, optional)" value={form.maxWidthCm} onChange={(value) => setField("maxWidthCm", value)} numeric />
            <TextField label="Max height (cm, optional)" value={form.maxHeightCm} onChange={(value) => setField("maxHeightCm", value)} numeric />
            <TextField label="Declared-value limit (MWK, optional)" value={form.declaredValueLimit} onChange={(value) => setField("declaredValueLimit", value)} numeric />
            <TextField label="Daily parcel capacity (optional)" value={form.dailyCapacity} onChange={(value) => setField("dailyCapacity", value)} numeric />
          </View>
        </Card>

        <Card>
          <Heading icon="truck-outline">Delivery estimates & operating days</Heading>
          <View style={styles.row}>
            <TextField label="Fastest delivery (days)" value={form.expectedDeliveryMinDays} onChange={(value) => setField("expectedDeliveryMinDays", value)} numeric />
            <TextField label="Slowest delivery (days)" value={form.expectedDeliveryMaxDays} onChange={(value) => setField("expectedDeliveryMaxDays", value)} numeric />
          </View>
          <Text style={styles.label}>Operating days</Text>
          <View style={styles.chipRow}>
            {DAYS.map((day) => (
              <Chip key={day.value} label={day.label} active={form.operatingDays.includes(day.value)} onPress={() => toggleList("operatingDays", day.value)} />
            ))}
          </View>
        </Card>

        <Card>
          <Heading icon="location-outline">Branches & drop-off points</Heading>
          <Text style={styles.meta}>Add at least one place where customers can hand over or collect a parcel.</Text>
          {form.branches.map((branch, index) => (
            <View key={index} style={styles.branchCard}>
              <View style={styles.between}>
                <Text style={styles.heading}>Branch {index + 1}</Text>
                {form.branches.length > 1 ? (
                  <Btn
                    label="Remove"
                    icon="trash-outline"
                    variant="danger"
                    onPress={() => setForm((existing) => ({ ...existing, branches: existing.branches.filter((_, i) => i !== index) }))}
                  />
                ) : null}
              </View>
              <View style={styles.row}>
                <TextField label="Branch name" value={branch.name} onChange={(value) => setBranch(index, "name", value)} placeholder="e.g. Area 47 depot" />
                <TextField label="City" value={branch.city} onChange={(value) => setBranch(index, "city", value)} />
                <TextField label="Phone (optional)" value={branch.phone} onChange={(value) => setBranch(index, "phone", value)} numeric />
                <TextField label="Opening hours (optional)" value={branch.hours} onChange={(value) => setBranch(index, "hours", value)} placeholder="Mon–Sat, 08:00–18:00" />
              </View>
              <TextField label="Street address" value={branch.address} onChange={(value) => setBranch(index, "address", value)} placeholder="Road, landmark, shop number" />
            </View>
          ))}
          <Btn
            label="Add another branch"
            icon="add-outline"
            variant="outline"
            onPress={() => setForm((existing) => ({ ...existing, branches: [...existing.branches, emptyBranch()] }))}
          />
        </Card>

        <Card>
          <Heading icon="document-text-outline">Policies</Heading>
          <TextField label="Cancellation policy" value={form.cancellationPolicy} onChange={(value) => setField("cancellationPolicy", value)} multiline />
          <TextField label="Failed delivery policy" value={form.failedDeliveryPolicy} onChange={(value) => setField("failedDeliveryPolicy", value)} multiline />
          <TextField label="Refund policy" value={form.refundPolicy} onChange={(value) => setField("refundPolicy", value)} multiline />
        </Card>

        <Messages error={error} notice={notice} />
        <View style={styles.row}>
          <Btn label={current ? "Save changes" : "Save draft"} icon="save-outline" onPress={() => void save(false)} busy={saving} />
          {current ? (
            <>
              <Btn label="Preview" icon="eye-outline" variant="outline" onPress={() => void openPreview(current)} disabled={saving} />
              <Btn
                label={current.status === "published" || current.status === "paused" ? "Manage publishing" : "Preview & publish"}
                icon="cloud-upload-outline"
                variant="gold"
                onPress={() => void openPreview(current)}
                disabled={saving}
              />
            </>
          ) : null}
          <Btn label="Back to services" icon="arrow-back-outline" variant="outline" onPress={backToList} disabled={saving} />
        </View>
      </View>
    );
  }

  /* ── Preview screen ── */

  if (mode === "preview" && current) {
    const imageSrc = resolveImageSrc(current.image);
    const canGoLive = current.status === "published" || current.status === "paused";
    return (
      <View style={styles.page}>
        <PageHeader
          title="Customer preview"
          description="This is what customers will see once the service is published. Drafts and paused services are not public."
        />
        <Messages error={error} notice={notice} />
        <Card>
          <View style={styles.between}>
            <View style={{ flex: 1, minWidth: 220 }}>
              <Text style={styles.previewTitle}>{current.name}</Text>
              <Text style={styles.meta}>
                {session.profile?.businessName ?? "Your business"} · {canGoLive ? "Visible to customers" : "Private preview"}
              </Text>
            </View>
            <Pill label={STATUS_LABEL[current.status] ?? current.status} tone={statusTone(current.status)} />
          </View>
          {imageSrc ? <Image source={{ uri: imageSrc }} style={styles.previewImage} resizeMode="cover" /> : null}
          <Text style={styles.bodyText}>{current.description}</Text>
          {current.tags?.length ? (
            <View style={styles.chipRow}>
              {current.tags.map((tag) => (
                <Chip key={tag} label={tag} />
              ))}
            </View>
          ) : null}
        </Card>

        <View style={styles.row}>
          <Card style={styles.previewCard}>
            <Text style={styles.label}>Price</Text>
            <Text style={styles.bigText}>{pricingSummary(current)}</Text>
            <Text style={styles.meta}>
              Weight {current.minimumWeightKg}–{current.maximumWeightKg} kg
            </Text>
            {current.handlingFee > 0 ? <Text style={styles.meta}>Handling add-on: {formatPrice(current.handlingFee, current.currency)}</Text> : null}
            {current.pickupEnabled ? <Text style={styles.meta}>Door pick-up: {current.pickupSurcharge > 0 ? `+${formatPrice(current.pickupSurcharge, current.currency)}` : "included"}</Text> : null}
            {current.insuranceRatePercent > 0 ? <Text style={styles.meta}>Insurance: {current.insuranceRatePercent}% of declared value</Text> : null}
            {current.declaredValueLimit !== null ? <Text style={styles.meta}>Declared-value limit: {formatPrice(current.declaredValueLimit, current.currency)}</Text> : null}
            {current.dailyCapacity !== null ? <Text style={styles.meta}>Daily capacity: {current.dailyCapacity} parcels</Text> : null}
          </Card>
          <Card style={styles.previewCard}>
            <Text style={styles.label}>Delivery</Text>
            <Text style={styles.bigText}>
              {current.expectedDeliveryMinDays === current.expectedDeliveryMaxDays
                ? `${current.expectedDeliveryMinDays} day${current.expectedDeliveryMinDays === 1 ? "" : "s"}`
                : `${current.expectedDeliveryMinDays}–${current.expectedDeliveryMaxDays} days`}
            </Text>
            <Text style={styles.meta}>Operates: {current.operatingDays.map((day) => day.toUpperCase()).join(", ")}</Text>
            <Text style={styles.meta}>Pick-up: {joinList(current.originCoverage)}</Text>
            <Text style={styles.meta}>Delivery: {joinList(current.destinationCoverage)}</Text>
            {current.localDelivery ? <Text style={styles.meta}>Same-city local delivery available</Text> : null}
          </Card>
          <Card style={styles.previewCard}>
            <Text style={styles.label}>Accepted parcels</Text>
            <View style={styles.chipRow}>
              {current.acceptedParcelCategories.map((category) => (
                <Chip key={category} label={categoryLabel(category)} />
              ))}
            </View>
            <Text style={styles.meta}>Prohibited items: {current.prohibitedItemsPolicy}</Text>
          </Card>
        </View>

        <Card>
          <Heading icon="location-outline">Branches & drop-off points</Heading>
          {current.branches.map((branch, index) => (
            <View key={`${branch.name}-${index}`} style={styles.branchLine}>
              <Text style={styles.heading}>{branch.name}</Text>
              <Text style={styles.meta}>{branch.address}{branch.city ? `, ${branch.city}` : ""}</Text>
              <Text style={styles.meta}>{[branch.phone, branch.hours].filter(Boolean).join(" · ")}</Text>
            </View>
          ))}
          <Text style={styles.meta}>Contact: {current.contactName} · {current.contactPhone}</Text>
        </Card>

        <Card>
          <Heading icon="document-text-outline">Policies</Heading>
          <Text style={styles.label}>Cancellation</Text>
          <Text style={styles.bodyText}>{current.cancellationPolicy}</Text>
          <Text style={styles.label}>Failed delivery</Text>
          <Text style={styles.bodyText}>{current.failedDeliveryPolicy}</Text>
          <Text style={styles.label}>Refunds</Text>
          <Text style={styles.bodyText}>{current.refundPolicy}</Text>
        </Card>

        <View style={styles.row}>
          <Btn
            label={canGoLive ? "Manage publishing" : "Continue to publishing fee"}
            icon="cloud-upload-outline"
            variant="gold"
            onPress={() => void openPublish(current)}
          />
          <Btn label="Edit service" icon="create-outline" variant="outline" onPress={() => void openEdit(current)} />
          <Btn label="Back to services" icon="arrow-back-outline" variant="outline" onPress={backToList} />
        </View>
      </View>
    );
  }

  /* ── Publishing screen ── */

  if (mode === "publish" && current) {
    const active = current.status === "published" || current.status === "paused";
    const payable = ["draft", "pending_payment", "ready_to_publish", "rejected", "expired"].includes(current.status);
    const currentReadiness = detail?.readiness ?? readiness;
    const canPublish = Boolean(currentReadiness?.canPublish);
    const fee = currentReadiness?.publishingFee ?? readiness?.publishingFee ?? 2000;
    const payments = detail?.publishingPayments ?? [];
    const latest = payments[0];

    return (
      <View style={styles.page}>
        <PageHeader
          title="Publishing fee"
          description="Pay Lumticket's platform fee once to publish this service. Customer delivery fees go to your own PayChangu merchant account."
        />
        <Messages error={error || payError} notice={notice} />
        <Card>
          <View style={styles.between}>
            <View style={{ flex: 1, minWidth: 220 }}>
              <Text style={styles.heading}>{current.name}</Text>
              <Text style={styles.meta}>
                {STATUS_LABEL[current.status] ?? current.status} · {pricingSummary(current)}
              </Text>
            </View>
            <Pill label={STATUS_LABEL[current.status] ?? current.status} tone={statusTone(current.status)} />
          </View>
        </Card>

        <Card>
          <Heading icon="shield-outline">Readiness check</Heading>
          <View style={styles.row}>
            <Pill label={currentReadiness?.kybVerified ? "KYB verified" : "KYB incomplete"} tone={currentReadiness?.kybVerified ? "success" : "error"} />
            <Pill label={currentReadiness?.businessActive ? "Business active" : "Business inactive"} tone={currentReadiness?.businessActive ? "success" : "error"} />
            <Pill label={currentReadiness?.merchantReady ? "Merchant account verified" : "Merchant account not ready"} tone={currentReadiness?.merchantReady ? "success" : "error"} />
          </View>
          {currentReadiness?.issues?.length ? (
            <Text style={styles.error}>{currentReadiness.issues.join(" ")}</Text>
          ) : (
            <Text style={styles.meta}>Your business can receive customer shipment payments. Publishing is allowed.</Text>
          )}
        </Card>

        {active ? (
          <Card>
            <Text style={styles.heading}>
              {current.status === "published" ? "This service is live" : "This service is paused"}
            </Text>
            <Text style={styles.meta}>
              {current.status === "published"
                ? "Customers can find and book it. Pause it from the service list if you need to stop new bookings."
                : "Resume it from the service list after the readiness check passes again."}
            </Text>
            <View style={styles.row}>
              <Btn
                label={current.status === "published" ? "Pause service" : "Resume service"}
                icon={current.status === "published" ? "pause-outline" : "play-outline"}
                variant={current.status === "published" ? "danger" : "gold"}
                onPress={() => void runAction(current.status === "published" ? "pause" : "resume", current)}
                busy={actionBusy === `${current.status === "published" ? "pause" : "resume"}:${current.id}`}
              />
              <Btn label="Back to services" icon="arrow-back-outline" variant="outline" onPress={backToList} />
            </View>
          </Card>
        ) : (
          <Card>
            <View style={styles.between}>
              <View>
                <Text style={styles.label}>Publishing fee</Text>
                <Text style={styles.feeText}>{formatPrice(fee, "MWK")}</Text>
                <Text style={styles.meta}>Paid once to Lumticket for this publishing. Republishing after material edits needs a new fee.</Text>
              </View>
              <Pill
                label={payStage === "verified" ? "Fee verified" : payStage === "waiting" ? "Waiting for confirmation" : payStage === "failed" ? "Payment failed" : "Not paid"}
                tone={payStage === "verified" ? "success" : payStage === "failed" ? "error" : "gold"}
              />
            </View>

            {latest && payStage !== "verified" ? (
              <Text style={styles.meta}>
                Latest attempt: {latest.method.toUpperCase()} · {formatPrice(latest.amount, latest.currency)} · {latest.status}
              </Text>
            ) : null}
            {payNotice ? <Text style={styles.notice}>{payNotice}</Text> : null}
            {payError ? <Text style={styles.error}>{payError}</Text> : null}

            {!canPublish ? (
              <Text style={styles.error}>Fix the readiness items above before paying the publishing fee.</Text>
            ) : payStage === "verified" ? (
              <View style={styles.row}>
                <Btn label="Publish service" icon="cloud-upload-outline" variant="gold" onPress={() => void publishNow()} busy={publishing} />
                <Btn label="Preview" icon="eye-outline" variant="outline" onPress={() => void openPreview(current)} disabled={publishing} />
              </View>
            ) : payStage === "waiting" && paymentId ? (
              <View style={styles.row}>
                <Btn label="Check payment" icon="refresh" variant="gold" onPress={() => void checkPayment()} />
                <Btn label="Preview" icon="eye-outline" variant="outline" onPress={() => void openPreview(current)} />
              </View>
            ) : (
              <>
                <Text style={styles.label}>Pay with</Text>
                <View style={styles.chipRow}>
                  <Chip label="TNM Mpamba" active={payMethod === "tnm"} onPress={() => setPayMethod("tnm")} />
                  <Chip label="Airtel Money" active={payMethod === "airtel"} onPress={() => setPayMethod("airtel")} />
                </View>
                <View style={styles.row}>
                  <TextField
                    label="Mobile money number"
                    value={payPhone}
                    onChange={setPayPhone}
                    placeholder="0999 123 456"
                    numeric
                  />
                </View>
                <Text style={styles.meta}>PayChangu sends a PIN prompt to this number. The fee is always the server amount above.</Text>
                <View style={styles.row}>
                  <Btn
                    label={payable ? "Pay publishing fee" : "Start payment"}
                    icon="phone-portrait-outline"
                    variant="gold"
                    onPress={() => void pay()}
                    busy={payStage === "starting"}
                    disabled={!canPublish}
                  />
                  {paymentId && payStage === "idle" ? (
                    <Btn label="Check last payment" icon="refresh" variant="outline" onPress={() => void checkPayment()} />
                  ) : null}
                </View>
              </>
            )}
          </Card>
        )}

        <View style={styles.row}>
          <Btn label="Preview" icon="eye-outline" variant="outline" onPress={() => void openPreview(current)} />
          <Btn label="Back to services" icon="arrow-back-outline" variant="outline" onPress={backToList} />
        </View>
      </View>
    );
  }

  /* ── Service list ── */

  const publishedCount = rows.filter((row) => row.status === "published").length;
  const draftCount = rows.filter((row) => ["draft", "pending_payment", "rejected", "expired"].includes(row.status)).length;
  const archivedCount = rows.filter((row) => row.status === "archived").length;
  const visibleRows = showArchived ? rows : rows.filter((row) => row.status !== "archived");
  const shipments = rows.reduce((total, row) => total + Number(row.shipmentCount ?? 0), 0);

  return (
    <View style={styles.page}>
      <PageHeader
        title="Parcel services"
        description="Set up courier services, publish them, and control what customers can book."
        action={<Btn label="New service" icon="add-outline" variant="gold" onPress={openCreate} />}
      />
      <Messages error={error} notice={notice} />

      {!loading && readiness ? (
        readiness.canPublish ? (
          <Card style={styles.readyCard}>
            <Text style={styles.readyTitle}>Ready to publish</Text>
            <Text style={styles.meta}>
              KYB is verified and your merchant account can receive shipment payments. Publishing fee: {formatPrice(readiness.publishingFee, "MWK")}.
            </Text>
          </Card>
        ) : (
          <Card style={styles.warningCard}>
            <Text style={styles.heading}>Before you can publish</Text>
            {readiness.issues.map((issue) => (
              <Text key={issue} style={styles.meta}>• {issue}</Text>
            ))}
          </Card>
        )
      ) : null}

      <View style={styles.row}>
        <StatCard label="Services" value={String(rows.length)} icon="cube-outline" />
        <StatCard label="Published" value={String(publishedCount)} icon="cloud-upload-outline" />
        <StatCard label="Drafts & pending" value={String(draftCount)} icon="create-outline" />
        <StatCard label="Shipments booked" value={String(shipments)} icon="truck-outline" />
      </View>

      {archivedCount > 0 ? (
        <View style={styles.row}>
          <Btn
            label={showArchived ? "Hide archived" : `Show archived (${archivedCount})`}
            icon="archive-outline"
            variant="outline"
            onPress={() => setShowArchived((current) => !current)}
          />
        </View>
      ) : null}

      {loading ? <SkeletonList /> : null}
      {!loading && visibleRows.length === 0 ? (
        <EmptyNote>
          {rows.length === 0
            ? "No parcel services yet. Create your first courier service and publish it when you are ready."
            : "No active parcel services. Turn on Show archived to see deleted services."}
        </EmptyNote>
      ) : null}

      {visibleRows.map((row) => {
        const pendingAction = confirm && confirm.id === row.id ? confirm.kind : null;
        return (
          <Card key={row.id}>
            <View style={styles.between}>
              <View style={{ flex: 1, minWidth: 220 }}>
                <Text style={styles.heading}>{row.name}</Text>
                <Text style={styles.meta}>
                  {joinList(row.originCoverage)} → {joinList(row.destinationCoverage)}
                </Text>
              </View>
              <Pill label={STATUS_LABEL[row.status] ?? row.status} tone={statusTone(row.status)} />
            </View>
            <Text style={styles.meta} numberOfLines={2}>{row.description}</Text>
            <Text style={styles.meta}>
              {pricingSummary(row)} · {row.minimumWeightKg}–{row.maximumWeightKg} kg ·{" "}
              {row.expectedDeliveryMinDays === row.expectedDeliveryMaxDays
                ? `${row.expectedDeliveryMinDays} day${row.expectedDeliveryMinDays === 1 ? "" : "s"}`
                : `${row.expectedDeliveryMinDays}–${row.expectedDeliveryMaxDays} days`}
              {" "}· {row.shipmentCount ?? 0} shipment{(row.shipmentCount ?? 0) === 1 ? "" : "s"}
            </Text>
            <Text style={styles.meta}>
              Updated {formatShortDate(row.updatedAt)} · {row.branches?.length ?? 0} branch{(row.branches?.length ?? 0) === 1 ? "" : "es"}
              {row.publishedAt ? ` · Published ${formatShortDate(row.publishedAt)}` : ""}
            </Text>

            {pendingAction ? (
              <View style={styles.confirmBox}>
                <Text style={styles.heading}>
                  {pendingAction === "archive"
                    ? "Delete this service?"
                    : "Pause this service?"}
                </Text>
                <Text style={styles.meta}>
                  {pendingAction === "archive"
                    ? "It leaves your active list and customers can no longer book it. Payment and shipment history is kept."
                    : "Customers can no longer book it until you resume it."}
                </Text>
                <View style={styles.row}>
                  <Btn
                    label={pendingAction === "archive" ? "Yes, delete" : "Yes, pause"}
                    icon={pendingAction === "archive" ? "trash-outline" : "pause-outline"}
                    variant="danger"
                    onPress={() => void runAction(pendingAction, row)}
                    busy={actionBusy === `${pendingAction}:${row.id}`}
                  />
                  <Btn label="Cancel" icon="close-outline" variant="outline" onPress={() => setConfirm(null)} />
                </View>
              </View>
            ) : (
              <View style={styles.row}>
                {row.status === "published" ? (
                  <Btn label="Pause" icon="pause-outline" variant="outline" onPress={() => setConfirm({ id: row.id, kind: "pause" })} />
                ) : null}
                {row.status === "paused" ? (
                  <Btn label="Resume" icon="play-outline" variant="gold" onPress={() => void runAction("resume", row)} busy={actionBusy === `resume:${row.id}`} />
                ) : null}
                {["draft", "pending_payment", "ready_to_publish", "rejected", "expired"].includes(row.status) ? (
                  <Btn label={row.status === "draft" ? "Publish" : "Payment & publish"} icon="cloud-upload-outline" variant="gold" onPress={() => void openPublish(row)} />
                ) : null}
                {row.status !== "archived" ? (
                  <Btn label="Edit" icon="create-outline" variant="outline" onPress={() => void openEdit(row)} />
                ) : null}
                <Btn label="Preview" icon="eye-outline" variant="outline" onPress={() => void openPreview(row)} />
                {row.status !== "archived" ? (
                  <Btn label="Delete" icon="trash-outline" variant="danger" onPress={() => setConfirm({ id: row.id, kind: "archive" })} />
                ) : null}
              </View>
            )}
          </Card>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { gap: 14 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 10, alignItems: "flex-end", marginTop: 8 },
  between: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" },
  field: { flexGrow: 1, flexBasis: 230 },
  multiline: { minHeight: 86, textAlignVertical: "top" },
  heading: { color: ws.ink, fontSize: 15, fontWeight: "600" },
  headingRow: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 6 },
  headingIcon: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: ws.blueSurface,
    alignItems: "center",
    justifyContent: "center",
  },
  sectionHeading: { color: ws.navy950, fontSize: 16, fontWeight: "700" },
  label: { color: ws.inkMuted, fontSize: 12, fontWeight: "600", marginTop: 10, marginBottom: 6 },
  meta: { color: ws.inkMuted, fontSize: 12, marginTop: 4 },
  bodyText: { color: ws.ink, fontSize: 13, lineHeight: 19, marginTop: 4 },
  error: { color: ws.error, backgroundColor: ws.errorSurface, borderRadius: 12, padding: 10, fontSize: 13 },
  notice: { color: ws.success, backgroundColor: ws.successSurface, borderRadius: 12, padding: 10, fontSize: 13 },
  readyCard: { backgroundColor: ws.successSurface, borderColor: ws.success },
  warningCard: { backgroundColor: ws.warningSurface, borderColor: ws.gold400, gap: 6 },
  readyTitle: { color: ws.success, fontSize: 14, fontWeight: "700" },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 6 },
  branchCard: { borderWidth: 1, borderColor: ws.glassBorderSoft, borderRadius: 12, padding: 12, marginTop: 10, gap: 4 },
  branchLine: { paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: ws.glassBorderSoft },
  previewTitle: { color: ws.ink, fontSize: 22, fontWeight: "700" },
  previewImage: { width: "100%", height: 190, borderRadius: 14, marginTop: 12, backgroundColor: ws.blueSurface },
  previewCard: { flexGrow: 1, flexBasis: 260 },
  bigText: { color: ws.ink, fontSize: 18, fontWeight: "700", marginTop: 2 },
  feeText: { color: ws.navy950, fontSize: 28, fontWeight: "700", marginTop: 2 },
  confirmBox: { backgroundColor: ws.warningSurface, borderRadius: 12, padding: 12, marginTop: 10, gap: 6 },
});
