import { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Pressable,
  StyleSheet,
  TextInput,
  useWindowDimensions,
  View
} from "react-native";
import { Text } from "./AppText";
import type { WorkspaceSession } from "../../hooks/useWorkspaceSession";
import {
  ApiError,
  createEventDraft,
  createEventListing,
  deleteEventListing,
  duplicateEvent,
  getEvent,
  getPayment,
  listEventOrders,
  publishEventDraft,
  updateEventListing,
  type EventDetail,
  type TicketTierInput,
} from "../../lib/api";
import {
  clearLocalEventDraft,
  clearPendingPublishPayment,
  eventDraftKey,
  loadLocalEventDraft,
  loadPendingPublishPayment,
  pendingPublishKey,
  saveLocalEventDraft,
  savePendingPublishPayment,
} from "../../lib/eventDraft";
import { formatEventDate, formatPrice } from "../../lib/format";
import { listingWords } from "../../lib/listing-words";
import { useDashboardData } from "../../lib/useDashboardData";
import { FeePaymentSheet, useFeePayment } from "./FeePayment";
import { PaymentCollectionNotice, usePaymentCollectionStatus } from "./PaymentCollectionNotice";
import { DeleteAction, EditAction, IconAction } from "./RowActions";
import { ImageField, resolveImageSrc } from "./ImageField";
import { EmptyNote, PageHeader, Pill } from "./ui";
import { DateField, TimeField } from "./DateTimeFields";
import { ws } from "./theme";
import { SkeletonList } from "./Skeleton";

interface TierForm {
  id: string;
  name: string;
  price: string;
  capacity: string;
  perks: string;
  description: string;
  salesOpensAt: string;
  salesClosesAt: string;
  maxPerPurchase: string;
}

interface EventFormDraft {
  category: "event" | "bus" | "flight" | "tourism";
  extra?: string;
  name: string;
  location: string;
  date: string;
  time: string;
  organizer: string;
  descriptionText: string;
  tiers: TierForm[];
  poster: string | null;
  posterName: string;
}

