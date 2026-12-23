import { Feather } from "@expo/vector-icons";
import DateTimePicker, { DateTimePickerEvent } from "@react-native-community/datetimepicker";
import { createElement, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import { useLumTheme } from "../theme/ThemeContext";
import { fontFamilies, radii, spacing } from "../theme/tokens";
import { getToken } from "../services/auth";
import { useAuth } from "../context/AuthContext";
import { ApiError, getPayment } from "../lib/api";
import {
  clearLocalEventDraft,
  clearPendingPublishPayment,
  eventDraftKey,
  loadLocalEventDraft,
  loadPendingPublishPayment,
  pendingPublishKey,
  saveLocalEventDraft,
  savePendingPublishPayment,
} from "../lib/eventDraft";
import PaymentPage, { PurchasePayload } from "./PaymentPage";
import { CreatedEvent, getCreatedEvents } from "../services/events";

/* ------------------------------------------------------------------ */
// Types
/* ------------------------------------------------------------------ */
type CategoryKey = "event" | "bus" | "flight" | "tourism";
type CreateScreen = "form" | "checkout" | "success";
type PaymentMethod = "tnm" | "airtel" | "card";

interface TierForm {
  id: string;
  name: string;
  price: string;
  currency: string;
  perks: string;
  remaining: string;
}

interface RouteForm {
  from: string;
  to: string;
  duration: string;
  stops: string;
}

interface CreateFormDraft {
  activeIndex: number;
  imageName: string;
  title: string;
  subtitle: string;
  organizer: string;
  date: string;
  selectedDate: string | null;
  time: string;
  selectedTime: string | null;
  location: string;
  route: RouteForm;
  description: string;
  tags: string[];
  tiers: TierForm[];
  maxPerUser: string;
  payMethod: PaymentMethod;
}

interface CategoryMeta {
  key: CategoryKey;
  label: string;
  icon: keyof typeof Feather.glyphMap;
  desc: string;
}

interface RecentTicket {
  id: string;
  title: string;
  category: string;
  date: string;
  status: "published" | "draft";
}

/* ------------------------------------------------------------------ */
// Config
/* ------------------------------------------------------------------ */
const PLATFORM_FEE = 10000;
const CURRENCY = "MWK";

const CATEGORIES: CategoryMeta[] = [
  { key: "event", label: "Event", icon: "calendar", desc: "Concerts, sports, festivals" },
  { key: "bus", label: "Bus Route", icon: "truck", desc: "Intercity & shuttle services" },
  { key: "flight", label: "Flight", icon: "send", desc: "Domestic & international flights" },
  { key: "tourism", label: "Tourism", icon: "map", desc: "Tours, parks, attractions" },
];

/* ------------------------------------------------------------------ */
// Helpers
/* ------------------------------------------------------------------ */
function makeId() {
  return Math.random().toString(36).slice(2, 9);
}

function formatDateValue(value: Date) {
  return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}`;
}

/* ------------------------------------------------------------------ */
// Main Component
/* ------------------------------------------------------------------ */
export default function Create() {
  const { colors } = useLumTheme();
  const { user, businessProfile } = useAuth();
  const { width } = useWindowDimensions();
  const isDesktop = width >= 980;

  /* ---- Navigation state ---- */
  const [screen, setScreen] = useState<CreateScreen>("form");
  const [payMethod, setPayMethod] = useState<PaymentMethod>("tnm");
  const [paying, setPaying] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [recentTickets, setRecentTickets] = useState<RecentTicket[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);

  useEffect(() => {
    if (!showHistory || !businessProfile?.id) return;
    const loadHistory = async () => {
      setHistoryLoading(true);
      setHistoryError(null);
      try {
        const events = await getCreatedEvents(businessProfile.id);
        setRecentTickets(events.map((event: CreatedEvent) => ({
          id: String(event.id),
          title: event.title,
          category: event.category ? event.category[0].toUpperCase() + event.category.slice(1) : "Ticket",
          date: (event.startsAt || event.date || "").slice(0, 10),
          status: event.status === "draft" ? "draft" : "published",
        })));
      } catch (error: any) {
        setHistoryError(error?.message || "Could not load ticket history.");
      } finally {
        setHistoryLoading(false);
      }
    };
    loadHistory();
  }, [showHistory, businessProfile?.id]);

  /* ---- Category ---- */
  const [activeIndex, setActiveIndex] = useState(0);
  const category = CATEGORIES[activeIndex].key;
  const isBus = category === "bus";
  const isFlight = category === "flight";
  const isEvent = category === "event";
  const isTourism = category === "tourism";
  const showRoute = isBus || isFlight;

  /* ---- Form state ---- */
  const [imageName, setImageName] = useState("");
  const [title, setTitle] = useState("");
  const [subtitle, setSubtitle] = useState("");
  const [organizer, setOrganizer] = useState("");
  const [date, setDate] = useState("");
  const [selectedDate, setSelectedDate] = useState<Date | null>(null);
  const [time, setTime] = useState("");
  const [selectedTime, setSelectedTime] = useState<Date | null>(null);
  const [location, setLocation] = useState("");
  const [route, setRoute] = useState<RouteForm>({
    from: "",
    to: "",
    duration: "",
    stops: "",
  });
  const [description, setDescription] = useState("");
  const [tagInput, setTagInput] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [tiers, setTiers] = useState<TierForm[]>([
    { id: makeId(), name: "", price: "", currency: "MWK", perks: "", remaining: "" },
  ]);
  const [maxPerUser, setMaxPerUser] = useState("5");

  /* ---- Draft auto-save and paid-fee reuse ---- */
  const draftKey =
    businessProfile?.id != null
      ? eventDraftKey(businessProfile.id, "create-ticket")
      : user?.id != null
        ? eventDraftKey(user.id, "create-ticket")
        : "";
  const pendingKey = businessProfile?.id != null ? pendingPublishKey(businessProfile.id, "create-ticket") : "";
  const [draftReady, setDraftReady] = useState(false);
  const [draftNote, setDraftNote] = useState("");
  const draftHydrated = useRef(false);
  const completed = useRef(false);

  const formSnapshot = useMemo<CreateFormDraft>(
    () => ({
      activeIndex,
      imageName,
      title,
      subtitle,
      organizer,
      date,
      selectedDate: selectedDate ? selectedDate.toISOString() : null,
      time,
      selectedTime: selectedTime ? selectedTime.toISOString() : null,
      location,
      route,
      description,
      tags,
      tiers,
      maxPerUser,
      payMethod,
    }),
    [
      activeIndex,
      imageName,
      title,
      subtitle,
      organizer,
      date,
      selectedDate,
      time,
      selectedTime,
      location,
      route,
      description,
      tags,
      tiers,
      maxPerUser,
      payMethod,
    ],
  );

  useEffect(() => {
    let cancelled = false;
    draftHydrated.current = false;
    setDraftReady(false);
    if (!draftKey) return;
    loadLocalEventDraft<CreateFormDraft>(draftKey)
      .then((draft) => {
        if (cancelled || !draft?.data) return;
        const saved = draft.data;
        setActiveIndex(
          Number.isInteger(saved.activeIndex)
            ? Math.max(0, Math.min(CATEGORIES.length - 1, saved.activeIndex))
            : 0,
        );
        setImageName(String(saved.imageName ?? ""));
        setTitle(String(saved.title ?? ""));
        setSubtitle(String(saved.subtitle ?? ""));
        setOrganizer(String(saved.organizer ?? ""));
        setDate(String(saved.date ?? ""));
        const savedDate = saved.selectedDate ? new Date(saved.selectedDate) : null;
        setSelectedDate(savedDate && !Number.isNaN(savedDate.getTime()) ? savedDate : null);
        setTime(String(saved.time ?? ""));
        const savedTime = saved.selectedTime ? new Date(saved.selectedTime) : null;
        setSelectedTime(savedTime && !Number.isNaN(savedTime.getTime()) ? savedTime : null);
        setLocation(String(saved.location ?? ""));
        setRoute({
          from: String(saved.route?.from ?? ""),
          to: String(saved.route?.to ?? ""),
          duration: String(saved.route?.duration ?? ""),
          stops: String(saved.route?.stops ?? ""),
        });
        setDescription(String(saved.description ?? ""));
        setTags(Array.isArray(saved.tags) ? saved.tags.map((tag) => String(tag)) : []);
        setTiers(
          Array.isArray(saved.tiers) && saved.tiers.length
            ? saved.tiers.map((tier) => ({
                id: String(tier.id || makeId()),
                name: String(tier.name ?? ""),
                price: String(tier.price ?? ""),
                currency: String(tier.currency || "MWK"),
                perks: String(tier.perks ?? ""),
                remaining: String(tier.remaining ?? ""),
              }))
            : [{ id: makeId(), name: "", price: "", currency: "MWK", perks: "", remaining: "" }],
        );
        setMaxPerUser(String(saved.maxPerUser || "5"));
        setPayMethod(saved.payMethod === "airtel" || saved.payMethod === "card" ? saved.payMethod : "tnm");
        setDraftNote("Unfinished draft restored from this device.");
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

  useEffect(() => {
    if (!draftKey || !draftReady || !draftHydrated.current || completed.current) return;
    let active = true;
    const snapshot = formSnapshot;
    const hasContent = Boolean(
      snapshot.activeIndex !== 0 ||
        snapshot.imageName.trim() ||
        snapshot.title.trim() ||
        snapshot.subtitle.trim() ||
        snapshot.organizer.trim() ||
        snapshot.date.trim() ||
        snapshot.time.trim() ||
        snapshot.location.trim() ||
        snapshot.route.from.trim() ||
        snapshot.route.to.trim() ||
        snapshot.route.duration.trim() ||
        snapshot.route.stops.trim() ||
        snapshot.description.trim() ||
        snapshot.tags.length ||
        snapshot.maxPerUser.trim() !== "5" ||
        snapshot.payMethod !== "tnm" ||
        snapshot.tiers.some(
          (tier) => tier.name.trim() || tier.price.trim() || tier.perks.trim() || tier.remaining.trim(),
        ),
    );
    const write = async (showNote: boolean) => {
      try {
        if (hasContent) {
          await saveLocalEventDraft(draftKey, snapshot);
          if (showNote && active && !completed.current) {
            setDraftNote("Draft auto-saved on this device.");
          }
        } else {
          await clearLocalEventDraft(draftKey);
          if (showNote && active) setDraftNote("");
        }
      } catch {
        // Storage can be unavailable; the form still works.
      }
    };
    const timer = setTimeout(() => void write(true), 800);
    return () => {
      active = false;
      clearTimeout(timer);
      if (!completed.current) void write(false);
    };
  }, [draftKey, draftReady, formSnapshot]);

  /* ---------------------------------------------------------------- */
  // Dynamic labels
  /* ---------------------------------------------------------------- */
  const labels = {
    title: isBus ? "Route Name" : isFlight ? "Flight Title" : isTourism ? "Tour Name" : "Event Name",
    subtitle: isBus ? "Route Summary" : isFlight ? "Flight Summary" : "Short Tagline",
    organizer: isBus ? "Bus Company" : isFlight ? "Airline" : isTourism ? "Tour Operator" : "Host / Organizer",
    location: isBus ? "Departure Terminal" : isFlight ? "Departure Airport" : isTourism ? "Meeting Point" : "Venue",
    date: isBus || isFlight || isTourism ? "Travel Date" : "Event Date",
    time: isBus || isFlight ? "Departure Time" : "Start Time",
    routeFrom: isFlight ? "Origin Airport" : "From (City)",
    routeTo: isFlight ? "Destination Airport" : "To (City)",
    routeDuration: isBus ? "Journey Duration" : "Flight Duration",
    routeStops: isBus ? "Stop-overs (comma separated)" : "Layovers (optional)",
    description: isBus ? "Route Description" : isFlight ? "Flight Details" : isTourism ? "Tour Details" : "Event Description",
    tierName: isBus || isFlight ? "Seat / Cabin Class" : "Ticket Type",
    tierRemaining: isBus || isFlight ? "Available Seats" : "Available Slots",
  };

  const placeholders = {
    title: isBus ? "e.g. Captain Bus Express" : isFlight ? "e.g. Malawi Airlines - LLW to JNB" : isTourism ? "e.g. Mount Mulanje Trek" : "e.g. Lilongwe Food Fest",
    subtitle: isBus ? "Blantyre to Songwe Border, one comfortable journey" : isFlight ? "Non-stop flight, daily connections" : "A short hook that appears under the title",
    organizer: isBus ? "Captain Tours" : isFlight ? "Malawi Airlines" : isTourism ? "Mulanje Mountain Guides" : "Saba's Kitchen",
    location: isBus ? "Blantyre Bus Terminal" : isFlight ? "Kamuzu International Airport (LLW)" : isTourism ? "Likhubula Forest Lodge, Mulanje" : "Portuguese Club, Lilongwe",
    routeFrom: isFlight ? "Lilongwe (LLW)" : "Blantyre",
    routeTo: isFlight ? "Johannesburg (JNB)" : "Songwe Border",
    routeDuration: isBus ? "12h 00m" : "2h 15m",
    routeStops: isBus ? "Lilongwe, Mzuzu, Karonga" : "",
    description: isBus
      ? "Describe the bus amenities, schedule, and what passengers can expect..."
      : isFlight
      ? "Describe baggage allowance, meals, and connection info..."
      : isTourism
      ? "Describe the itinerary, difficulty, and what's included..."
      : "Describe the lineup, activities, and what attendees can expect...",
  };

  /* ---------------------------------------------------------------- */
  // Handlers
  /* ---------------------------------------------------------------- */
  const addTier = () =>
    setTiers((prev) => [
      ...prev,
      { id: makeId(), name: "", price: "", currency: "MWK", perks: "", remaining: "" },
    ]);

  const removeTier = (id: string) => {
    if (tiers.length > 1) setTiers((prev) => prev.filter((t) => t.id !== id));
  };

  const updateTier = (id: string, key: keyof TierForm, value: string) =>
    setTiers((prev) => prev.map((t) => (t.id === id ? { ...t, [key]: value } : t)));

  const addTag = () => {
    const raw = tagInput.trim();
    if (!raw) return;
    const parts = raw.split(",").map((s) => s.trim()).filter(Boolean);
    const next = [...tags];
    parts.forEach((p) => {
      if (!next.includes(p)) next.push(p);
    });
    setTags(next);
    setTagInput("");
  };

  const removeTag = (tag: string) => setTags((prev) => prev.filter((t) => t !== tag));

  const buildPayload = () => ({
    id: `${category}-${Date.now()}`,
    title,
    subtitle,
    category,
    image: imageName || undefined,
    organizer,
    date: selectedDate ? `${formatDateValue(selectedDate)}T00:00:00.000Z` : new Date().toISOString(),
    time,
    location,
    route: showRoute
      ? {
          from: route.from,
          to: route.to,
          duration: route.duration,
          stops: route.stops
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
        }
      : undefined,
    tiers: tiers.map((t) => ({
      id: t.id,
      name: t.name,
      price: parseInt(t.price, 10) || 0,
      currency: t.currency || "MWK",
      perks: t.perks
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
      remaining: parseInt(t.remaining, 10) || 0,
    })),
    description,
    tags,
    maxPerUser: parseInt(maxPerUser, 10) || 5,
  });

  const handleGoToPayment = async () => {
    if (!user) {
      Alert.alert("Authentication required", "Please log in before creating a ticket.");
      return;
    }
    if (!title.trim() || !organizer.trim() || !location.trim() || !selectedDate || !selectedTime) {
      Alert.alert("Missing details", "Add the title, organizer, date, time, and location before continuing.");
      return;
    }
    if (tiers.some((tier) => !tier.name.trim() || Number(tier.price) <= 0 || Number(tier.remaining) <= 0)) {
      Alert.alert("Invalid ticket types", "Each ticket type needs a name, price, and available capacity.");
      return;
    }

    // If the fee was already paid and publishing failed, retry with that payment.
    if (pendingKey && businessProfile?.id != null) {
      const pending = await loadPendingPublishPayment(pendingKey).catch(() => null);
      if (pending?.paymentId != null) {
        try {
          const token = await getToken();
          if (!token) throw new Error("Please log in again before publishing.");
          const record = await getPayment(token, businessProfile.id, pending.paymentId);
          if (record?.status === "succeeded") {
            await handlePay(String(pending.paymentId));
            return;
          }
          await clearPendingPublishPayment(pendingKey);
        } catch (err) {
          if (err instanceof ApiError && err.status === 404) {
            await clearPendingPublishPayment(pendingKey).catch(() => undefined);
          } else {
            Alert.alert(
              "Payment check failed",
              err instanceof Error ? err.message : "Could not check your earlier publishing payment. Try again.",
            );
            return;
          }
        }
      }
    }
    setScreen("checkout");
  };

  const handlePay = async (existingPaymentId?: string) => {
    if (!businessProfile?.id) {
      Alert.alert("Business profile required", "A business profile is needed by the publishing API, but you can continue through the payment step.");
      return;
    }
    setPaying(true);
    let paidFeeId = "";
    try {
      const token = await getToken();
      if (!token) throw new Error("Please log in again before publishing.");

      const apiUrl = (process.env.EXPO_PUBLIC_API_URL || "http://localhost:3000").replace(/\/$/, "");
      const headers = {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      };
      const payload = buildPayload();

      let paymentId = existingPaymentId;
      if (!paymentId) {
        const paymentResponse = await fetch(`${apiUrl}/api/payments/simulate`, {
          method: "POST",
          headers,
          body: JSON.stringify({
            businessProfileId: Number(businessProfile.id),
            amount: PLATFORM_FEE,
            currency: CURRENCY,
            method: payMethod,
          }),
        });
        if (!paymentResponse.ok) {
          const error = await paymentResponse.json().catch(() => ({}));
          throw new Error(error.error || "Payment simulation failed.");
        }
        const payment = await paymentResponse.json();
        paymentId = String(payment.id);
      }
      paidFeeId = String(paymentId);
      if (pendingKey) await savePendingPublishPayment(pendingKey, paidFeeId);
      const eventResponse = await fetch(`${apiUrl}/api/events`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          title: payload.title,
          subtitle: payload.subtitle,
          category: payload.category,
          organizer: payload.organizer,
          description: payload.description,
          location: payload.location,
          startsAt: payload.date,
          maxPerUser: payload.maxPerUser,
          tags: payload.tags,
          route: payload.route,
          businessProfileId: Number(businessProfile.id),
          paymentId: Number(paymentId),
          tickets: payload.tiers.map((tier) => ({
            name: tier.name,
            price: Number(tier.price),
            currency: tier.currency || CURRENCY,
            perks: tier.perks,
            capacity: Number(tier.remaining),
          })),
        }),
      });
      if (eventResponse.status !== 201) {
        const error = await eventResponse.json().catch(() => ({}));
        throw new Error(error.error || "Event creation failed.");
      }

      if (pendingKey) await clearPendingPublishPayment(pendingKey);
      completed.current = true;
      if (draftKey) await clearLocalEventDraft(draftKey);
      setDraftNote("");
      setScreen("success");
    } catch (error: any) {
      const message = error?.message || "Could not publish this ticket.";
      Alert.alert(
        "Publish failed",
        paidFeeId
          ? `${message} Your publishing fee is saved. Tap Continue to Payment again to retry without paying again.`
          : message,
      );
    } finally {
      setPaying(false);
    }
  };

  const resetForm = () => {
    setTitle("");
    setSubtitle("");
    setOrganizer("");
    setDate("");
    setSelectedDate(null);
    setTime("");
    setSelectedTime(null);
    setLocation("");
    setRoute({ from: "", to: "", duration: "", stops: "" });
    setDescription("");
    setTags([]);
    setTagInput("");
    setTiers([{ id: makeId(), name: "", price: "", currency: "MWK", perks: "", remaining: "" }]);
    setMaxPerUser("5");
    setImageName("");
    setPayMethod("tnm");
    setShowHistory(false);
    completed.current = false;
    if (draftKey) void clearLocalEventDraft(draftKey);
    if (pendingKey) void clearPendingPublishPayment(pendingKey);
    setDraftNote("");
    setScreen("form");
  };

  const inputBase = {
    color: colors.ink,
    backgroundColor: colors.surface,
    borderColor: colors.border,
    fontFamily: fontFamilies.body,
  };

  /* ---------------------------------------------------------------- */
  // RENDER: HISTORY
  /* ---------------------------------------------------------------- */
  if (showHistory) {
    return (
      <View style={[styles.wrap, { backgroundColor: colors.bg }]}>
        <View
          style={[
            styles.header,
            { backgroundColor: colors.bg, borderBottomColor: colors.border },
          ]}
        >
          <View style={{ width: 40 }} />
          <Text
            style={[
              styles.headerTitle,
              { color: colors.ink, fontFamily: fontFamilies.display },
            ]}
          >
            Recent Tickets
          </Text>
          <Pressable onPress={() => setShowHistory(false)} style={styles.backBtn}>
            <Feather name="x" size={22} color={colors.ink} />
          </Pressable>
        </View>

        <ScrollView
          contentContainerStyle={{
            paddingHorizontal: isDesktop ? spacing(8) : spacing(4),
            paddingTop: spacing(4),
            paddingBottom: isDesktop ? spacing(12) : spacing(24),
          }}
        >
          {historyLoading && (
            <Text style={[styles.historyMeta, { color: colors.inkMuted, fontFamily: fontFamilies.body }]}>Loading your tickets...</Text>
          )}
          {historyError && (
            <Text style={[styles.historyMeta, { color: colors.inkMuted, fontFamily: fontFamilies.body }]}>{historyError}</Text>
          )}
          {!historyLoading && !historyError && recentTickets.length === 0 && (
            <Text style={[styles.historyMeta, { color: colors.inkMuted, fontFamily: fontFamilies.body }]}>You have not created any tickets yet.</Text>
          )}
          {recentTickets.map((ticket, i) => (
            <View
              key={ticket.id}
              style={[
                styles.historyCard,
                {
                  backgroundColor: colors.surface,
                  borderBottomColor: colors.border,
                },
                i < recentTickets.length - 1 && { borderBottomWidth: 1 },
              ]}
            >
              <View
                style={[
                  styles.historyIconWrap,
                  { backgroundColor: colors.bgAlt },
                ]}
              >
                <Feather
                  name={ticket.category === "Event" ? "calendar" : ticket.category === "Bus Route" ? "truck" : "map"}
                  size={20}
                  color={colors.ink}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text
                  style={[
                    styles.historyTitle,
                    { color: colors.ink, fontFamily: fontFamilies.bodySemi },
                  ]}
                >
                  {ticket.title}
                </Text>
                <Text
                  style={[
                    styles.historyMeta,
                    { color: colors.inkMuted, fontFamily: fontFamilies.body },
                  ]}
                >
                  {ticket.category} · {ticket.date}
                </Text>
              </View>
              <View
                style={[
                  styles.historyBadge,
                  {
                    backgroundColor:
                      ticket.status === "published"
                        ? "rgba(5, 150, 105, 0.12)"
                        : "rgba(217, 119, 6, 0.12)",
                  },
                ]}
              >
                <Text
                  style={[
                    styles.historyBadgeText,
                    {
                      color:
                        ticket.status === "published"
                          ? "#059669"
                          : "#D97706",
                      fontFamily: fontFamilies.bodySemi,
                    },
                  ]}
                >
                  {ticket.status}
                </Text>
              </View>
            </View>
          ))}
        </ScrollView>
      </View>
    );
  }

  /* ---------------------------------------------------------------- */
  // RENDER: CHECKOUT
  /* ---------------------------------------------------------------- */
  if (screen === "checkout") {
    if (!businessProfile?.id) {
      return (
        <View style={[styles.wrap, { backgroundColor: colors.bg, justifyContent: "center", alignItems: "center", padding: spacing(5) }]}>
          <Feather name="briefcase" size={42} color={colors.gold} />
          <Text style={[styles.successTitle, { color: colors.ink, fontFamily: fontFamilies.display }]}>Business profile required</Text>
          <Text style={[styles.successSub, { color: colors.inkMuted, fontFamily: fontFamilies.body }]}>Add a business profile before paying the publishing fee.</Text>
          <Pressable onPress={() => setScreen("form")} style={[styles.publishBtn, { backgroundColor: colors.gold, marginTop: spacing(5) }]}>
            <Text style={[styles.publishText, { color: colors.black, fontFamily: fontFamilies.bodySemi }]}>Back to ticket</Text>
          </Pressable>
        </View>
      );
    }

    const paymentPayload: PurchasePayload = {
      ticketId: `${category}-${Date.now()}`,
      tierId: "publishing-fee",
      quantity: 1,
      mode: "instant",
      totalPrice: PLATFORM_FEE,
      currency: CURRENCY,
      ticketTitle: `Publish ${CATEGORIES[activeIndex].label}`,
      tierName: "Ticket creation fee",
    };

    return (
      <PaymentPage
        payload={paymentPayload}
        creationFee={{ businessProfileId: Number(businessProfile.id) }}
        onClose={() => setScreen("form")}
        onComplete={async (result) => {
          if (!result.success) return;
          try {
            await handlePay(result.reference);
          } catch (error: any) {
            Alert.alert("Ticket creation failed", error?.message || "Could not create this ticket.");
          }
        }}
      />
    );
  }

  if (false) {
    return (
      <View style={[styles.wrap, { backgroundColor: colors.bg }]}>
        <View
          style={[
            styles.header,
            { backgroundColor: colors.bg, borderBottomColor: colors.border },
          ]}
        >
          <Pressable onPress={() => setScreen("form")} style={styles.backBtn}>
            <Feather name="arrow-left" size={24} color={colors.ink} />
          </Pressable>
          <Text
            style={[
              styles.headerTitle,
              { color: colors.ink, fontFamily: fontFamilies.display },
            ]}
          >
            Checkout
          </Text>
          <View style={{ width: 40 }} />
        </View>

        <ScrollView
          contentContainerStyle={{
            paddingHorizontal: isDesktop ? spacing(8) : spacing(4),
            paddingTop: spacing(6),
            paddingBottom: isDesktop ? spacing(12) : spacing(24),
          }}
        >
          {/* Fee Card */}
          <View
            style={[
              styles.feeCard,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <Text
              style={[
                styles.feeLabel,
                { color: colors.inkMuted, fontFamily: fontFamilies.body },
              ]}
            >
              Platform Publishing Fee
            </Text>
            <Text
              style={[
                styles.feeAmount,
                { color: colors.gold, fontFamily: fontFamilies.display },
              ]}
            >
              {CURRENCY} {PLATFORM_FEE.toLocaleString()}
            </Text>
            <Text
              style={[
                styles.feeHint,
                { color: colors.inkMuted, fontFamily: fontFamilies.body },
              ]}
            >
              One-time fee to publish this {CATEGORIES[activeIndex].label.toLowerCase()}.
            </Text>
          </View>

          {/* Payment Methods */}
          <Text
            style={[
              styles.sectionLabel,
              { color: colors.ink, fontFamily: fontFamilies.bodySemi, marginTop: spacing(5) },
            ]}
          >
            Pay With
          </Text>

          <View style={{ gap: spacing(3) }}>
            {/* TNM Mpamba */}
            <Pressable
              onPress={() => setPayMethod("tnm")}
              style={[
                styles.payRow,
                {
                  backgroundColor: payMethod === "tnm" ? colors.gold + "15" : colors.surface,
                  borderColor: payMethod === "tnm" ? colors.gold : colors.border,
                },
              ]}
            >
              <Image
                source={require("@/assets/images/tnm_mpamba.jpg")}
                style={styles.payIcon}
                resizeMode="contain"
              />
              <View style={{ flex: 1 }}>
                <Text
                  style={[
                    styles.payTitle,
                    { color: colors.ink, fontFamily: fontFamilies.bodySemi },
                  ]}
                >
                  TNM Mpamba
                </Text>
                <Text
                  style={[
                    styles.paySub,
                    { color: colors.inkMuted, fontFamily: fontFamilies.body },
                  ]}
                >
                  Pay with mobile money
                </Text>
              </View>
              <View
                style={[
                  styles.radio,
                  {
                    borderColor: payMethod === "tnm" ? colors.gold : colors.border,
                    backgroundColor: payMethod === "tnm" ? colors.gold : "transparent",
                  },
                ]}
              >
                {payMethod === "tnm" && (
                  <Feather name="check" size={14} color={colors.black} />
                )}
              </View>
            </Pressable>

            {/* Airtel Money */}
            <Pressable
              onPress={() => setPayMethod("airtel")}
              style={[
                styles.payRow,
                {
                  backgroundColor: payMethod === "airtel" ? colors.gold + "15" : colors.surface,
                  borderColor: payMethod === "airtel" ? colors.gold : colors.border,
                },
              ]}
            >
              <Image
                source={require("@/assets/images/airtel-money.png")}
                style={styles.payIcon}
                resizeMode="contain"
              />
              <View style={{ flex: 1 }}>
                <Text
                  style={[
                    styles.payTitle,
                    { color: colors.ink, fontFamily: fontFamilies.bodySemi },
                  ]}
                >
                  Airtel Money
                </Text>
                <Text
                  style={[
                    styles.paySub,
                    { color: colors.inkMuted, fontFamily: fontFamilies.body },
                  ]}
                >
                  Pay with mobile money
                </Text>
              </View>
              <View
                style={[
                  styles.radio,
                  {
                    borderColor: payMethod === "airtel" ? colors.gold : colors.border,
                    backgroundColor: payMethod === "airtel" ? colors.gold : "transparent",
                  },
                ]}
              >
                {payMethod === "airtel" && (
                  <Feather name="check" size={14} color={colors.black} />
                )}
              </View>
            </Pressable>

            {/* Card */}
            <Pressable
              onPress={() => setPayMethod("card")}
              style={[
                styles.payRow,
                {
                  backgroundColor: payMethod === "card" ? colors.gold + "15" : colors.surface,
                  borderColor: payMethod === "card" ? colors.gold : colors.border,
                },
              ]}
            >
              <View
                style={[
                  styles.payIconFallback,
                  { backgroundColor: colors.bgAlt },
                ]}
              >
                <Feather name="credit-card" size={22} color={colors.ink} />
              </View>
              <View style={{ flex: 1 }}>
                <Text
                  style={[
                    styles.payTitle,
                    { color: colors.ink, fontFamily: fontFamilies.bodySemi },
                  ]}
                >
                  Credit / Debit Card
                </Text>
                <Text
                  style={[
                    styles.paySub,
                    { color: colors.inkMuted, fontFamily: fontFamilies.body },
                  ]}
                >
                  Visa, Mastercard, etc.
                </Text>
              </View>
              <View
                style={[
                  styles.radio,
                  {
                    borderColor: payMethod === "card" ? colors.gold : colors.border,
                    backgroundColor: payMethod === "card" ? colors.gold : "transparent",
                  },
                ]}
              >
                {payMethod === "card" && (
                  <Feather name="check" size={14} color={colors.black} />
                )}
              </View>
            </Pressable>
          </View>

          {/* Pay Button */}
          <Pressable
            onPress={() => void handlePay()}
            disabled={paying}
            style={[
              styles.payBtn,
              { backgroundColor: colors.gold, opacity: paying ? 0.7 : 1 },
            ]}
          >
            {paying ? (
              <ActivityIndicator color={colors.black} />
            ) : (
              <Text
                style={[
                  styles.payBtnText,
                  { color: colors.black, fontFamily: fontFamilies.bodySemi },
                ]}
              >
                Pay {CURRENCY} {PLATFORM_FEE.toLocaleString()}
              </Text>
            )}
          </Pressable>
        </ScrollView>
      </View>
    );
  }

  /* ---------------------------------------------------------------- */
  // RENDER: SUCCESS
  /* ---------------------------------------------------------------- */
  if (screen === "success") {
    return (
      <View
        style={[
          styles.wrap,
          { backgroundColor: colors.bg, justifyContent: "center", alignItems: "center" },
        ]}
      >
        <View
          style={[
            styles.successCircle,
            { backgroundColor: colors.gold + "20" },
          ]}
        >
          <Feather name="check" size={48} color={colors.gold} />
        </View>
        <Text
          style={[
            styles.successTitle,
            { color: colors.ink, fontFamily: fontFamilies.display },
          ]}
        >
          Payment Successful
        </Text>
        <Text
          style={[
            styles.successSub,
            { color: colors.inkMuted, fontFamily: fontFamilies.body },
          ]}
        >
          Your {CATEGORIES[activeIndex].label.toLowerCase()} has been published.
        </Text>
        <Pressable
          onPress={resetForm}
          style={[styles.publishBtn, { backgroundColor: colors.gold, marginTop: spacing(6) }]}
        >
          <Text
            style={[
              styles.publishText,
              { color: colors.white, fontFamily: fontFamilies.bodySemi },
            ]}
          >
            Create Another
          </Text>
        </Pressable>
      </View>
    );
  }

  /* ---------------------------------------------------------------- */
  // RENDER: FORM (default)
  /* ---------------------------------------------------------------- */
  return (
    <View style={[styles.wrap, { backgroundColor: colors.bg }]}>
      {/* Header */}
      <View
        style={[
          styles.header,
          { backgroundColor: colors.bg, borderBottomColor: colors.border },
        ]}
      >
        <View style={{ width: 40 }} />
        <Text
          style={[
            styles.headerTitle,
            { color: colors.ink, fontFamily: fontFamilies.display },
          ]}
        >
          Create {CATEGORIES[activeIndex].label}
        </Text>
        <Pressable
          onPress={() => setShowHistory(true)}
          style={styles.historyBtn}
          hitSlop={8}
        >
          <Feather name="clock" size={22} color={colors.ink} />
        </Pressable>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={{
          paddingHorizontal: isDesktop ? spacing(8) : spacing(3),
          paddingTop: spacing(4),
          paddingBottom: isDesktop ? spacing(12) : spacing(24),
        }}
        showsVerticalScrollIndicator={false}
      >
        {draftNote ? (
          <Text
            style={[
              styles.historyMeta,
              { color: colors.inkMuted, fontFamily: fontFamilies.body, marginBottom: spacing(3) },
            ]}
          >
            {draftNote}
          </Text>
        ) : null}

        {/* Category selector */}
        <Text
          style={[
            styles.sectionLabel,
            { color: colors.ink, fontFamily: fontFamilies.bodySemi },
          ]}
        >
          Select Category
        </Text>
        <View style={styles.typeGrid}>
          {CATEGORIES.map((cat, index) => {
            const active = index === activeIndex;
            return (
              <Pressable
                key={cat.key}
                onPress={() => setActiveIndex(index)}
                style={[
                  styles.typeCard,
                  {
                    backgroundColor: active ? colors.gold : colors.surface,
                    borderColor: active ? colors.gold : colors.border,
                  },
                ]}
              >
                <Feather
                  name={cat.icon}
                  size={22}
                  color={active ? colors.black : colors.ink}
                />
                <Text
                  style={[
                    styles.typeLabel,
                    {
                      color: active ? colors.black : colors.ink,
                      fontFamily: fontFamilies.bodySemi,
                    },
                  ]}
                >
                  {cat.label}
                </Text>
                <Text
                  style={[
                    styles.typeDesc,
                    {
                      color: active ? colors.black + "CC" : colors.inkMuted,
                      fontFamily: fontFamilies.body,
                    },
                  ]}
                >
                  {cat.desc}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {/* Upload */}
        <Text
          style={[
            styles.sectionLabel,
            { color: colors.ink, fontFamily: fontFamilies.bodySemi },
          ]}
        >
          Cover Image
        </Text>
        <Pressable
          style={[
            styles.uploadBox,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
          onPress={() => setImageName("uploaded_cover.jpg")}
        >
          <View style={[styles.uploadCircle, { backgroundColor: colors.bgAlt }]}>
            <Feather name="image" size={28} color={colors.inkMuted} />
          </View>
          <Text
            style={[
              styles.uploadText,
              { color: colors.inkMuted, fontFamily: fontFamilies.body },
            ]}
          >
            {imageName ? imageName : "Tap to upload cover image"}
          </Text>
          <Text
            style={[
              styles.uploadHint,
              { color: colors.inkMuted + "99", fontFamily: fontFamilies.body },
            ]}
          >
            Recommendation: high-quality .jpg under 20 MB
          </Text>
        </Pressable>

        {/* Basic Info */}
        <Text
          style={[
            styles.sectionLabel,
            { color: colors.ink, fontFamily: fontFamilies.bodySemi },
          ]}
        >
          Basic Information
        </Text>
        <View style={[styles.card, { backgroundColor: colors.surface }]}>
          <FormField label={labels.title} colors={colors}>
            <TextInput
              placeholder={placeholders.title}
              placeholderTextColor={colors.inkMuted}
              value={title}
              onChangeText={setTitle}
              style={[styles.input, inputBase]}
            />
          </FormField>

          <FormField label={labels.subtitle} colors={colors}>
            <TextInput
              placeholder={placeholders.subtitle}
              placeholderTextColor={colors.inkMuted}
              value={subtitle}
              onChangeText={setSubtitle}
              style={[styles.input, inputBase]}
            />
          </FormField>

          <FormField label={labels.organizer} colors={colors}>
            <TextInput
              placeholder={placeholders.organizer}
              placeholderTextColor={colors.inkMuted}
              value={organizer}
              onChangeText={setOrganizer}
              style={[styles.input, inputBase]}
            />
          </FormField>

          <View style={styles.row}>
            <FormField label={labels.date} colors={colors} style={{ flex: 1 }}>
              {Platform.OS === "web" ? (
                createElement("input", {
                  type: "date",
                  value: date,
                  min: formatDateValue(new Date()),
                  onChange: (event: any) => {
                    const value = event.currentTarget.value;
                    setDate(value);
                    setSelectedDate(value ? new Date(`${value}T00:00:00`) : null);
                  },
                  style: StyleSheet.flatten([styles.input, inputBase]),
                })
              ) : (
                <View style={[styles.datePicker, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                  <DateTimePicker
                    value={selectedDate || new Date()}
                    mode="date"
                    display="default"
                    minimumDate={new Date()}
                    onChange={(event: DateTimePickerEvent, value?: Date) => {
                      if (event.type === "set" && value) {
                        setSelectedDate(value);
                        setDate(formatDateValue(value));
                      }
                    }}
                    accentColor={colors.gold}
                  />
                  <Text style={[styles.dateValue, { color: selectedDate ? colors.ink : colors.inkMuted, fontFamily: fontFamilies.body }]}>
                    {selectedDate ? formatDateValue(selectedDate) : "Select a date"}
                  </Text>
                </View>
              )}
            </FormField>
            <View style={{ width: spacing(3) }} />
            <FormField label={labels.time} colors={colors} style={{ flex: 1 }}>
              {Platform.OS === "web" ? (
                createElement("input", {
                  type: "time",
                  value: time,
                  onChange: (event: any) => {
                    const value = event.currentTarget.value;
                    setTime(value);
                    setSelectedTime(value ? new Date(`1970-01-01T${value}`) : null);
                  },
                  style: StyleSheet.flatten([styles.input, inputBase]),
                })
              ) : (
                <View style={[styles.datePicker, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                  <DateTimePicker
                    value={selectedTime || new Date()}
                    mode="time"
                    display="default"
                    onChange={(event: DateTimePickerEvent, value?: Date) => {
                      if (event.type === "set" && value) {
                        setSelectedTime(value);
                        setTime(value.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }));
                      }
                    }}
                    accentColor={colors.gold}
                  />
                  <Text style={[styles.dateValue, { color: selectedTime ? colors.ink : colors.inkMuted, fontFamily: fontFamilies.body }]}>
                    {selectedTime ? time : "Select a time"}
                  </Text>
                </View>
              )}
            </FormField>
          </View>

          <FormField label={labels.location} colors={colors}>
            <TextInput
              placeholder={placeholders.location}
              placeholderTextColor={colors.inkMuted}
              value={location}
              onChangeText={setLocation}
              style={[styles.input, inputBase]}
            />
          </FormField>
        </View>

        {/* Route */}
        {showRoute && (
          <>
            <Text
              style={[
                styles.sectionLabel,
                {
                  color: colors.ink,
                  fontFamily: fontFamilies.bodySemi,
                  marginTop: spacing(5),
                },
              ]}
            >
              {isBus ? "Route Details" : "Flight Details"}
            </Text>
            <View style={[styles.card, { backgroundColor: colors.surface }]}>
              <View style={styles.row}>
                <FormField label={labels.routeFrom} colors={colors} style={{ flex: 1 }}>
                  <TextInput
                    placeholder={placeholders.routeFrom}
                    placeholderTextColor={colors.inkMuted}
                    value={route.from}
                    onChangeText={(v) => setRoute((r) => ({ ...r, from: v }))}
                    style={[styles.input, inputBase]}
                  />
                </FormField>
                <View style={{ width: spacing(3) }} />
                <FormField label={labels.routeTo} colors={colors} style={{ flex: 1 }}>
                  <TextInput
                    placeholder={placeholders.routeTo}
                    placeholderTextColor={colors.inkMuted}
                    value={route.to}
                    onChangeText={(v) => setRoute((r) => ({ ...r, to: v }))}
                    style={[styles.input, inputBase]}
                  />
                </FormField>
              </View>

              <View style={styles.row}>
                <FormField label={labels.routeDuration} colors={colors} style={{ flex: 1 }}>
                  <TextInput
                    placeholder={placeholders.routeDuration}
                    placeholderTextColor={colors.inkMuted}
                    value={route.duration}
                    onChangeText={(v) => setRoute((r) => ({ ...r, duration: v }))}
                    style={[styles.input, inputBase]}
                  />
                </FormField>
                <View style={{ width: spacing(3) }} />
                <FormField label={labels.routeStops} colors={colors} style={{ flex: 1 }}>
                  <TextInput
                    placeholder={placeholders.routeStops}
                    placeholderTextColor={colors.inkMuted}
                    value={route.stops}
                    onChangeText={(v) => setRoute((r) => ({ ...r, stops: v }))}
                    style={[styles.input, inputBase]}
                  />
                </FormField>
              </View>
            </View>
          </>
        )}

        {/* Description */}
        <Text
          style={[
            styles.sectionLabel,
            {
              color: colors.ink,
              fontFamily: fontFamilies.bodySemi,
              marginTop: spacing(5),
            },
          ]}
        >
          {labels.description}
        </Text>
        <View style={[styles.card, { backgroundColor: colors.surface }]}>
          <TextInput
            placeholder={placeholders.description}
            placeholderTextColor={colors.inkMuted}
            value={description}
            onChangeText={setDescription}
            multiline
            numberOfLines={5}
            style={[styles.textarea, inputBase]}
          />
        </View>

        {/* Tags */}
        <Text
          style={[
            styles.sectionLabel,
            {
              color: colors.ink,
              fontFamily: fontFamilies.bodySemi,
              marginTop: spacing(5),
            },
          ]}
        >
          Tags
        </Text>
        <View style={[styles.card, { backgroundColor: colors.surface }]}>
          <View style={styles.row}>
            <TextInput
              placeholder="Add tag and press return"
              placeholderTextColor={colors.inkMuted}
              value={tagInput}
              onChangeText={setTagInput}
              onSubmitEditing={addTag}
              blurOnSubmit={false}
              style={[styles.input, inputBase, { flex: 1 }]}
            />
            <Pressable
              onPress={addTag}
              style={[
                styles.addBtn,
                { backgroundColor: colors.gold, marginLeft: spacing(2) },
              ]}
            >
              <Feather name="plus" size={18} color={colors.black} />
            </Pressable>
          </View>
          {tags.length > 0 && (
            <View style={styles.tagRow}>
              {tags.map((tag) => (
                <View
                  key={tag}
                  style={[styles.tagChip, { backgroundColor: colors.bgAlt }]}
                >
                  <Text
                    style={[
                      styles.tagText,
                      { color: colors.ink, fontFamily: fontFamilies.bodySemi },
                    ]}
                  >
                    {tag}
                  </Text>
                  <Pressable onPress={() => removeTag(tag)} hitSlop={6}>
                    <Feather name="x" size={14} color={colors.inkMuted} />
                  </Pressable>
                </View>
              ))}
            </View>
          )}
        </View>

        {/* Tiers */}
        <Text
          style={[
            styles.sectionLabel,
            {
              color: colors.ink,
              fontFamily: fontFamilies.bodySemi,
              marginTop: spacing(5),
            },
          ]}
        >
          {isBus || isFlight ? "Seat / Cabin Tiers" : "Ticket Tiers"}
        </Text>
        {tiers.map((tier, idx) => (
          <View
            key={tier.id}
            style={[
              styles.card,
              { backgroundColor: colors.surface, marginBottom: spacing(3) },
            ]}
          >
            <View style={styles.tierHeader}>
              <Text
                style={[
                  styles.tierTitle,
                  { color: colors.ink, fontFamily: fontFamilies.bodySemi },
                ]}
              >
                Tier {idx + 1}
              </Text>
              {tiers.length > 1 && (
                <Pressable onPress={() => removeTier(tier.id)} hitSlop={8}>
                  <Feather name="trash-2" size={18} color={colors.inkMuted} />
                </Pressable>
              )}
            </View>

            <View style={styles.row}>
              <FormField label={labels.tierName} colors={colors} style={{ flex: 1 }}>
                <TextInput
                  placeholder={
                    isBus
                      ? "Economy, Business, Sleeper"
                      : isFlight
                      ? "Economy, Business"
                      : "Standard, VIP, Group"
                  }
                  placeholderTextColor={colors.inkMuted}
                  value={tier.name}
                  onChangeText={(v) => updateTier(tier.id, "name", v)}
                  style={[styles.input, inputBase]}
                />
              </FormField>
              <View style={{ width: spacing(3) }} />
              <FormField label="Price" colors={colors} style={{ flex: 1 }}>
                <TextInput
                  placeholder="0"
                  placeholderTextColor={colors.inkMuted}
                  value={tier.price}
                  onChangeText={(v) => updateTier(tier.id, "price", v.replace(/\D/g, ""))}
                  keyboardType={Platform.OS === "web" ? "default" : "numeric"}
                  style={[styles.input, inputBase]}
                />
              </FormField>
            </View>

            <View style={styles.row}>
              <FormField label="Currency" colors={colors} style={{ flex: 1 }}>
                <TextInput
                  placeholder="MWK"
                  placeholderTextColor={colors.inkMuted}
                  value={tier.currency}
                  onChangeText={(v) => updateTier(tier.id, "currency", v)}
                  style={[styles.input, inputBase]}
                />
              </FormField>
              <View style={{ width: spacing(3) }} />
              <FormField label={labels.tierRemaining} colors={colors} style={{ flex: 1 }}>
                <TextInput
                  placeholder="0"
                  placeholderTextColor={colors.inkMuted}
                  value={tier.remaining}
                  onChangeText={(v) => updateTier(tier.id, "remaining", v.replace(/\D/g, ""))}
                  keyboardType={Platform.OS === "web" ? "default" : "numeric"}
                  style={[styles.input, inputBase]}
                />
              </FormField>
            </View>

            <FormField label="Perks (comma separated)" colors={colors}>
              <TextInput
                placeholder={
                  isBus
                    ? "Wi-Fi, Charging Ports, Meals"
                    : isFlight
                    ? "23kg Baggage, Meals, Lounge Access"
                    : "Guided Tour, Equipment, Meals"
                }
                placeholderTextColor={colors.inkMuted}
                value={tier.perks}
                onChangeText={(v) => updateTier(tier.id, "perks", v)}
                style={[styles.input, inputBase]}
              />
            </FormField>
          </View>
        ))}

        <Pressable
          onPress={addTier}
          style={[styles.addTierBtn, { borderColor: colors.gold }]}
        >
          <Feather name="plus" size={16} color={colors.gold} />
          <Text
            style={[
              styles.addTierText,
              { color: colors.gold, fontFamily: fontFamilies.bodySemi },
            ]}
          >
            Add another tier
          </Text>
        </Pressable>

        {/* Limits */}
        <Text
          style={[
            styles.sectionLabel,
            {
              color: colors.ink,
              fontFamily: fontFamilies.bodySemi,
              marginTop: spacing(5),
            },
          ]}
        >
          Purchase Limits
        </Text>
        <View style={[styles.card, { backgroundColor: colors.surface }]}>
          <FormField label="Max tickets per user" colors={colors}>
            <TextInput
              placeholder="5"
              placeholderTextColor={colors.inkMuted}
              value={maxPerUser}
              onChangeText={(v) => setMaxPerUser(v.replace(/\D/g, ""))}
              keyboardType={Platform.OS === "web" ? "default" : "numeric"}
              style={[styles.input, inputBase, { width: 120 }]}
            />
          </FormField>
        </View>

        {/* Publish */}
        <View style={styles.actions}>
          <Pressable
            onPress={() => void handleGoToPayment()}
            disabled={!draftReady}
            style={[styles.publishBtn, { backgroundColor: colors.gold, opacity: draftReady ? 1 : 0.6 }]}
          >
            <Text
              style={[
                styles.publishText,
                { color: colors.white, fontFamily: fontFamilies.bodySemi },
              ]}
            >
              Continue to Payment
            </Text>
          </Pressable>
        </View>
      </ScrollView>
    </View>
  );
}

/* ------------------------------------------------------------------ */
// Sub-components
/* ------------------------------------------------------------------ */
function FormField({
  label,
  colors,
  children,
  style,
}: {
  label: string;
  colors: any;
  children: React.ReactNode;
  style?: any;
}) {
  return (
    <View style={[{ gap: spacing(1) }, style]}>
      <Text
        style={[
          styles.label,
          { color: colors.ink, fontFamily: fontFamilies.bodySemi },
        ]}
      >
        {label}
      </Text>
      {children}
    </View>
  );
}

/* ------------------------------------------------------------------ */
// Styles
/* ------------------------------------------------------------------ */
const styles = StyleSheet.create({
  wrap: { width: "100%", flex: 1 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing(6),
    paddingVertical: spacing(3),
    borderBottomWidth: 1,
    marginTop: Platform.OS === "web" ? 0 : 30,
  },
  headerTitle: { fontSize: 20, fontWeight: "700", },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  historyBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  scroll: { flex: 1 },

  sectionLabel: {
    fontSize: 15,
    marginBottom: spacing(2),
    marginTop: spacing(2),
  },

  typeGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing(3),
    marginBottom: spacing(2),
  },
  typeCard: {
    flex: 1,
    minWidth: 140,
    borderWidth: 1,
    borderRadius: radii.xl,
    padding: spacing(4),
    gap: spacing(1.5),
    alignItems: "flex-start",
  },
  typeLabel: { fontSize: 15 },
  typeDesc: { fontSize: 13 },

  uploadBox: {
    borderWidth: 2,
    borderStyle: "dashed",
    borderRadius: radii.xl,
    paddingVertical: spacing(8),
    paddingHorizontal: spacing(6),
    alignItems: "center",
    gap: spacing(2),
    marginBottom: spacing(2),
  },
  uploadCircle: {
    width: 56,
    height: 56,
    borderRadius: radii.full,
    alignItems: "center",
    justifyContent: "center",
  },
  uploadText: { fontSize: 15 },
  uploadHint: { fontSize: 13 },

  card: {
    borderRadius: radii.xl,
    padding: spacing(4),
    gap: spacing(3),
  },

  row: { flexDirection: "row", alignItems: "flex-start" },

  label: { fontSize: 14 },

  input: {
    height: 48,
    borderWidth: 1,
    borderRadius: radii.lg,
    paddingHorizontal: spacing(4),
    fontSize: 15,
  },
  datePicker: {
    minHeight: 48,
    borderWidth: 1,
    borderRadius: radii.lg,
    paddingHorizontal: spacing(2),
    flexDirection: "row",
    alignItems: "center",
    gap: spacing(2),
  },
  dateValue: {
    flex: 1,
    fontSize: 14,
  },
  textarea: {
    borderWidth: 1,
    borderRadius: radii.lg,
    paddingHorizontal: spacing(4),
    paddingVertical: spacing(3),
    fontSize: 15,
    minHeight: 100,
    textAlignVertical: "top",
  },

  tagRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing(2),
    marginTop: spacing(2),
  },
  tagChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing(1),
    paddingHorizontal: spacing(3),
    paddingVertical: spacing(1.5),
    borderRadius: radii.full,
  },
  tagText: { fontSize: 13 },

  addBtn: {
    width: 48,
    height: 48,
    borderRadius: radii.lg,
    alignItems: "center",
    justifyContent: "center",
  },

  tierHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  tierTitle: { fontSize: 15 },

  addTierBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing(2),
    paddingVertical: spacing(3),
    borderWidth: 1.5,
    borderRadius: radii.lg,
    borderStyle: "dashed",
  },
  addTierText: { fontSize: 15 },

  actions: {
    flexDirection: "row",
    justifyContent: "flex-end",
    marginTop: spacing(6),
    marginBottom: spacing(4),
  },
  publishBtn: {
    paddingHorizontal: spacing(8),
    paddingVertical: spacing(4),
    borderRadius: radii.full,
  },
  publishText: { fontSize: 16 },

  /* ---- Checkout ---- */
  feeCard: {
    borderWidth: 1,
    borderRadius: radii.xl,
    padding: spacing(6),
    alignItems: "center",
    gap: spacing(2),
  },
  feeLabel: { fontSize: 15 },
  feeAmount: { fontSize: 32, fontWeight: "800" },
  feeHint: { fontSize: 14, textAlign: "center" },

  payRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing(3),
    padding: spacing(4),
    borderWidth: 1.5,
    borderRadius: radii.xl,
  },
  payIcon: { width: 44, height: 44 },
  payIconFallback: {
    width: 44,
    height: 44,
    borderRadius: radii.lg,
    alignItems: "center",
    justifyContent: "center",
  },
  payTitle: { fontSize: 15 },
  paySub: { fontSize: 13, marginTop: 2 },

  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },

  payBtn: {
    marginTop: spacing(6),
    paddingVertical: spacing(4),
    borderRadius: radii.full,
    alignItems: "center",
  },
  payBtnText: { fontSize: 16 },

  /* ---- Success ---- */
  successCircle: {
    width: 96,
    height: 96,
    borderRadius: 48,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: spacing(4),
  },
  successTitle: { fontSize: 24, marginBottom: spacing(2) },
  successSub: { fontSize: 15, textAlign: "center", paddingHorizontal: spacing(6) },

  /* ---- History ---- */
  historyCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing(3),
    paddingVertical: spacing(3.5),
    paddingHorizontal: spacing(2),
  },
  historyIconWrap: {
    width: 44,
    height: 44,
    borderRadius: radii.lg,
    alignItems: "center",
    justifyContent: "center",
  },
  historyTitle: { fontSize: 15 },
  historyMeta: { fontSize: 13, marginTop: 2 },
  historyBadge: {
    paddingHorizontal: spacing(2.5),
    paddingVertical: spacing(1.5),
    borderRadius: radii.full,
  },
  historyBadgeText: { fontSize: 12, textTransform: "capitalize" },
});