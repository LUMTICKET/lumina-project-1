import { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import type { WorkspaceSession } from "../../hooks/useWorkspaceSession";
import {
  createEventListing,
  deleteEventListing,
  getEvent,
  getPublishingFee,
  startPublishingPayment,
  updateEventListing,
  waitForPayment,
  type PaymentMethod,
  type TicketTierInput,
} from "../../lib/api";
import { formatEventDate, formatPrice } from "../../lib/format";
import { useDashboardData } from "../../lib/useDashboardData";
import { EmptyNote, PageHeader, Pill } from "./ui";
import { ws } from "./theme";

interface TierForm {
  id: string;
  name: string;
  price: string;
  capacity: string;
  perks: string;
}

function makeId() {
  return Math.random().toString(36).slice(2, 9);
}

function newTier(): TierForm {
  return { id: makeId(), name: "", price: "", capacity: "", perks: "" };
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
  const data = useDashboardData(token, profile?.id ?? null);
  const events = useMemo(
    () => (category ? data.events.filter((event) => event.category === category) : data.events),
    [data.events, category],
  );
  const [openId, setOpenId] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [editForm, setEditForm] = useState({ title: "", location: "", organizer: "", description: "", date: "", time: "12:00" });
  const [editTiers, setEditTiers] = useState<(TierForm & { id?: string })[]>([]);
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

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
        date: Number.isNaN(startsAt.getTime()) ? "" : startsAt.toISOString().slice(0, 10),
        time: Number.isNaN(startsAt.getTime()) ? "12:00" : startsAt.toISOString().slice(11, 16),
      });
      setEditTiers(
        (detail?.tickets ?? []).map((ticket) => ({
          id: String(ticket.id),
          name: ticket.name,
          price: String(ticket.price),
          capacity: String(ticket.capacity),
          perks: (ticket.perks ?? []).join(","),
        })),
      );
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
        tickets: editTiers.map((tier) => ({
          ...(tier.id ? { id: tier.id } : {}),
          name: tier.name.trim(),
          price: Number(tier.price),
          capacity: Number(tier.capacity),
          perks: tier.perks.split(",").map((perk) => perk.trim()).filter(Boolean),
        })),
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

      {data.loading ? <Text style={styles.muted}>Loading listings…</Text> : null}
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
              onPress={() => setOpenId(expanded ? null : String(event.id))}
              style={styles.row}
            >
              <View style={{ flex: 1, minWidth: 0 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <Text style={styles.rowTitle}>{event.title}</Text>
                  <Pill label={String(event.category ?? "event")} tone="info" />
                </View>
                <Text style={styles.rowMeta}>
                  {formatEventDate(event.startsAt)} · {event.location || "—"}
                  {tickets.length ? ` · ${Math.max(capacity - remaining, 0)} of ${capacity} sold` : ""}
                </Text>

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
                      placeholder="Title"
                      placeholderTextColor="#8a97a8"
                      style={styles.input}
                    />
                    <TextInput
                      value={editForm.location}
                      onChangeText={(value) => setEditForm((c) => ({ ...c, location: value }))}
                      placeholder="Location"
                      placeholderTextColor="#8a97a8"
                      style={styles.input}
                    />
                    <View style={{ flexDirection: "row", gap: 8 }}>
                      <TextInput
                        value={editForm.date}
                        onChangeText={(value) => setEditForm((c) => ({ ...c, date: value }))}
                        placeholder="YYYY-MM-DD"
                        placeholderTextColor="#8a97a8"
                        style={[styles.input, { flex: 1 }]}
                      />
                      <TextInput
                        value={editForm.time}
                        onChangeText={(value) => setEditForm((c) => ({ ...c, time: value }))}
                        placeholder="18:00"
                        placeholderTextColor="#8a97a8"
                        style={[styles.input, { flex: 1 }]}
                      />
                    </View>
                    <TextInput
                      value={editForm.organizer}
                      onChangeText={(value) => setEditForm((c) => ({ ...c, organizer: value }))}
                      placeholder="Organizer"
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

                    <Text style={styles.label}>Ticket types</Text>
                    {editTiers.map((tier, index) => (
                      <View key={tier.id ?? `new-${index}`} style={styles.tierCard}>
                        <TextInput
                          value={tier.name}
                          onChangeText={(value) => setEditTiers((prev) => prev.map((t, i) => (i === index ? { ...t, name: value } : t)))}
                          placeholder="Ticket name"
                          placeholderTextColor="#8a97a8"
                          style={styles.input}
                        />
                        <View style={{ flexDirection: "row", gap: 8 }}>
                          <TextInput
                            value={tier.price}
                            onChangeText={(value) => setEditTiers((prev) => prev.map((t, i) => (i === index ? { ...t, price: value } : t)))}
                            placeholder="Price"
                            placeholderTextColor="#8a97a8"
                            keyboardType="numeric"
                            style={[styles.input, { flex: 1 }]}
                          />
                          <TextInput
                            value={tier.capacity}
                            onChangeText={(value) => setEditTiers((prev) => prev.map((t, i) => (i === index ? { ...t, capacity: value } : t)))}
                            placeholder="Capacity"
                            placeholderTextColor="#8a97a8"
                            keyboardType="numeric"
                            style={[styles.input, { flex: 1 }]}
                          />
                        </View>
                        <View style={{ flexDirection: "row", gap: 10 }}>
                          <Pressable
                            onPress={() => setEditTiers((prev) => [...prev, newTier()])}
                            style={styles.smallBtn}
                          >
                            <Text style={styles.smallBtnText}>+ Add type</Text>
                          </Pressable>
                          {editTiers.length > 1 ? (
                            <Pressable
                              onPress={() => setEditTiers((prev) => prev.filter((_, i) => i !== index))}
                              style={styles.removeBtn}
                            >
                              <Text style={styles.removeText}>Remove type</Text>
                            </Pressable>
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
                  <View style={{ flexDirection: "row", gap: 12, marginTop: 12, alignItems: "center" }}>
                    <Pressable onPress={() => startEdit(String(event.id))} disabled={busy === `edit-${event.id}`}>
                      <Text style={styles.actionText}>{busy === `edit-${event.id}` ? "Opening…" : "Edit"}</Text>
                    </Pressable>
                    <Pressable onPress={() => removeEvent(String(event.id))} disabled={busy === `del-${event.id}`}>
                      <Text style={styles.removeText}>
                        {busy === `del-${event.id}`
                          ? "Deleting…"
                          : confirmDelete === String(event.id)
                            ? "Tap again to confirm"
                            : "Delete"}
                      </Text>
                    </Pressable>
                  </View>
                )}
              </View>
              <Text style={styles.chevron}>{expanded ? "▴" : "▾"}</Text>
            </Pressable>
          );
        })}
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
  const [category, setCategory] = useState(categories[0]);
  const [name, setName] = useState("");
  const [location, setLocation] = useState("");
  const [date, setDate] = useState("");
  const [time, setTime] = useState("18:00");
  const [organizer, setOrganizer] = useState(profile?.businessName ?? "");
  const [descriptionText, setDescriptionText] = useState("");
  const [tiers, setTiers] = useState<TierForm[]>([newTier()]);
  const [method, setMethod] = useState<PaymentMethod>("tnm");
  const [phone, setPhone] = useState("");
  const [fee, setFee] = useState<{ amount: number; currency: string }>({ amount: 2000, currency: "MWK" });

  // Show the real publishing fee before the owner starts, so there is no surprise at the end.
  useEffect(() => {
    let active = true;
    getPublishingFee()
      .then((price) => {
        if (active && Number(price?.amount) > 0) setFee(price);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");

  async function publish() {
    setError("");
    if (!profile) {
      setError("Complete your business profile before publishing.");
      return;
    }
    if (!name.trim() || !location.trim() || !date.trim()) {
      setError("Add a title, location and date before publishing.");
      return;
    }
    if (tiers.some((tier) => !tier.name.trim() || Number(tier.price) <= 0 || Number(tier.capacity) <= 0)) {
      setError("Each ticket type needs a name, a price and a capacity.");
      return;
    }
    setBusy(true);
    try {
      setStatus("Checking the publishing fee…");
      const price = await getPublishingFee().catch(() => ({ amount: 2000, currency: "MWK" }));
      setFee(price);

      setStatus("Starting payment…");
      const payment = await startPublishingPayment(token, {
        businessProfileId: profile.id,
        amount: price.amount,
        method,
        phone: method === "card" ? undefined : phone || undefined,
        description: `Publishing fee — ${name.trim()}`,
      });
      if (!payment?.id) throw new Error("The payment was not created.");

      setStatus("Waiting for the payment to be confirmed…");
      const result = await waitForPayment(token, profile.id, payment.id, {
        timeoutMs: 180_000,
        intervalMs: 3_000,
      });
      if (result !== "succeeded") {
        throw new Error(
          result === "timeout"
            ? "The payment is still pending. Check the payment again before publishing."
            : `The payment ${result}. Please try again.`,
        );
      }

      const tickets: TicketTierInput[] = tiers.map((tier) => ({
        name: tier.name.trim(),
        price: Number(tier.price),
        currency: price.currency || "MWK",
        capacity: Number(tier.capacity),
        perks: tier.perks
          .split(",")
          .map((perk) => perk.trim())
          .filter(Boolean),
      }));

      setStatus("Publishing…");
      const startsAt = new Date(`${date}T${time || "18:00"}:00`).toISOString();
      await createEventListing(token, {
        businessProfileId: profile.id,
        paymentId: payment.id,
        title: name.trim(),
        category,
        organizer: organizer.trim() || profile.businessName,
        description: descriptionText.trim() || undefined,
        location: location.trim(),
        startsAt,
        tickets,
      });

      setStatus("Published.");
      await reloadProfile();
      onCreated();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not publish this listing.");
      setStatus("");
    } finally {
      setBusy(false);
    }
  }

  const inputStyle = [styles.input];

  return (
    <View style={{ gap: 16 }}>
      <PageHeader title={title} description={description} />

      <View style={styles.formCard}>
        <Text style={styles.label}>Category</Text>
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

        <Text style={styles.label}>Title</Text>
        <TextInput value={name} onChangeText={setName} placeholder="e.g. Lilongwe Food Fest" placeholderTextColor="#8a97a8" style={inputStyle} />

        <Text style={styles.label}>Location</Text>
        <TextInput value={location} onChangeText={setLocation} placeholder="Venue or terminal" placeholderTextColor="#8a97a8" style={inputStyle} />

        <View style={{ flexDirection: "row", gap: 10 }}>
          <View style={{ flex: 1 }}>
            <Text style={styles.label}>Date (YYYY-MM-DD)</Text>
            <TextInput value={date} onChangeText={setDate} placeholder="2026-09-20" placeholderTextColor="#8a97a8" style={inputStyle} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.label}>Time</Text>
            <TextInput value={time} onChangeText={setTime} placeholder="18:00" placeholderTextColor="#8a97a8" style={inputStyle} />
          </View>
        </View>

        <Text style={styles.label}>Organizer</Text>
        <TextInput value={organizer} onChangeText={setOrganizer} placeholder="Business or host name" placeholderTextColor="#8a97a8" style={inputStyle} />

        <Text style={styles.label}>Description (optional)</Text>
        <TextInput
          value={descriptionText}
          onChangeText={setDescriptionText}
          placeholder="What customers should know"
          placeholderTextColor="#8a97a8"
          multiline
          style={[styles.input, { height: 84, textAlignVertical: "top", paddingTop: 12 }]}
        />

        <View style={styles.tierHeader}>
          <Text style={styles.sectionTitle}>Ticket types</Text>
          <Pressable onPress={() => setTiers((prev) => [...prev, newTier()])} style={styles.smallBtn}>
            <Text style={styles.smallBtnText}>+ Add type</Text>
          </Pressable>
        </View>

        {tiers.map((tier) => (
          <View key={tier.id} style={styles.tierCard}>
            <TextInput
              value={tier.name}
              onChangeText={(v) => setTiers((prev) => prev.map((t) => (t.id === tier.id ? { ...t, name: v } : t)))}
              placeholder="Ticket name (e.g. General Admission)"
              placeholderTextColor="#8a97a8"
              style={inputStyle}
            />
            <View style={{ flexDirection: "row", gap: 8 }}>
              <TextInput
                value={tier.price}
                onChangeText={(v) => setTiers((prev) => prev.map((t) => (t.id === tier.id ? { ...t, price: v } : t)))}
                placeholder={fee.currency}
                placeholderTextColor="#8a97a8"
                keyboardType="numeric"
                style={[styles.input, { flex: 1 }]}
              />
              <TextInput
                value={tier.capacity}
                onChangeText={(v) => setTiers((prev) => prev.map((t) => (t.id === tier.id ? { ...t, capacity: v } : t)))}
                placeholder="Capacity"
                placeholderTextColor="#8a97a8"
                keyboardType="numeric"
                style={[styles.input, { flex: 1 }]}
              />
            </View>
            <TextInput
              value={tier.perks}
              onChangeText={(v) => setTiers((prev) => prev.map((t) => (t.id === tier.id ? { ...t, perks: v } : t)))}
              placeholder="Perks, comma separated"
              placeholderTextColor="#8a97a8"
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

        <Text style={styles.label}>Publishing fee payment</Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {(["tnm", "airtel", "card"] as PaymentMethod[]).map((item) => (
            <Pressable
              key={item}
              onPress={() => setMethod(item)}
              style={[styles.choice, method === item && styles.choiceActive]}
            >
              <Text style={[styles.choiceText, method === item && { color: ws.navy950 }]}>
                {item === "tnm" ? "TNM Mpamba" : item === "airtel" ? "Airtel Money" : "Card"}
              </Text>
            </Pressable>
          ))}
        </View>
        {method !== "card" && (
          <>
            <Text style={styles.label}>Mobile money number</Text>
            <TextInput
              value={phone}
              onChangeText={setPhone}
              placeholder="e.g. 0991234567"
              placeholderTextColor="#8a97a8"
              keyboardType="phone-pad"
              style={inputStyle}
            />
          </>
        )}

        <Text style={styles.feeNote}>
          Publishing fee: {formatPrice(fee.amount, fee.currency)}, paid by mobile money to Lumticket. The
          listing is created only after the payment succeeds.
        </Text>

        {error ? <Text style={styles.error}>{error}</Text> : null}
        {status ? <Text style={styles.statusText}>{status}</Text> : null}

        <Pressable onPress={publish} disabled={busy} style={[styles.primaryBtn, { marginTop: 6 }, busy && { opacity: 0.6 }]}>
          {busy ? <ActivityIndicator color={ws.navy950} /> : <Text style={styles.primaryText}>{submitLabel}</Text>}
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
    backgroundColor: "#f8fafc",
    borderRadius: ws.radiusLg,
    padding: 12,
    marginTop: 10,
  },
  removeBtn: { paddingVertical: 4 },
  removeText: { color: ws.error, fontSize: 11, fontWeight: "700" },
  actionText: { color: ws.navy800, fontSize: 11, fontWeight: "700" },
  feeNote: { color: ws.navy300, fontSize: 11, marginTop: 14, lineHeight: 16 },
  statusText: { color: ws.gold300, fontSize: 12, marginTop: 10 },
});
