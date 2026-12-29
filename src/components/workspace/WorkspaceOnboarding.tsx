import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import type { WorkspaceSession } from "../../hooks/useWorkspaceSession";
import {
  listBusinessTypes,
  registerBusiness,
  type BusinessDocument,
  type BusinessType,
} from "../../lib/api";
import { BrandLockup } from "./BrandLockup";
import { BusinessDocuments } from "./BusinessDocuments";
import { Pill } from "./ui";
import { ws } from "./theme";

/**
 * Business onboarding, in the exact order of the Lumticket design:
 *   Services → Account → Business → Documents → Verification pending.
 * Steps follow BizSelect, BizAccount, BizProfile, BizDocs and BizPending.
 */

const STEPS = ["Services", "Account", "Business", "Documents"] as const;

interface ServiceCard {
  slug: string;
  title: string;
  description: string;
  icon: string;
}

const SERVICE_META: Record<string, Omit<ServiceCard, "slug">> = {
  "bus-operator": { title: "Bus tickets", description: "Routes, buses, seats", icon: "🚌" },
  "tour-operator": { title: "Tourism and activities", description: "Tours and experiences", icon: "🧭" },
  "event-organizer": { title: "Event tickets", description: "Concerts, sport, conferences", icon: "🎟️" },
  courier: { title: "Parcel services", description: "Collection and delivery", icon: "📦" },
  "flight-operator": { title: "Flight tickets", description: "Domestic and regional flights", icon: "✈️" },
};

const FALLBACK_TYPES: BusinessType[] = [
  { id: 1, name: "Event Organizer", slug: "event-organizer", description: "Concerts, festivals, sports, and other live events" },
  { id: 2, name: "Bus Operator", slug: "bus-operator", description: "Intercity and shuttle bus services" },
  { id: 3, name: "Airline / Flight Operator", slug: "flight-operator", description: "Domestic and international flight services" },
  { id: 4, name: "Tourism / Tour Operator", slug: "tour-operator", description: "Tours, parks, attractions, and travel experiences" },
  { id: 5, name: "Courier / Parcel Service", slug: "courier", description: "Parcel collection, delivery and tracking" },
];

const SERVICE_ORDER = ["bus-operator", "tour-operator", "event-organizer", "courier", "flight-operator"];

function toCards(types: BusinessType[]): ServiceCard[] {
  return [...types]
    .sort((a, b) => {
      const ai = SERVICE_ORDER.indexOf(a.slug);
      const bi = SERVICE_ORDER.indexOf(b.slug);
      return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi);
    })
    .map((type) => {
      const meta = SERVICE_META[type.slug];
      return {
        slug: type.slug,
        title: meta?.title ?? type.name,
        description: meta?.description ?? type.description ?? "",
        icon: meta?.icon ?? "📌",
      };
    });
}

