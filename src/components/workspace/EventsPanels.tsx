import { useMemo, useState } from "react";
import { Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import { Text } from "./AppText";
import type { WorkspaceSession } from "../../hooks/useWorkspaceSession";
import {
  createEventListing,
  getPublishingFee,
  startPublishingPayment,
  waitForPayment,
  type PaymentMethod,
  type TicketTierInput,
} from "../../lib/api";
import { formatEventDate, formatPrice } from "../../lib/format";
import { useDashboardData } from "../../lib/useDashboardData";
import {
  Btn,
  Chip,
  EmptyNote,
  FieldBox,
  FieldInput,
  PageHeader,
  Pill,
  TableCard,
  tableStyles,
} from "./ui";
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
  const { width } = useWindowDimensions();
  const phone = width < 640;
  const data = useDashboardData(token, profile?.id ?? null);
  const events = useMemo(
    () => (category ? data.events.filter((event) => event.category === category) : data.events),
    [data.events, category],
  );
  const [openId, setOpenId] = useState<string | null>(null);

  if (!profile) {
    return (
      <View style={{ gap: 14 }}>
        <PageHeader title={title} description={description} />
        <EmptyNote>{"Complete your business profile first — listings belong to a business."}</EmptyNote>
      </View>
    );
  }

  return (
    <View style={{ gap: 14 }}>
      <PageHeader title={title} description={description} />

      <View style={styles.actionRow}>
        <Btn label={createLabel} variant="gold" onPress={onCreate} />
      </View>

      {data.loading ? <Text style={styles.muted}>Loading listings…</Text> : null}
      {data.errors.events ? <Text style={styles.error}>{data.errors.events}</Text> : null}

      {!data.loading && events.length === 0 ? <EmptyNote>{emptyLabel}</EmptyNote> : null}

      {events.length > 0 ? (
        <TableCard>
          {!phone && (
            <View style={tableStyles.headRow}>
              <Text style={[tableStyles.th, { flex: 2 }]}>Name</Text>
              <Text style={[tableStyles.th, { flex: 1.5 }]}>Date</Text>
              <Text style={[tableStyles.th, { flex: 1.3 }]}>Location</Text>
              <Text style={[tableStyles.th, { flex: 1 }]}>Sold</Text>
              <View style={{ width: 22 }} />
            </View>
          )}
          {events.map((event) => {
            const detail = data.details[String(event.id)];
            const tickets = detail?.tickets ?? [];
            const capacity = tickets.reduce((n, t) => n + Number(t.capacity || 0), 0);
            const remaining = tickets.reduce((n, t) => n + Number(t.remaining || 0), 0);
            const expanded = openId === String(event.id);
            return (
              <View key={String(event.id)}>
                <Pressable onPress={() => setOpenId(expanded ? null : String(event.id))} style={tableStyles.row}>
                  <View style={[tableStyles.cell, { flex: 2 }]}>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                      <Text style={tableStyles.tdStrong}>{event.title}</Text>
                      <Pill label={String(event.category ?? "event")} tone="info" />
                    </View>
                    {phone ? (
                      <Text style={tableStyles.tdHint}>
                        {formatEventDate(event.startsAt)} · {event.location || "—"}
                        {tickets.length ? ` · ${Math.max(capacity - remaining, 0)} of ${capacity} sold` : ""}
                      </Text>
                    ) : null}
                  </View>
                  {!phone && (
                    <>
                      <Text style={[tableStyles.td, tableStyles.cell, { flex: 1.5 }]}>
                        {formatEventDate(event.startsAt)}
                      </Text>
                      <Text style={[tableStyles.td, tableStyles.cell, { flex: 1.3 }]} numberOfLines={1}>
                        {event.location || "—"}
                      </Text>
                      <Text style={[tableStyles.td, tableStyles.cell, { flex: 1 }]}>
                        {tickets.length ? `${Math.max(capacity - remaining, 0)} / ${capacity}` : "—"}
                      </Text>
                    </>
                  )}
                  <Text style={[styles.chevron, { width: 22, textAlign: "right" }]}>{expanded ? "▴" : "▾"}</Text>
                </Pressable>
                {expanded ? (
                  <View style={styles.expandBox}>
                    {tickets.length === 0 ? (
                      <Text style={[styles.muted, { fontSize: 12 }]}>No ticket types on this listing yet.</Text>
                    ) : (
                      tickets.map((ticket) => (
                        <View key={String(ticket.id)} style={styles.tierLine}>
                          <Text style={styles.tierName}>{ticket.name}</Text>
                          <Text style={styles.tierMeta}>
                            {formatPrice(Number(ticket.price), ticket.currency)} · {Number(ticket.remaining)} left of{" "}
                            {Number(ticket.capacity)}
                          </Text>
                        </View>
                      ))
                    )}
                  </View>
                ) : null}
              </View>
            );
          })}
        </TableCard>
      ) : null}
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
  const desktop = width >= 720;
  const half = desktop ? "48.9%" : "100%";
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

  function updateTier(id: string, patch: Partial<TierForm>) {
    setTiers((prev) => prev.map((tier) => (tier.id === id ? { ...tier, ...patch } : tier)));
  }

  return (
    <View style={{ gap: 14 }}>
      <PageHeader title={title} description={description} />

      <View style={styles.card}>
        <View style={{ gap: 8 }}>
          <Text style={styles.fieldLabel}>Category</Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {categories.map((item) => (
              <Chip
                key={item}
                label={item.charAt(0).toUpperCase() + item.slice(1)}
                active={category === item}
                onPress={() => setCategory(item)}
              />
            ))}
          </View>
        </View>

        <View style={styles.fieldGrid}>
          <FieldBox label="Title" style={{ width: half }}>
            <FieldInput value={name} onChangeText={setName} placeholder="e.g. Lilongwe Food Fest" />
          </FieldBox>
          <FieldBox label="Location" style={{ width: half }}>
            <FieldInput value={location} onChangeText={setLocation} placeholder="Venue or terminal" />
          </FieldBox>
          <FieldBox label="Date (YYYY-MM-DD)" style={{ width: half }}>
            <FieldInput value={date} onChangeText={setDate} placeholder="2026-09-20" />
          </FieldBox>
          <FieldBox label="Time" style={{ width: half }}>
            <FieldInput value={time} onChangeText={setTime} placeholder="18:00" />
          </FieldBox>
          <FieldBox label="Organizer" style={{ width: "100%" }}>
            <FieldInput value={organizer} onChangeText={setOrganizer} placeholder="Business or host name" />
          </FieldBox>
          <FieldBox label="Description (optional)" style={{ width: "100%" }}>
            <FieldInput
              value={descriptionText}
              onChangeText={setDescriptionText}
              placeholder="What customers should know"
              multiline
            />
          </FieldBox>
        </View>

        <Text style={styles.sectionTitle}>Ticket types</Text>
        {tiers.map((tier, index) => (
          <View key={tier.id} style={styles.tierCard}>
            <View style={styles.fieldGrid}>
              <FieldBox label="Ticket name" style={{ flexGrow: 2, flexBasis: 190 }}>
                <FieldInput
                  value={tier.name}
                  onChangeText={(v) => updateTier(tier.id, { name: v })}
                  placeholder="e.g. General Admission"
                />
              </FieldBox>
              <FieldBox label={`Price (${fee.currency})`} style={{ flexGrow: 1, flexBasis: 110 }}>
                <FieldInput
                  value={tier.price}
                  onChangeText={(v) => updateTier(tier.id, { price: v })}
                  keyboardType="numeric"
                />
              </FieldBox>
              <FieldBox label="Quantity" style={{ flexGrow: 1, flexBasis: 110 }}>
                <FieldInput
                  value={tier.capacity}
                  onChangeText={(v) => updateTier(tier.id, { capacity: v })}
                  keyboardType="numeric"
                />
              </FieldBox>
              <FieldBox label="Perks, comma separated" style={{ flexGrow: 2, flexBasis: 190 }}>
                <FieldInput
                  value={tier.perks}
                  onChangeText={(v) => updateTier(tier.id, { perks: v })}
                  placeholder="Optional"
                />
              </FieldBox>
            </View>
            {tiers.length > 1 && (
              <Pressable
                onPress={() => setTiers((prev) => prev.filter((t) => t.id !== tier.id))}
                style={styles.removeBtn}
              >
                <Text style={styles.removeText}>Remove ticket type {index + 1}</Text>
              </Pressable>
            )}
          </View>
        ))}

        <View style={{ gap: 8 }}>
          <Text style={styles.fieldLabel}>Publishing fee payment</Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {(["tnm", "airtel", "card"] as PaymentMethod[]).map((item) => (
              <Chip
                key={item}
                label={item === "tnm" ? "TNM Mpamba" : item === "airtel" ? "Airtel Money" : "Card"}
                active={method === item}
                onPress={() => setMethod(item)}
              />
            ))}
          </View>
        </View>
        {method !== "card" && (
          <FieldBox label="Mobile money number">
            <FieldInput
              value={phone}
              onChangeText={setPhone}
              placeholder="e.g. 0991234567"
              keyboardType="phone-pad"
            />
          </FieldBox>
        )}

        <Text style={styles.feeNote}>
          Publishing fee: {formatPrice(fee.amount, fee.currency)}. The listing is created only after the payment succeeds.
        </Text>

        {error ? <Text style={styles.error}>{error}</Text> : null}
        {status ? <Text style={styles.statusText}>{status}</Text> : null}

        <View style={styles.actionRow}>
          <Btn label="Add ticket type" variant="outline" onPress={() => setTiers((prev) => [...prev, newTier()])} />
          <Btn label={submitLabel} variant="gold" onPress={publish} busy={busy} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: "#ffffff",
    borderRadius: 16,
    padding: 18,
    gap: 12,
  },
  muted: { color: ws.inkMuted, fontSize: 13 },
  error: {
    color: ws.error,
    backgroundColor: ws.errorSurface,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 13,
    lineHeight: 18,
  },
  chevron: { color: ws.inkMuted, fontSize: 12 },
  expandBox: {
    gap: 6,
    backgroundColor: "#f3f5f9",
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  tierLine: { gap: 2 },
  tierName: { color: ws.ink, fontSize: 13, fontWeight: "600" },
  tierMeta: { color: ws.inkMuted, fontSize: 12 },
  fieldGrid: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  fieldLabel: { color: ws.inkMuted, fontSize: 11 },
  sectionTitle: { color: ws.ink, fontSize: 16, fontWeight: "600", marginTop: 4 },
  tierCard: {
    gap: 8,
    borderWidth: 1,
    borderColor: "#e3e7ef",
    borderRadius: 12,
    padding: 12,
  },
  removeBtn: { alignSelf: "flex-start", paddingVertical: 4 },
  removeText: { color: ws.error, fontSize: 12, fontWeight: "600" },
  feeNote: { color: ws.inkMuted, fontSize: 12, lineHeight: 18 },
  statusText: { color: ws.navy950, fontSize: 13, fontWeight: "500" },
  actionRow: { flexDirection: "row", flexWrap: "wrap", gap: 12, alignItems: "center", marginTop: 2 },
});
