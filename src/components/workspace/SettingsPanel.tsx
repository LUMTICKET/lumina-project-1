import { useState } from "react";
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import type { WorkspaceSession } from "../../hooks/useWorkspaceSession";
import { ProfilePanel } from "./BusinessPanels";
import { NavIcon } from "./NavIcon";
import { PaymentSettingsPanel } from "./PaymentSettingsPanel";
import { PageHeader } from "./ui";
import { ws } from "./theme";

type SettingsTab = "profile" | "security" | "payments" | "invoices";

const TABS: { id: SettingsTab; label: string; hint: string }[] = [
  { id: "profile", label: "Profile", hint: "Name, contact and address" },
  { id: "security", label: "Security key", hint: "Key that collects ticket money" },
  { id: "payments", label: "Payments", hint: "Mobile money numbers" },
  { id: "invoices", label: "Invoices", hint: "Settle commission invoices" },
];

/** Small jump buttons that link the steps an owner usually does in a row. */
const SHORTCUTS: Record<SettingsTab, { id: SettingsTab; label: string }[]> = {
  profile: [
    { id: "security", label: "Security key" },
    { id: "payments", label: "Mobile money" },
  ],
  security: [
    { id: "payments", label: "Add mobile money" },
    { id: "invoices", label: "Settle invoices" },
  ],
  payments: [
    { id: "security", label: "Security key" },
    { id: "invoices", label: "Settle invoices" },
  ],
  invoices: [
    { id: "security", label: "Security key" },
    { id: "payments", label: "Mobile money" },
  ],
};

/**
 * One Settings page with three sections: the business profile, the security key
 * and payments. A segmented switch keeps the page short and lets the owner move
 * between business details, the collection key and commission setup.
 */
export function SettingsPanel({
  session,
  initialTab = "profile",
}: {
  session: WorkspaceSession;
  initialTab?: SettingsTab;
}) {
  const { width } = useWindowDimensions();
  const compact = width < 460;
  const [tab, setTab] = useState<SettingsTab>(initialTab);
  const active = TABS.find((item) => item.id === tab) ?? TABS[0];

  return (
    <View style={{ gap: 18 }}>
      <PageHeader
        title="Settings"
        description="Your business details, the security key that collects ticket money, and what you owe Lumticket."
      />

      <View style={styles.switcher}>
        {TABS.map((item) => {
          const selected = item.id === tab;
          return (
            <Pressable
              key={item.id}
              onPress={() => setTab(item.id)}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              accessibilityLabel={item.label}
              style={[styles.segment, compact && styles.segmentCompact, selected && styles.segmentActive]}
            >
              <View style={[styles.segmentIcon, selected && styles.segmentIconActive]}>
                <NavIcon
                  slug={item.id === "security" ? "compliance" : item.id === "invoices" ? "transactions" : item.id}
                  size={16}
                  color={selected ? ws.navy950 : ws.navy300}
                />
              </View>
              <View style={{ minWidth: 0 }}>
                <Text style={[styles.segmentLabel, selected && styles.segmentLabelActive]} numberOfLines={1}>
                  {item.label}
                </Text>
                {!compact ? (
                  <Text style={[styles.segmentHint, selected && styles.segmentHintActive]} numberOfLines={1}>
                    {item.hint}
                  </Text>
                ) : null}
              </View>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.shortcuts}>
        <Text style={styles.shortcutLead}>Also set up</Text>
        {SHORTCUTS[tab].map((item) => (
          <Pressable
            key={item.id}
            onPress={() => setTab(item.id)}
            accessibilityRole="button"
            accessibilityLabel={`Open ${item.label}`}
            style={({ pressed }) => [styles.shortcut, pressed && styles.shortcutPressed]}
          >
            <NavIcon
              slug={item.id === "security" ? "compliance" : item.id === "invoices" ? "transactions" : item.id}
              size={13}
              color={ws.navy800}
            />
            <Text style={styles.shortcutLabel}>{item.label}</Text>
            <Text style={styles.shortcutArrow}>›</Text>
          </Pressable>
        ))}
      </View>

      <Text style={styles.sectionNote}>{active.hint}</Text>

      {tab === "profile" ? (
        <ProfilePanel session={session} embedded />
      ) : (
        <PaymentSettingsPanel session={session} embedded section={tab === "security" ? "key" : tab === "invoices" ? "invoices" : "account"} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  switcher: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: ws.glassBorderSoft,
    borderRadius: ws.radiusLg,
    padding: 6,
  },
  segment: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderRadius: ws.radiusMd,
    paddingHorizontal: 12,
    paddingVertical: 10,
    minWidth: 0,
  },
  segmentCompact: { flexBasis: "48%" },
  segmentActive: {
    backgroundColor: ws.gold100,
    borderWidth: 1,
    borderColor: "rgba(204,159,47,0.45)",
  },
  segmentIcon: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#f1f4f9",
  },
  segmentIconActive: { backgroundColor: "rgba(204,159,47,0.28)" },
  segmentLabel: { color: ws.navy200, fontSize: 13, fontWeight: "600" },
  segmentLabelActive: { color: ws.ink, fontWeight: "700" },
  segmentHint: { color: ws.navy300, fontSize: 11, marginTop: 2 },
  segmentHintActive: { color: ws.gold300 },
  shortcuts: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 8,
    marginTop: -6,
  },
  shortcutLead: { color: ws.inkMuted, fontSize: 11, fontWeight: "600", marginRight: 2 },
  shortcut: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: ws.glassBorderSoft,
    backgroundColor: "#ffffff",
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  shortcutPressed: { backgroundColor: ws.gold100 },
  shortcutLabel: { color: ws.ink, fontSize: 12, fontWeight: "600" },
  shortcutArrow: { color: ws.navy300, fontSize: 13, marginTop: -2 },
  sectionNote: { color: ws.inkMuted, fontSize: 12, marginTop: -8 },
});