function formatSavedTime(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "just now";
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function normalizeTier(raw: Partial<TierForm>): TierForm {
  return {
    ...newTier(),
    ...raw,
    id: String(raw.id || makeId()),
    name: String(raw.name ?? ""),
    price: String(raw.price ?? ""),
    capacity: String(raw.capacity ?? ""),
    perks: String(raw.perks ?? ""),
    description: String(raw.description ?? ""),
    salesOpensAt: String(raw.salesOpensAt ?? ""),
    salesClosesAt: String(raw.salesClosesAt ?? ""),
    maxPerPurchase: String(raw.maxPerPurchase ?? ""),
  };
}

function makeId() {
  return Math.random().toString(36).slice(2, 9);
}

function newTier(): TierForm {
  return { id: makeId(), name: "", price: "", capacity: "", perks: "", description: "", salesOpensAt: "", salesClosesAt: "", maxPerPurchase: "" };
}

function toLocalInput(iso?: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function tierPayload(tier: TierForm, currency?: string): TicketTierInput {
  return {
    name: tier.name.trim(),
    price: Number(tier.price),
    currency: currency || "MWK",
    capacity: Number(tier.capacity),
    perks: tier.perks.split(",").map((perk) => perk.trim()).filter(Boolean),
    description: tier.description.trim() || null,
    salesOpensAt: tier.salesOpensAt ? new Date(tier.salesOpensAt).toISOString() : null,
    salesClosesAt: tier.salesClosesAt ? new Date(tier.salesClosesAt).toISOString() : null,
    maxPerPurchase: tier.maxPerPurchase.trim() ? Number(tier.maxPerPurchase) : null,
  };
}

function tierFromRow(ticket: { id?: number | string; name: string; price: number; capacity: number; perks?: string[]; description?: string | null; salesOpensAt?: string | null; salesClosesAt?: string | null; maxPerPurchase?: number | null }): TierForm & { id: string } {
  return {
    id: String(ticket.id ?? makeId()),
    name: ticket.name,
    price: String(ticket.price),
    capacity: String(ticket.capacity),
    perks: (ticket.perks ?? []).join(", "),
    description: ticket.description ?? "",
    salesOpensAt: toLocalInput(ticket.salesOpensAt),
    salesClosesAt: toLocalInput(ticket.salesClosesAt),
    maxPerPurchase: ticket.maxPerPurchase != null ? String(ticket.maxPerPurchase) : "",
  };
}

function statusPillProps(status?: string, salesPaused?: boolean): { label: string; tone: "info" | "success" | "error" } {
  if (status === "draft") return { label: "Draft", tone: "info" };
  if (status === "cancelled") return { label: "Cancelled", tone: "error" };
  if (salesPaused) return { label: "Sales paused", tone: "error" };
  if (status === "published") return { label: "Published", tone: "success" };
  return { label: status || "Event", tone: "info" };
}

/** Published listings, read from the same /api/events endpoint the web dashboard uses. */
export function EventsPanel({
  session,
  title,
  description,
  category,
  createLabel,
  emptyLabel,
  onCreate,
}: {
  session: WorkspaceSession;
  title: string;
  description: string;
  category?: "bus";
  createSlug: string;
  createLabel: string;
  emptyLabel: string;
  onCreate: () => void;
}) {
  const { token, profile } = session;
  const { width: editWidth } = useWindowDimensions();
  const editPhone = editWidth < 1024;
  const data = useDashboardData(token, profile?.id ?? null);
  const collection = usePaymentCollectionStatus(profile?.id ?? null);
  const w = listingWords(session.role);
  const events = useMemo(
    () => (category ? data.events.filter((event) => event.category === category) : data.events),
    [data.events, category],
  );
  const [openId, setOpenId] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [editForm, setEditForm] = useState({ title: "", location: "", organizer: "", description: "", date: "", time: "12:00", image: "" as string | null });
  const [editTiers, setEditTiers] = useState<(TierForm & { id?: string })[]>([]);
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [publishFor, setPublishFor] = useState<EventDetail | null>(null);
  const [publishTiers, setPublishTiers] = useState<(TierForm & { id: string })[]>([]);
  const [salesByEvent, setSalesByEvent] = useState<Record<string, { sold: number; remaining: number; revenue: number; pending: number; checkedIn: number }>>({});

  async function startEdit(eventId: string) {
    setError("");
    setMessage("");
    setBusy(`edit-${eventId}`);
    try {
      const detail = await getEvent(token, eventId);
      const startsAt = detail?.startsAt ? new Date(detail.startsAt) : new Date();
      setEditForm({
        title: String(detail?.title ?? ""),
        location: String(detail?.location ?? ""),
        organizer: String(detail?.organizer ?? ""),
        description: String(detail?.description ?? ""),
        date: toLocalInput(startsAt.toISOString()).slice(0, 10),
        time: toLocalInput(startsAt.toISOString()).slice(11, 16) || "12:00",
        image: (detail?.image as string | null | undefined) ?? null,
      });
      setEditTiers((detail?.tickets ?? []).map((ticket) => tierFromRow(ticket)));
      setEditing(eventId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load this listing.");
    } finally {
      setBusy("");
    }
  }

  async function saveEdit(eventId: string) {
    setError("");
    setMessage("");
    if (!editForm.title.trim() || !editForm.location.trim() || !editForm.date.trim()) {
      setError("Add a title, location and date before saving.");
      return;
    }
    setBusy(`save-${eventId}`);
    try {
      const startsAt = new Date(`${editForm.date}T${editForm.time || "12:00"}:00`);
      if (Number.isNaN(startsAt.getTime())) throw new Error("Check the event date and time.");
      await updateEventListing(token, eventId, {
        title: editForm.title.trim(),
        location: editForm.location.trim(),
        organizer: editForm.organizer.trim() || undefined,
        description: editForm.description.trim() || undefined,
        startsAt: startsAt.toISOString(),
        image: editForm.image,
        tickets: editTiers.map((tier) => {
          const payload = tierPayload(tier, "MWK");
          return { ...(tier.id ? { id: tier.id } : {}), ...payload };
        }),
      });
      setMessage("Listing updated.");
      setEditing(null);
      data.reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update this listing.");
    } finally {
      setBusy("");
    }
  }

  async function removeEvent(eventId: string) {
    if (confirmDelete !== eventId) {
      setConfirmDelete(eventId);
      return;
    }
    setError("");
    setMessage("");
    setBusy(`del-${eventId}`);
    try {
      const result = await deleteEventListing(token, eventId);
      setMessage(
        result?.cancelled
          ? result.message || "This listing has paid ticket history, so it was cancelled."
          : "Listing deleted.",
      );
      setConfirmDelete(null);
      data.reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete this listing.");
    } finally {
      setBusy("");
    }
  }

  async function loadSales(eventId: string) {
    try {
      const result = await listEventOrders(token, eventId);
      setSalesByEvent((prev) => ({
        ...prev,
        [eventId]: {
          sold: result.summary.tickets,
          remaining: Math.max(0, Number((prev[eventId]?.remaining ?? 0)) || 0),
          revenue: result.summary.paidRevenue,
          pending: result.summary.pending,
          checkedIn: result.summary.checkedIn,
        },
      }));
    } catch {
      // The ticket counts still show; sales figures just stay hidden.
    }
  }

  async function togglePause(event: EventDetail) {
    setError("");
    setMessage("");
    const eventId = String(event.id);
    setBusy(`pause-${eventId}`);
    try {
      await updateEventListing(token, eventId, { salesPaused: !event.salesPaused });
      setMessage(event.salesPaused ? "Ticket sales are open again." : "Ticket sales are paused.");
      data.reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not change ticket sales.");
    } finally {
      setBusy("");
    }
  }

  async function duplicate(eventId: string) {
    setError("");
    setMessage("");
    setBusy(`dup-${eventId}`);
    try {
      const copy = await duplicateEvent(token, eventId);
      setMessage(`Copied as a new draft: ${String(copy?.title ?? "event")}. Edit it, then pay the publishing fee.`);
      data.reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not duplicate this event.");
    } finally {
      setBusy("");
    }
  }

  function startPublish(detail: EventDetail) {
    setPublishFor(detail);
    setPublishTiers((detail.tickets ?? []).map((ticket) => tierFromRow(ticket)));
    setError("");
    setMessage("");
  }

  if (!profile) {
    return (
      <View style={{ gap: 16 }}>
        <PageHeader title={title} description={description} />
        <EmptyNote>{"Complete your business profile first — listings belong to a business."}</EmptyNote>
      </View>
    );
  }

  return (
    <View style={{ gap: 16 }}>
      <PageHeader
        title={title}
        description={description}
        action={
          <Pressable onPress={onCreate} style={styles.primaryBtn}>
            <Text style={styles.primaryText}>{createLabel}</Text>
          </Pressable>
        }
      />

      <PaymentCollectionNotice status={collection} verified={session.profile?.isVerified === true} />

      { data.loading ? <SkeletonList /> : null }
      {data.errors.events ? <Text style={styles.error}>{data.errors.events}</Text> : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {message ? <Text style={styles.statusText}>{message}</Text> : null}

      {!data.loading && events.length === 0 ? <EmptyNote>{emptyLabel}</EmptyNote> : null}

      <View style={{ gap: 10 }}>
        {events.map((event) => {
          const detail = data.details[String(event.id)];
          const tickets = detail?.tickets ?? [];
          const capacity = tickets.reduce((n, t) => n + Number(t.capacity || 0), 0);
          const remaining = tickets.reduce((n, t) => n + Number(t.remaining || 0), 0);
          const expanded = openId === String(event.id);
          return (
            <Pressable
              key={String(event.id)}
              onPress={() => {
                setOpenId(expanded ? null : String(event.id));
                if (!expanded) void loadSales(String(event.id));
              }}
              style={styles.row}
            >
              {resolveImageSrc(detail?.image ?? event.image) ? (
                <View style={styles.thumbBox}>
                  <Image source={{ uri: resolveImageSrc(detail?.image ?? event.image) as string }} style={styles.thumb} resizeMode="contain" />
                </View>
              ) : null}
              <View style={{ flex: 1, minWidth: 0 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <Text style={styles.rowTitle}>{event.title}</Text>
                  <Pill label={category ?? w.noun} tone="info" />
                  <Pill {...statusPillProps(detail?.status ?? (event as unknown as { status?: string }).status, detail?.salesPaused)} />
                </View>
                <Text style={styles.rowMeta}>
                  {formatEventDate(event.startsAt)} · {event.location || "—"}
                  {tickets.length ? ` · ${Math.max(capacity - remaining, 0)} of ${capacity} sold` : ""}
                </Text>

                {expanded && salesByEvent[String(event.id)] ? (
                  <View style={styles.salesBox}>
                    <Text style={styles.salesTitle}>Event sales overview</Text>
                    <Text style={styles.salesLine}>
                      {salesByEvent[String(event.id)].sold} sold · {remaining} remaining ·{" "}
                      {formatPrice(salesByEvent[String(event.id)].revenue, "MWK")} paid · {salesByEvent[String(event.id)].pending} pending ·{" "}
                      {salesByEvent[String(event.id)].checkedIn} checked in
                    </Text>
                  </View>
                ) : null}

                {expanded && tickets.length > 0 ? (
                  <View style={{ marginTop: 12, gap: 6 }}>
                    {tickets.map((ticket) => (
                      <View key={String(ticket.id)} style={styles.tierRow}>
                        <Text style={styles.tierName}>{ticket.name}</Text>
                        <Text style={styles.tierMeta}>
                          {formatPrice(Number(ticket.price), ticket.currency)} ·{" "}
                          {Number(ticket.remaining)} left of {Number(ticket.capacity)}
                        </Text>
                      </View>
                    ))}
                  </View>
                ) : null}

                {editing === String(event.id) ? (
                  <View style={{ marginTop: 12, gap: 8 }}>
                    <TextInput
                      value={editForm.title}
                      onChangeText={(value) => setEditForm((c) => ({ ...c, title: value }))}
                      placeholder={w.route ? "Route and flight number" : w.titleLabel}
                      placeholderTextColor="#8a97a8"
                      style={styles.input}
                    />
                    <TextInput
                      value={editForm.location}
                      onChangeText={(value) => setEditForm((c) => ({ ...c, location: value }))}
                      placeholder={w.route ? "From → To" : w.placeLabel}
                      placeholderTextColor="#8a97a8"
                      style={styles.input}
                    />
                    <View style={{ flexDirection: editPhone ? "column" : "row", gap: 8 }}>
                      <View style={{ flex: 1 }}>
                        <DateField
                          label="Date"
                          value={editForm.date}
                          onChange={(value) => setEditForm((c) => ({ ...c, date: value }))}
                          placeholder="Select date"
                        />
                      </View>
                      <View style={{ flex: 1 }}>
                        <TimeField
                          label="Time"
                          value={editForm.time}
                          onChange={(value) => setEditForm((c) => ({ ...c, time: value }))}
                          placeholder="18:00"
                        />
                      </View>
                    </View>
                    <TextInput
                      value={editForm.organizer}
                      onChangeText={(value) => setEditForm((c) => ({ ...c, organizer: value }))}
                      placeholder={w.hostLabel}
                      placeholderTextColor="#8a97a8"
                      style={styles.input}
                    />
                    <TextInput
                      value={editForm.description}
                      onChangeText={(value) => setEditForm((c) => ({ ...c, description: value }))}
                      placeholder="Description"
                      placeholderTextColor="#8a97a8"
                      multiline
                      style={[styles.input, { height: 74, textAlignVertical: "top", paddingTop: 10 }]}
                    />
                    <ImageField
                      label={w.imageLabel}
                      hint="This picture is stored with the event and shown on every ticket customers buy."
                      value={editForm.image}
                      onChange={(value) => setEditForm((c) => ({ ...c, image: value }))}
                      onError={setError}
                    />

                    <Text style={styles.label}>{w.tiersTitle}</Text>
                    {editTiers.map((tier, index) => (
                      <View key={tier.id ?? `new-${index}`} style={styles.tierCard}>
                        <TextInput
                          value={tier.name}
                          onChangeText={(value) => setEditTiers((prev) => prev.map((t, i) => (i === index ? { ...t, name: value } : t)))}
                          placeholder="Ticket name"
                          placeholderTextColor="#8a97a8"
                          style={styles.input}
                        />
                        <View style={{ flexDirection: editPhone ? "column" : "row", gap: 8 }}>
                          <TextInput
                            value={tier.price}
                            onChangeText={(value) => setEditTiers((prev) => prev.map((t, i) => (i === index ? { ...t, price: value } : t)))}
                            placeholder="Price"
                            placeholderTextColor="#8a97a8"
                            keyboardType="numeric"
                            style={styles.input}
                          />
                          <TextInput
                            value={tier.capacity}
                            onChangeText={(value) => setEditTiers((prev) => prev.map((t, i) => (i === index ? { ...t, capacity: value } : t)))}
                            placeholder={w.capacityPlaceholder}
                            placeholderTextColor="#8a97a8"
                            keyboardType="numeric"
                            style={styles.input}
                          />
                        </View>

                        <TextInput
                          value={tier.description}
                          onChangeText={(value) => setEditTiers((prev) => prev.map((t, i) => (i === index ? { ...t, description: value } : t)))}
                          placeholder="Description & benefits (optional)"
                          placeholderTextColor="#8a97a8"
                          style={styles.input}
                        />
                        <View style={{ flexDirection: editPhone ? "column" : "row", gap: 8 }}>
                          <TextInput
                            value={tier.salesOpensAt}
                            onChangeText={(value) => setEditTiers((prev) => prev.map((t, i) => (i === index ? { ...t, salesOpensAt: value } : t)))}
                            placeholder="Sales open (optional)"
                            placeholderTextColor="#8a97a8"
                            style={styles.input}
                          />
                          <TextInput
                            value={tier.salesClosesAt}
                            onChangeText={(value) => setEditTiers((prev) => prev.map((t, i) => (i === index ? { ...t, salesClosesAt: value } : t)))}
                            placeholder="Sales close (optional)"
                            placeholderTextColor="#8a97a8"
                            style={styles.input}
                          />
                        </View>
                        <TextInput
                          value={tier.maxPerPurchase}
                          onChangeText={(value) => setEditTiers((prev) => prev.map((t, i) => (i === index ? { ...t, maxPerPurchase: value } : t)))}
                          placeholder="Max per purchase (optional)"
                          placeholderTextColor="#8a97a8"
                          keyboardType="numeric"
                          style={styles.input}
                        />
                        <View style={{ flexDirection: "row", gap: 10 }}>
                          <Pressable
                            onPress={() => setEditTiers((prev) => [...prev, newTier()])}
                            style={styles.smallBtn}
                          >
                            <Text style={styles.smallBtnText}>+ Add type</Text>
                          </Pressable>
                          {editTiers.length > 1 ? (
                            <DeleteAction
                              label="Remove type"
                              onPress={() => setEditTiers((prev) => prev.filter((_, i) => i !== index))}
                            />
                          ) : null}
                        </View>
                      </View>
                    ))}

                    <View style={{ flexDirection: "row", gap: 10 }}>
                      <Pressable
                        onPress={() => saveEdit(String(event.id))}
                        disabled={busy === `save-${event.id}`}
                        style={[styles.primaryBtn, { flex: 1 }, busy === `save-${event.id}` && { opacity: 0.6 }]}
                      >
                        <Text style={styles.primaryText}>{busy === `save-${event.id}` ? "Saving…" : "Save changes"}</Text>
                      </Pressable>
                      <Pressable onPress={() => setEditing(null)} style={[styles.choice, { justifyContent: "center" }]}>
                        <Text style={styles.choiceText}>Cancel</Text>
                      </Pressable>
                    </View>
                  </View>
                ) : (
                  <View style={styles.actionRow}>
                    {(detail?.status === "draft" || detail?.status === "cancelled") && (
                      <IconAction icon="cloud-upload-outline" label="Publish" onPress={() => startPublish(detail ?? (event as unknown as EventDetail))} />
                    )}
                    {detail?.status === "published" && (
                      <IconAction
                        icon={detail.salesPaused ? "play-outline" : "pause-outline"}
                        label={detail.salesPaused ? "Resume sales" : "Pause sales"}
                        onPress={() => void togglePause(detail)}
                        busy={busy === `pause-${event.id}`}
                      />
                    )}
                    <IconAction icon="copy-outline" label="Duplicate" onPress={() => void duplicate(String(event.id))} busy={busy === `dup-${event.id}`} />
                    <EditAction
                      onPress={() => startEdit(String(event.id))}
                      busy={busy === `edit-${event.id}`}
                    />
                    <DeleteAction
                      onPress={() => removeEvent(String(event.id))}
                      confirm={confirmDelete === String(event.id)}
                      busy={busy === `del-${event.id}`}
                    />
                  </View>
                )}
              </View>
              <Text style={styles.chevron}>{expanded ? "▴" : "▾"}</Text>
            </Pressable>
          );
        })}
      </View>

      {publishFor ? (
        <PublishDraftCard
          session={session}
          event={publishFor}
          tiers={publishTiers}
          onClose={() => setPublishFor(null)}
          onDone={(ticketPaymentsReady) => {
            setMessage(
              ticketPaymentsReady
                ? "Published. Tickets are now on sale."
                : "Published. Tickets are now on sale, but you will not receive ticket payments until you set your payment collection secret key in Settings → Security key.",
            );
            setPublishFor(null);
            data.reload();
          }}
        />
      ) : null}
    </View>
  );
}

function PublishDraftCard({
  session,
  event,
  tiers,
  onClose,
  onDone,
}: {
  session: WorkspaceSession;
  event: EventDetail;
  tiers: (TierForm & { id: string })[];
  onClose: () => void;
  onDone: (ticketPaymentsReady: boolean) => void;
}) {
  const { token, profile } = session;
  const w = listingWords(session.role);
  const feePayment = useFeePayment({ token, businessProfileId: profile?.id ?? "", description: "Publishing fee" });
  const collection = usePaymentCollectionStatus(profile?.id ?? null);
  const pendingKey = profile ? pendingPublishKey(profile.id, `draft-${event.id}`) : "";
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  /** Reuses a publishing fee that was already paid for this draft. */
  async function pendingPaymentId(): Promise<number | string | null> {
    if (!profile || !pendingKey) return null;
    const pending = await loadPendingPublishPayment(pendingKey);
    if (!pending?.paymentId) return null;
    try {
      const record = await getPayment(token, profile.id, pending.paymentId);
      if (record?.status === "succeeded") return pending.paymentId;
      if (!record || record.status === "failed" || record.status === "reversed") {
        await clearPendingPublishPayment(pendingKey);
        return null;
      }
      throw new Error("Your earlier publishing fee payment is still being confirmed. Check again in a moment.");
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        await clearPendingPublishPayment(pendingKey);
        return null;
      }
      throw err;
    }
  }

  async function publish() {
    setError("");
    setBusy(true);
    let hasPaidFee = false;
    try {
      let paymentId = await pendingPaymentId();
      if (paymentId != null) {
        hasPaidFee = true;
      } else {
        const paid = await feePayment.pay();
        if (!paid) return;
        paymentId = paid.paymentId;
        await savePendingPublishPayment(pendingKey, paymentId);
        hasPaidFee = true;
      }
      await publishEventDraft(token, event.id, {
        paymentId,
        tickets: tiers.map((tier) => ({ id: Number(tier.id) || undefined, ...tierPayload(tier, feePayment.fee.currency || "MWK") })),
      });
      await clearPendingPublishPayment(pendingKey);
      onDone(Boolean(collection.settings?.ownAccountReady));
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not publish this event.";
      setError(
        hasPaidFee
          ? `${message} Your publishing fee is saved for this draft, so retrying will not charge you again.`
          : message,
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.formCard}>
      <Text style={styles.sectionTitle}>Publish “{String(event.title ?? "event")}”</Text>
      <Text style={styles.muted}>
        Pay the publishing fee to put this draft on sale. You can publish even if your payment collection key is not
        set yet.
      </Text>
      <PaymentCollectionNotice status={collection} verified={session.profile?.isVerified === true} />
      <FeePaymentSheet state={feePayment} description={`Pay this fee to publish the ${w.noun}.`} paidNote="Fee paid. Publishing…" />
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <View style={{ flexDirection: "row", gap: 10, marginTop: 12 }}>
        <Pressable onPress={publish} disabled={busy || profile?.isVerified !== true || !collection.settings?.ownAccountReady} style={[styles.primaryBtn, { flex: 1 }, (busy || profile?.isVerified !== true || !collection.settings?.ownAccountReady) && { opacity: 0.6 }]}>
          {busy ? <ActivityIndicator color={ws.navy950} /> : <Text style={styles.primaryText}>Pay fee & publish</Text>}
        </Pressable>
        <Pressable onPress={onClose} style={[styles.choice, { justifyContent: "center" }]}>
          <Text style={styles.choiceText}>Not yet</Text>
        </Pressable>
      </View>
    </View>
  );
}

/** Publish a listing: fee → payment → create, the same sequence as the web app. */
export function CreateEventPanel({
  session,
  title,
  description,
  categories,
  submitLabel,
  onCreated,
}: {
  session: WorkspaceSession;
  title: string;
  description: string;
  categories: ("event" | "bus" | "flight" | "tourism")[];
  submitLabel: string;
  onCreated: () => void;
}) {
  const { token, profile, reloadProfile } = session;
  const { width } = useWindowDimensions();
  const phone = width < 1024;
  const [category, setCategory] = useState(categories[0]);
  // Bus operators publishing a trip get the general words.
  const w = listingWords(session.role);
  const [extra, setExtra] = useState("");
  const [name, setName] = useState("");
  const [location, setLocation] = useState("");
  const [date, setDate] = useState("");
  const [time, setTime] = useState("18:00");
  const [organizer, setOrganizer] = useState(profile?.businessName ?? "");
  const [descriptionText, setDescriptionText] = useState("");
  const [tiers, setTiers] = useState<TierForm[]>([newTier()]);
  const [poster, setPoster] = useState<string | null>(null);
  const [posterName, setPosterName] = useState("");
  // The fee, its payment method and the live PayChangu status all live in one place.
  const feePayment = useFeePayment({
    token,
    businessProfileId: profile?.id ?? "",
    description: "Publishing fee",
  });
  const { fee } = feePayment;
  const collection = usePaymentCollectionStatus(profile?.id ?? null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [draftReady, setDraftReady] = useState(false);
  const [draftNote, setDraftNote] = useState("");
  const draftHydrated = useRef(false);
  const completed = useRef(false);
  const draftKey = profile?.id != null ? eventDraftKey(profile.id, `create-${categories[0]}`) : "";

  const formSnapshot = useMemo<EventFormDraft>(
    () => ({
      category,
      name,
      location,
      date,
      time,
      organizer,
      descriptionText,
      tiers,
      poster,
      posterName,
      extra,
    }),
    [category, name, location, date, time, organizer, descriptionText, tiers, poster, posterName, extra],
  );

  // Restore any unfinished draft from this device when the form opens.
  useEffect(() => {
    let cancelled = false;
    draftHydrated.current = false;
    setDraftReady(false);
    if (!draftKey) return;
    loadLocalEventDraft<EventFormDraft>(draftKey)
      .then((draft) => {
        if (cancelled || !draft?.data) return;
        const saved = draft.data;
        setCategory(categories.includes(saved.category) ? saved.category : categories[0]);
        setName(String(saved.name ?? ""));
        setExtra(String(saved.extra ?? ""));
        setLocation(String(saved.location ?? ""));
        setDate(String(saved.date ?? ""));
        setTime(String(saved.time || "18:00"));
        setOrganizer(String(saved.organizer ?? profile?.businessName ?? ""));
        setDescriptionText(String(saved.descriptionText ?? ""));
        setTiers(Array.isArray(saved.tiers) && saved.tiers.length ? saved.tiers.map(normalizeTier) : [newTier()]);
        setPoster(typeof saved.poster === "string" && saved.poster ? saved.poster : null);
        setPosterName(String(saved.posterName ?? (saved.poster ? "poster.jpg" : "")));
        setDraftNote(`Unfinished draft restored from this device (auto-saved ${formatSavedTime(draft.savedAt)}).`);
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) {
          draftHydrated.current = true;
          setDraftReady(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [draftKey]);

  // Auto-save even when the form is incomplete, and flush the latest values on leave.
  useEffect(() => {
    if (!draftKey || !draftReady || !draftHydrated.current || completed.current) return;
    let active = true;
    const snapshot = formSnapshot;
    const hasContent = Boolean(
      snapshot.name.trim() ||
        snapshot.location.trim() ||
        snapshot.date.trim() ||
        snapshot.descriptionText.trim() ||
        snapshot.poster ||
        (snapshot.organizer.trim() && snapshot.organizer.trim() !== (profile?.businessName ?? "").trim()) ||
        snapshot.tiers.some(
          (tier) =>
            tier.name.trim() ||
            tier.price.trim() ||
            tier.capacity.trim() ||
            tier.perks.trim() ||
            tier.description.trim() ||
            tier.salesOpensAt.trim() ||
            tier.salesClosesAt.trim() ||
            tier.maxPerPurchase.trim(),
        ),
    );
    const write = async (showNote: boolean) => {
      try {
        if (hasContent) {
          const savedAt = await saveLocalEventDraft(draftKey, snapshot);
          if (showNote && active && !completed.current) {
            setDraftNote(`Draft auto-saved on this device at ${formatSavedTime(savedAt)}.`);
          }
        } else {
          await clearLocalEventDraft(draftKey);
          if (showNote && active) setDraftNote("");
        }
      } catch {
        // Storage can be full or unavailable; publishing still works.
      }
    };
    const timer = setTimeout(() => void write(true), 800);
    return () => {
      active = false;
      clearTimeout(timer);
      if (!completed.current) void write(false);
    };
  }, [draftKey, draftReady, formSnapshot, profile?.businessName]);

  /** Reuses a publishing fee that was already paid for this form. */
  async function pendingPaymentId(key: string): Promise<number | string | null> {
    if (!profile) return null;
    const pending = await loadPendingPublishPayment(key);
    if (!pending?.paymentId) return null;
    try {
      const record = await getPayment(token, profile.id, pending.paymentId);
      if (record?.status === "succeeded") return pending.paymentId;
      if (!record || record.status === "failed" || record.status === "reversed") {
        await clearPendingPublishPayment(key);
        return null;
      }
      throw new Error("Your earlier publishing fee payment is still being confirmed. Check again in a moment.");
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        await clearPendingPublishPayment(key);
        return null;
      }
      throw err;
    }
  }

  /** A flight is stored as "From to To (number)" at "From → To". */
  const listingTitle = () => {
    const base = w.route ? `${name.trim()} to ${location.trim()}` : name.trim();
    return extra.trim() ? `${base} (${extra.trim()})` : base;
  };
  const listingPlace = () => (w.route ? `${name.trim()} → ${location.trim()}` : location.trim());
  const missingBasics = w.route
    ? "Add where the flight leaves from, where it goes and the departure date"
    : `Add the ${w.titleLabel.toLowerCase()}, ${w.placeLabel.toLowerCase()} and date`;

  async function publish() {
    setError("");
    if (!profile) {
      setError("Complete your business profile before publishing.");
      return;
    }
    if (!name.trim() || !location.trim() || !date.trim()) {
      setError(`${missingBasics} before publishing.`);
      return;
    }
    if (tiers.some((tier) => !tier.name.trim() || Number(tier.price) <= 0 || Number(tier.capacity) <= 0)) {
      setError(`Each entry under ${w.tiersTitle.toLowerCase()} needs a name, a price and a number of ${w.capacityPlaceholder.toLowerCase()}.`);
      return;
    }
    setBusy(true);
    let hasPaidFee = false;
    try {
      const pendingKey = pendingPublishKey(profile.id, "create");
      let paymentId = await pendingPaymentId(pendingKey);
      if (paymentId != null) {
        hasPaidFee = true;
        setStatus("Using your paid publishing fee…");
      } else {
        setStatus("Starting the publishing fee payment…");
        const paid = await feePayment.pay();
        if (!paid) {
          setStatus("");
          return; // The payment card shows exactly what went wrong.
        }
        paymentId = paid.paymentId;
        await savePendingPublishPayment(pendingKey, paymentId);
        hasPaidFee = true;
      }
      const price = feePayment.fee;

      const tickets: TicketTierInput[] = tiers.map((tier) => tierPayload(tier, price.currency || "MWK"));

      setStatus("Publishing…");
      const startsAt = new Date(`${date}T${time || "18:00"}:00`).toISOString();
      await createEventListing(token, {
        businessProfileId: profile.id,
        paymentId,
        title: listingTitle(),
        category,
        organizer: organizer.trim() || profile.businessName,
        description: descriptionText.trim() || undefined,
        location: listingPlace(),
        startsAt,
        image: poster ?? undefined,
        tickets,
      });

      await clearPendingPublishPayment(pendingKey);
      completed.current = true;
      if (draftKey) await clearLocalEventDraft(draftKey);
      setDraftNote("");
      setStatus(
        collection.settings?.ownAccountReady
          ? "Published."
          : "Published. Add your payment collection secret key in Settings → Security key to receive ticket payments.",
      );
      await reloadProfile();
      onCreated();
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not publish this listing.";
      setError(
        hasPaidFee
          ? `${message} Your publishing fee is saved for this draft; retry here or when you come back and you will not pay again.`
          : message,
      );
      setStatus("");
    } finally {
      setBusy(false);
    }
  }

  async function pickPoster() {
    setError("");
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const ImagePicker = require("expo-image-picker") as typeof import("expo-image-picker");
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        setError("Allow photo access to choose an event poster.");
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        quality: 0.7,
        allowsEditing: true,
        aspect: [16, 9],
        base64: true,
      });
      if (result.canceled || !result.assets?.length) return;
      const asset = result.assets[0];
      if (asset.base64) {
        setPoster(`data:image/jpeg;base64,${asset.base64}`);
        setPosterName(asset.fileName || "poster.jpg");
      }
    } catch {
      setError("Could not open the photo picker on this device. Publish without a poster, then add one on the web.");
    }
  }

  async function saveDraft() {
    setError("");
    setStatus("");
    if (!profile) {
      setError("Complete your business profile before saving a draft.");
      return;
    }
    const complete =
      Boolean(name.trim() && location.trim() && date.trim()) &&
      tiers.every((tier) => tier.name.trim() && Number(tier.price) > 0 && Number(tier.capacity) > 0);

    // An unfinished form still becomes a local draft instead of being lost.
    if (!complete) {
      if (!draftKey) return;
      try {
        const savedAt = await saveLocalEventDraft(draftKey, formSnapshot);
        setDraftNote(`Draft saved on this device at ${formatSavedTime(savedAt)}.`);
        setStatus("Incomplete draft saved on this device. It will be here when you come back to this form.");
      } catch {
        setError("Could not save the draft on this device.");
      }
      return;
    }

    setBusy(true);
    try {
      setStatus("Saving draft…");
      const startsAt = new Date(`${date}T${time || "18:00"}:00`).toISOString();
      const draft = await createEventDraft(token, {
        businessProfileId: profile.id,
        title: listingTitle(),
        category,
        organizer: organizer.trim() || profile.businessName,
        description: descriptionText.trim() || undefined,
        location: listingPlace(),
        startsAt,
        image: poster,
        tickets: tiers.map((tier) => tierPayload(tier, "MWK")),
      });
      const pendingKey = pendingPublishKey(profile.id, "create");
      const pending = await loadPendingPublishPayment(pendingKey);
      if (draft?.id && pending) {
        await savePendingPublishPayment(pendingPublishKey(profile.id, `draft-${draft.id}`), pending.paymentId);
        await clearPendingPublishPayment(pendingKey);
      }
      completed.current = true;
      if (draftKey) await clearLocalEventDraft(draftKey);
      setDraftNote("");
      setStatus(`Draft saved. Open it from ${w.myTab} to pay the publishing fee and publish.`);
      await reloadProfile();
      onCreated();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save this draft.");
      setStatus("");
    } finally {
      setBusy(false);
    }
  }

  const inputStyle = [styles.input];

  return (
    <View style={{ gap: 16 }}>
      <PageHeader title={title} description={description} />

      <PaymentCollectionNotice status={collection} verified={session.profile?.isVerified === true} />

      <View style={styles.formCard}>
        {categories.length > 1 ? <Text style={styles.label}>Category</Text> : null}
        {categories.length > 1 ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {categories.map((item) => (
            <Pressable
              key={item}
              onPress={() => setCategory(item)}
              style={[styles.choice, category === item && styles.choiceActive]}
            >
              <Text style={[styles.choiceText, category === item && { color: ws.navy950 }]}>{item}</Text>
            </Pressable>
          ))}
        </View>
        ) : null}

        <Text style={styles.label}>{w.titleLabel}</Text>
        <TextInput value={name} onChangeText={setName} placeholder={w.titlePlaceholder} placeholderTextColor="#8a97a8" style={inputStyle} />

        <Text style={styles.label}>{w.placeLabel}</Text>
        <TextInput value={location} onChangeText={setLocation} placeholder={w.placePlaceholder} placeholderTextColor="#8a97a8" style={inputStyle} />

        {w.extraLabel ? (
          <>
            <Text style={styles.label}>{w.extraLabel}</Text>
            <TextInput value={extra} onChangeText={setExtra} placeholder={w.extraPlaceholder} placeholderTextColor="#8a97a8" style={inputStyle} />
          </>
        ) : null}

        <View style={{ flexDirection: phone ? "column" : "row", gap: 10 }}>
          <View style={{ flex: 1 }}>
            <DateField label={w.dateLabel} value={date} onChange={setDate} placeholder="Select date" />
          </View>
          <View style={{ flex: 1 }}>
            <TimeField label={w.timeLabel} value={time} onChange={setTime} placeholder="18:00" />
          </View>
        </View>

        <Text style={styles.label}>{w.hostLabel}</Text>
        <TextInput value={organizer} onChangeText={setOrganizer} placeholder={w.hostPlaceholder} placeholderTextColor="#8a97a8" style={inputStyle} />

        <Text style={styles.label}>Description (optional)</Text>
        <TextInput
          value={descriptionText}
          onChangeText={setDescriptionText}
          placeholder={w.detailsPlaceholder}
          placeholderTextColor="#8a97a8"
          multiline
          style={[styles.input, { height: 84, textAlignVertical: "top", paddingTop: 12 }]}
        />

        <ImageField
          label={w.imageLabel}
          hint="Shown on every ticket customers buy."
          value={poster}
          onChange={(value) => { setPoster(value); setPosterName(value ? "poster.jpg" : ""); }}
          onError={setError}
        />

        <View style={styles.tierHeader}>
          <Text style={styles.sectionTitle}>{w.tiersTitle}</Text>
          <Pressable onPress={() => setTiers((prev) => [...prev, newTier()])} style={styles.smallBtn}>
            <Text style={styles.smallBtnText}>{w.addTier}</Text>
          </Pressable>
        </View>

        {tiers.map((tier) => (
          <View key={tier.id} style={styles.tierCard}>
            <TextInput
              value={tier.name}
              onChangeText={(v) => setTiers((prev) => prev.map((t) => (t.id === tier.id ? { ...t, name: v } : t)))}
              placeholder={w.tierPlaceholder}
              placeholderTextColor="#8a97a8"
              style={inputStyle}
            />
            <View style={{ flexDirection: phone ? "column" : "row", gap: 8 }}>
              <TextInput
                value={tier.price}
                onChangeText={(v) => setTiers((prev) => prev.map((t) => (t.id === tier.id ? { ...t, price: v } : t)))}
                placeholder={fee.currency}
                placeholderTextColor="#8a97a8"
                keyboardType="numeric"
                style={styles.input}
              />
              <TextInput
                value={tier.capacity}
                onChangeText={(v) => setTiers((prev) => prev.map((t) => (t.id === tier.id ? { ...t, capacity: v } : t)))}
                placeholder={w.capacityPlaceholder}
                placeholderTextColor="#8a97a8"
                keyboardType="numeric"
                style={styles.input}
              />
            </View>
            <TextInput
              value={tier.perks}
              onChangeText={(v) => setTiers((prev) => prev.map((t) => (t.id === tier.id ? { ...t, perks: v } : t)))}
              placeholder={w.perksPlaceholder}
              placeholderTextColor="#8a97a8"
              style={inputStyle}
            />
            <TextInput
              value={tier.description}
              onChangeText={(v) => setTiers((prev) => prev.map((t) => (t.id === tier.id ? { ...t, description: v } : t)))}
              placeholder="Description & benefits (optional)"
              placeholderTextColor="#8a97a8"
              style={inputStyle}
            />
            <View style={{ flexDirection: phone ? "column" : "row", gap: 8 }}>
              <TextInput
                value={tier.salesOpensAt}
                onChangeText={(v) => setTiers((prev) => prev.map((t) => (t.id === tier.id ? { ...t, salesOpensAt: v } : t)))}
                placeholder="Sales open (optional)"
                placeholderTextColor="#8a97a8"
                style={styles.input}
              />
              <TextInput
                value={tier.salesClosesAt}
                onChangeText={(v) => setTiers((prev) => prev.map((t) => (t.id === tier.id ? { ...t, salesClosesAt: v } : t)))}
                placeholder="Sales close (optional)"
                placeholderTextColor="#8a97a8"
                style={styles.input}
              />
            </View>
            <TextInput
              value={tier.maxPerPurchase}
              onChangeText={(v) => setTiers((prev) => prev.map((t) => (t.id === tier.id ? { ...t, maxPerPurchase: v } : t)))}
              placeholder="Max per purchase (optional)"
              placeholderTextColor="#8a97a8"
              keyboardType="numeric"
              style={inputStyle}
            />
                        {tiers.length > 1 && (
              <Pressable
                onPress={() => setTiers((prev) => prev.filter((t) => t.id !== tier.id))}
                style={styles.removeBtn}
              >
                <Text style={styles.removeText}>Remove</Text>
              </Pressable>
            )}
          </View>
        ))}

        <FeePaymentSheet
          state={feePayment}
          description={
            collection.settings && !collection.settings.ownAccountReady
              ? "Pay this fee to publish the event. You can add your payment collection secret key later."
              : "Pay this fee to put your event on sale. Ticket money still goes to your business."
          }
          paidNote="Fee paid. Your listing is being created."
        />

        {error ? <Text style={styles.error}>{error}</Text> : null}
        {status ? <Text style={styles.statusText}>{status}</Text> : null}
        {draftNote ? <Text style={styles.draftNote}>{draftNote}</Text> : null}

        <Pressable
          onPress={publish}
          disabled={busy || !draftReady || profile?.isVerified !== true || !collection.settings?.ownAccountReady}
          style={[styles.primaryBtn, { marginTop: 6 }, (busy || !draftReady || profile?.isVerified !== true || !collection.settings?.ownAccountReady) && { opacity: 0.6 }]}
        >
          {busy ? <ActivityIndicator color={ws.navy950} /> : <Text style={styles.primaryText}>{submitLabel}</Text>}
        </Pressable>
        <Pressable
          onPress={saveDraft}
          disabled={busy || !draftReady}
          style={[styles.choice, { marginTop: 10, alignItems: "center" }, (busy || !draftReady) && { opacity: 0.6 }]}
        >
          <Text style={styles.choiceText}>Save as draft (no fee yet)</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  primaryBtn: {
    backgroundColor: ws.gold500,
    borderRadius: ws.radiusFull,
    paddingHorizontal: 20,
    paddingVertical: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryText: { color: ws.navy950, fontSize: 13, fontWeight: "700" },
  muted: { color: ws.inkMuted, fontSize: 13 },
  error: {
    color: "#b3261e",
    backgroundColor: ws.errorSurface,
    borderRadius: ws.radiusMd,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 13,
  },
  row: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: ws.glassBorderSoft,
    borderRadius: ws.radiusLg,
    padding: 16,
  },
  rowTitle: { color: ws.ink, fontSize: 15, fontWeight: "600" },
  thumbBox: { width: 64, height: 64, borderRadius: 10, overflow: "hidden", backgroundColor: "#e8edf3", alignItems: "center", justifyContent: "center", flexShrink: 0 },
  thumb: { width: "100%", height: "100%" },
  rowMeta: { color: ws.navy200, fontSize: 12, marginTop: 5 },
  chevron: { color: ws.navy300, fontSize: 12, marginTop: 3 },
  tierRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    backgroundColor: "#ffffff",
    borderRadius: ws.radiusSm,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  tierName: { color: ws.ink, fontSize: 12, fontWeight: "600" },
  tierMeta: { color: ws.navy300, fontSize: 11 },
  formCard: {
    backgroundColor: ws.glass,
    borderWidth: 1,
    borderColor: ws.glassBorderSoft,
    borderRadius: ws.radiusXl,
    padding: 18,
  },
  label: { color: ws.navy300, fontSize: 11, fontWeight: "600", marginTop: 12, marginBottom: 6 },
  input: {
    fontFamily: "Poppins_400Regular",
    width: "100%" as const,
    alignSelf: "stretch" as const,
    height: 44,
    borderRadius: ws.radiusMd,
    borderWidth: 1,
    borderColor: ws.glassBorder,
    backgroundColor: "#ffffff",
    paddingHorizontal: 12,
    color: ws.ink,
    fontSize: 14,
  },
  choice: {
    borderRadius: ws.radiusFull,
    borderWidth: 1,
    borderColor: ws.glassBorder,
    paddingHorizontal: 14,
    paddingVertical: 8,
    backgroundColor: "#ffffff",
  },
  choiceActive: { backgroundColor: ws.gold500, borderColor: ws.gold500 },
  choiceText: { color: ws.ink, fontSize: 12, fontWeight: "600", textTransform: "capitalize" },
  tierHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 20 },
  sectionTitle: { color: ws.ink, fontSize: 14, fontWeight: "600" },
  smallBtn: {
    borderRadius: ws.radiusFull,
    borderWidth: 1,
    borderColor: ws.glassBorder,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  smallBtnText: { color: ws.gold300, fontSize: 11, fontWeight: "700" },
  tierCard: {
    gap: 8,
    alignItems: "stretch" as const,
    backgroundColor: "#f8fafc",
    borderRadius: ws.radiusLg,
    padding: 12,
    marginTop: 10,
  },
  removeBtn: { paddingVertical: 4 },
  removeText: { color: ws.error, fontSize: 11, fontWeight: "700" },
  actionRow: { flexDirection: "row", gap: 8, marginTop: 12, alignItems: "center", flexWrap: "wrap" },
  actionText: { color: ws.navy800, fontSize: 11, fontWeight: "700" },
  feeNote: { color: ws.navy300, fontSize: 11, marginTop: 14, lineHeight: 16 },
  statusText: { color: ws.gold300, fontSize: 12, marginTop: 10 },
  draftNote: { color: ws.inkMuted, fontSize: 11, marginTop: 8 },

  salesBox: {
    marginTop: 12,
    backgroundColor: "#ffffff",
    borderRadius: ws.radiusSm,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 4,
  },
  salesTitle: { color: ws.ink, fontSize: 12, fontWeight: "700" },
  salesLine: { color: ws.navy300, fontSize: 12, lineHeight: 17 },
});