export function WorkspaceOnboarding({ session }: { session: WorkspaceSession }) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const desktop = width >= 900;
  const cardWidth = desktop ? "23.4%" : width >= 560 ? "48.5%" : "100%";

  const [step, setStep] = useState(0);
  const [serviceCards, setServiceCards] = useState<ServiceCard[]>(() => toCards(FALLBACK_TYPES));
  const [selectedServices, setSelectedServices] = useState<string[]>([]);
  const [accountType, setAccountType] = useState<"company" | "individual" | "">("");

  const [businessName, setBusinessName] = useState("");
  const [tradingName, setTradingName] = useState("");
  const [country, setCountry] = useState("Malawi");
  const [city, setCity] = useState("");
  const [contactName, setContactName] = useState(session.user?.name ?? "");
  const [phone, setPhone] = useState(String(session.user?.phone ?? ""));
  const [email, setEmail] = useState(session.user?.email ?? "");

  const [profileId, setProfileId] = useState<number | string | null>(null);
  const [documents, setDocuments] = useState<BusinessDocument[]>([]);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    listBusinessTypes()
      .then((rows) => {
        if (cancelled || rows.length === 0) return;
        const merged = [...rows];
        for (const fallback of FALLBACK_TYPES) {
          if (!merged.some((row) => row.slug === fallback.slug)) merged.push(fallback);
        }
        setServiceCards(toCards(merged));
      })
      .catch(() => {
        // Keep the built-in service list when the API is unreachable.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  function toggleService(slug: string) {
    setSelectedServices((current) =>
      current.includes(slug) ? current.filter((item) => item !== slug) : [...current, slug],
    );
  }

  /** The first chosen service decides the workspace and business type. */
  const primaryService =
    serviceCards.find((card) => selectedServices.includes(card.slug))?.slug ?? "";

  function go(next: number) {
    setError("");
    setStep(next);
  }

  async function submitBusiness() {
    setError("");
    if (!businessName.trim() || !city.trim() || !phone.trim() || !email.trim()) {
      setError("Registered name, city, phone and email are required.");
      return;
    }
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) {
      setError("Enter a valid email address.");
      return;
    }
    if (!primaryService || !accountType) {
      setError("Choose a service and account type first.");
      return;
    }
    setBusy(true);
    try {
      const created = await registerBusiness({
        businessType: primaryService,
        businessName: businessName.trim(),
        tradingName: tradingName.trim() || undefined,
        type: accountType,
        contactName: contactName.trim() || undefined,
        country: country.trim() || undefined,
        city: city.trim(),
        phone: phone.trim(),
        email: email.trim(),
      });
      setProfileId(created.id);
      setStep(3);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save your business details.");
    } finally {
      setBusy(false);
    }
  }

  async function finishOnboarding() {
    setBusy(true);
    setError("");
    try {
      await session.reloadProfile();
    } finally {
      setBusy(false);
    }
  }

  function stepTile(index: number) {
    const done = step > index;
    const current = step === index;
    return (
      <View
        key={STEPS[index]}
        style={[
          styles.stepTile,
          { borderBottomColor: current ? ws.gold500 : done ? ws.navy950 : "#d5dbe6" },
        ]}
      >
        <Text
          style={[
            styles.stepText,
            current && { fontWeight: "600", color: ws.ink },
            done && { color: ws.ink },
          ]}
          numberOfLines={1}
        >
          {done ? "✓ " : ""}
          {STEPS[index]}
          {current ? " (now)" : ""}
        </Text>
      </View>
    );
  }

  return (
    <View style={[styles.page, { paddingTop: insets.top }]}>
      {/* Design header: brand, Business badge, actions */}
      <View style={[styles.header, !desktop && { paddingHorizontal: 16, paddingVertical: 10 }]}>
        <View style={styles.headerLeft}>
          <BrandLockup markSize={30} fontSize={24} />
          <View style={styles.businessBadge}>
            <Text style={styles.businessBadgeText}>Business</Text>
          </View>
        </View>
        <View style={styles.headerRight}>
          <Pressable onPress={() => router.push("/")} style={styles.outlineBtn}>
            <Text style={styles.outlineText}>Back to booking</Text>
          </Pressable>
          <Pressable onPress={() => void session.signOut()} style={styles.navyBtn}>
            <Text style={styles.navyText}>Sign out</Text>
          </Pressable>
        </View>
      </View>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView
          contentContainerStyle={[styles.main, !desktop && { paddingHorizontal: 16, paddingVertical: 16 }]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {step < 4 ? <View style={styles.stepper}>{STEPS.map((_, index) => stepTile(index))}</View> : null}

          {error ? <Text style={styles.error}>{error}</Text> : null}

          {/* 1. Services — BizSelect */}
          {step === 0 ? (
            <>
              <Text style={styles.heading}>What would you like to sell on Lumticket?</Text>
              <View style={styles.grid}>
                {serviceCards.map((card) => {
                  const active = selectedServices.includes(card.slug);
                  return (
                    <Pressable
                      key={card.slug}
                      onPress={() => toggleService(card.slug)}
                      style={[styles.serviceCard, { width: cardWidth }, active && styles.serviceCardActive]}
                    >
                      <View style={styles.iconBox}>
                        <Text style={styles.iconText}>{card.icon}</Text>
                      </View>
                      <Text style={styles.serviceTitle}>{card.title}</Text>
                      <Text style={styles.serviceDescription}>{card.description}</Text>
                      <View style={styles.selectRow}>
                        <View style={[styles.checkbox, active && styles.checkboxActive]}>
                          {active ? <Text style={styles.checkMark}>✓</Text> : null}
                        </View>
                        <Text style={styles.selectText}>Select</Text>
                      </View>
                    </Pressable>
                  );
                })}
              </View>
              <View style={styles.actionRow}>
                <Pressable
                  onPress={() => go(1)}
                  disabled={selectedServices.length === 0}
                  style={[styles.navyBtn, selectedServices.length === 0 && { opacity: 0.5 }]}
                >
                  <Text style={styles.navyText}>Continue</Text>
                </Pressable>
              </View>
            </>
          ) : null}

          {/* 2. Account — BizAccount */}
          {step === 1 ? (
            <>
              <View style={styles.grid}>
                <View style={[styles.accountCard, { width: desktop ? "49%" : "100%" }]}>
                  <Text style={styles.serviceTitle}>Company</Text>
                  <Text style={styles.serviceDescription}>Invite your team and set roles.</Text>
                  <Pressable
                    onPress={() => {
                      setAccountType("company");
                      go(2);
                    }}
                    style={styles.navyBtn}
                  >
                    <Text style={styles.navyText}>Register a company</Text>
                  </Pressable>
                </View>
                <View style={[styles.accountCard, { width: desktop ? "49%" : "100%" }]}>
                  <Text style={styles.serviceTitle}>Individual</Text>
                  <Text style={styles.serviceDescription}>You manage everything yourself. No team features.</Text>
                  <Pressable
                    onPress={() => {
                      setAccountType("individual");
                      go(2);
                    }}
                    style={styles.outlineBtn}
                  >
                    <Text style={styles.outlineText}>Register as individual</Text>
                  </Pressable>
                </View>
              </View>
              <View style={styles.actionRow}>
                <Pressable onPress={() => go(0)} style={styles.outlineBtn}>
                  <Text style={styles.outlineText}>Back</Text>
                </Pressable>
              </View>
            </>
          ) : null}

          {/* 3. Business — BizProfile */}
          {step === 2 ? (
            <>
              <View style={styles.card}>
                <Text style={styles.cardTitle}>Business details</Text>
                <View style={styles.fieldGrid}>
                  <Field
                    label="Registered name"
                    value={businessName}
                    onChangeText={setBusinessName}
                    placeholder="Company or business name"
                    width={desktop ? "48.8%" : "100%"}
                  />
                  <Field
                    label="Trading name"
                    value={tradingName}
                    onChangeText={setTradingName}
                    placeholder="Name customers see"
                    width={desktop ? "48.8%" : "100%"}
                  />
                  <Field
                    label="Country"
                    value={country}
                    onChangeText={setCountry}
                    placeholder="Malawi"
                    width={desktop ? "48.8%" : "100%"}
                  />
                  <Field
                    label="City"
                    value={city}
                    onChangeText={setCity}
                    placeholder="Lilongwe"
                    width={desktop ? "48.8%" : "100%"}
                  />
                  <Field
                    label="Contact person"
                    value={contactName}
                    onChangeText={setContactName}
                    placeholder="Full name"
                    width={desktop ? "48.8%" : "100%"}
                  />
                  <Field
                    label="Phone"
                    value={phone}
                    onChangeText={setPhone}
                    placeholder="+265…"
                    keyboardType="phone-pad"
                    width={desktop ? "48.8%" : "100%"}
                  />
                  <Field
                    label="Email"
                    value={email}
                    onChangeText={setEmail}
                    placeholder="business@example.com"
                    autoCapitalize="none"
                    keyboardType="email-address"
                    width={desktop ? "48.8%" : "100%"}
                  />
                  <View style={{ width: desktop ? "48.8%" : "100%" }}>
                    <Text style={styles.fieldLabel}>Account type</Text>
                    <View style={styles.typePill}>
                      <Text style={styles.typePillText}>
                        {accountType === "company" ? "Company" : "Individual"}
                      </Text>
                    </View>
                  </View>
                </View>
                <View style={styles.actionRow}>
                  <Pressable onPress={() => go(1)} style={styles.outlineBtn} disabled={busy}>
                    <Text style={styles.outlineText}>Back</Text>
                  </Pressable>
                  <Pressable onPress={submitBusiness} disabled={busy} style={[styles.navyBtn, busy && { opacity: 0.6 }]}>
                    {busy ? <ActivityIndicator color="#ffffff" size="small" /> : <Text style={styles.navyText}>Continue</Text>}
                  </Pressable>
                </View>
              </View>
            </>
          ) : null}

          {/* 4. Documents — BizDocs */}
          {step === 3 ? (
            <>
              <View style={styles.card}>
                <Text style={styles.cardTitle}>Upload documents</Text>
                <BusinessDocuments
                  profileId={profileId}
                  onDocumentsChange={(rows) => setDocuments(rows)}
                />
                <View style={styles.actionRow}>
                  <Pressable onPress={() => go(2)} style={styles.outlineBtn}>
                    <Text style={styles.outlineText}>Back</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => {
                      if (documents.length === 0) {
                        setError("Upload at least one document before you submit for review.");
                        return;
                      }
                      go(4);
                    }}
                    style={styles.amberBtn}
                  >
                    <Text style={styles.amberText}>Submit for review</Text>
                  </Pressable>
                </View>
              </View>
            </>
          ) : null}

          {/* 5. Pending — BizPending */}
          {step === 4 ? (
            <View style={[styles.card, { maxWidth: 760, width: "100%", alignSelf: "center" }]}>
              <Text style={styles.heading}>Your application is being reviewed</Text>
              <Pill label="Pending" tone="gold" />
              <Text style={styles.pendingText}>
                We will tell you by SMS and email. You can prepare your profile while you wait.
              </Text>
              <View style={styles.actionRow}>
                <Pressable onPress={finishOnboarding} disabled={busy} style={[styles.outlineBtn, busy && { opacity: 0.6 }]}>
                  {busy ? <ActivityIndicator color={ws.navy950} size="small" /> : <Text style={styles.outlineText}>Preview dashboard</Text>}
                </Pressable>
              </View>
            </View>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

function Field({
  label,
  value,
  onChangeText,
  placeholder,
  width,
  keyboardType,
  autoCapitalize,
}: {
  label: string;
  value: string;
  onChangeText: (text: string) => void;
  placeholder?: string;
  width: string;
  keyboardType?: "default" | "email-address" | "phone-pad";
  autoCapitalize?: "none" | "sentences";
}) {
  return (
    <View style={{ width: width as `${number}%` }}>
      <View style={styles.fieldBox}>
        <Text style={styles.fieldLabel}>{label}</Text>
        <TextInput
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor="#8a97a8"
          keyboardType={keyboardType}
          autoCapitalize={autoCapitalize}
          style={styles.fieldInput}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: ws.canvas },
  header: {
    backgroundColor: "#ffffff",
    paddingHorizontal: 40,
    paddingVertical: 12,
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  headerLeft: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 12 },
  headerRight: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 10 },
  businessBadge: { backgroundColor: "#e6ebf5", borderRadius: 12, paddingHorizontal: 10, paddingVertical: 3 },
  businessBadgeText: { color: ws.navy950, fontSize: 11, fontWeight: "600" },
  main: { paddingHorizontal: 40, paddingVertical: 24, gap: 18, paddingBottom: 48 },
  stepper: { flexDirection: "row", gap: 8 },
  stepTile: { flex: 1, borderBottomWidth: 4, paddingBottom: 6 },
  stepText: { fontSize: 12, fontWeight: "500", color: ws.inkMuted },
  heading: { fontSize: 22, fontWeight: "600", color: ws.ink },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  serviceCard: {
    backgroundColor: "#ffffff",
    borderRadius: 16,
    padding: 18,
    gap: 10,
    borderWidth: 1,
    borderColor: "transparent",
  },
  serviceCardActive: { borderColor: ws.gold500 },
  accountCard: { backgroundColor: "#ffffff", borderRadius: 16, padding: 18, gap: 10 },
  iconBox: {
    height: 60,
    borderRadius: 12,
    backgroundColor: "#e6ebf5",
    alignItems: "center",
    justifyContent: "center",
  },
  iconText: { fontSize: 26 },
  serviceTitle: { fontSize: 16, fontWeight: "600", color: ws.ink },
  serviceDescription: { fontSize: 13, color: ws.inkMuted, lineHeight: 18 },
  selectRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 2 },
  checkbox: {
    width: 18,
    height: 18,
    borderRadius: 4,
    borderWidth: 1.5,
    borderColor: "#8a97a8",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#ffffff",
  },
  checkboxActive: { backgroundColor: ws.navy950, borderColor: ws.navy950 },
  checkMark: { color: "#ffffff", fontSize: 11, fontWeight: "700" },
  selectText: { fontSize: 13, color: ws.ink },
  actionRow: { flexDirection: "row", flexWrap: "wrap", gap: 10, alignItems: "center", marginTop: 4 },
  navyBtn: {
    minHeight: 44,
    paddingHorizontal: 22,
    borderRadius: 24,
    backgroundColor: ws.navy950,
    borderWidth: 1,
    borderColor: ws.navy950,
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "flex-start",
  },
  navyText: { color: "#ffffff", fontSize: 14, fontWeight: "600" },
  amberBtn: {
    minHeight: 44,
    paddingHorizontal: 22,
    borderRadius: 24,
    backgroundColor: ws.gold500,
    borderWidth: 1,
    borderColor: ws.gold500,
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "flex-start",
  },
  amberText: { color: ws.ink, fontSize: 14, fontWeight: "600" },
  outlineBtn: {
    minHeight: 44,
    paddingHorizontal: 22,
    borderRadius: 24,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: ws.navy950,
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "flex-start",
  },
  outlineText: { color: ws.navy950, fontSize: 14, fontWeight: "600" },
  card: {
    backgroundColor: "#ffffff",
    borderRadius: 16,
    padding: 18,
    gap: 10,
  },
  cardTitle: { fontSize: 16, fontWeight: "600", color: ws.ink },
  fieldGrid: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  fieldBox: {
    borderWidth: 1,
    borderColor: "#d5dbe6",
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 7,
    backgroundColor: "#ffffff",
  },
  fieldLabel: { fontSize: 11, color: ws.inkMuted },
  fieldInput: {
    padding: 0,
    marginTop: 2,
    fontSize: 15,
    fontWeight: "500",
    color: ws.ink,
    minHeight: 24,
    ...(Platform.OS === "web" ? ({ outlineStyle: "none" } as object) : null),
  },
  typePill: {
    borderWidth: 1,
    borderColor: "#d5dbe6",
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginTop: 2,
    backgroundColor: "#ffffff",
  },
  typePillText: { fontSize: 15, fontWeight: "500", color: ws.ink },
  pendingText: { fontSize: 13, color: ws.inkMuted, lineHeight: 19 },
  error: {
    color: ws.error,
    backgroundColor: ws.errorSurface,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 13,
  },
});
