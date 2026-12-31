import { clearApiCache } from "../../lib/api";
import { useState, type ReactNode } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { Text } from "./AppText";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { WorkspaceSession } from "../../hooks/useWorkspaceSession";
import { ROLES } from "../../lib/roles";
import { MOBILE_TABS, SHORT_LABEL, WORKSPACE_NAV } from "../../lib/workspace-nav";
import { canOpen } from "../../lib/invitations";
import { BrandLockup } from "./BrandLockup";
import { NavIcon } from "./NavIcon";
import { BellButton, NotificationsContext, useUnreadCount } from "./NotificationBell";
import { ws } from "./theme";

const FLIGHT_TAB_LABEL: Record<string, string> = {
  fleet: "Aircraft",
  schedules: "Flights",
  bookings: "Bookings",
};

interface ShellProps {
  session: WorkspaceSession;
  slug: string;
  onNavigate: (slug: string) => void;
  onBack?: () => void;
  children: ReactNode;
}

export function WorkspaceShell({ session, slug, onNavigate, onBack, children }: ShellProps) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const desktop = width >= 1024;
  const compact = width < 380;
  const { role, user, profile, signOut } = session;
  const config = ROLES[role];
  const [moreOpen, setMoreOpen] = useState(false);
  // Alerts belong to a business profile, so platform staff get no bell.
  const profileId = config.business && canOpen(user, "notifications") ? (profile?.id ?? null) : null;
  const { unread, refresh } = useUnreadCount(profileId, slug);
  // Fetches the current page again; other pages reload when next opened.
  const [version, setVersion] = useState(0);
  const refreshData = () => {
    clearApiCache();
    refresh();
    void session.refresh();
    setVersion((v) => v + 1);
  };
  const bell =
    profileId == null ? null : { unread, refresh, active: slug === "notifications", open: onNavigate };

  const displayName = user?.name || user?.email || config.label;
  const isIndividual = config.business && profile?.type === "individual";
  const groups = WORKSPACE_NAV[role]
    .map((group) => ({
      ...group,
      items: group.items.filter(
        (item) =>
          canOpen(user, item.slug) &&
          !(isIndividual && item.slug === "team" && !user?.isTeamMember) &&
          // "Sales & attendance" opens the same page as "Attendance", so list it once.
          !(item.slug === "reports" && role === "organizer" && canOpen(user, "attendance")),
      ),
    }))
    .filter((group) => group.items.length > 0);
  const items = groups.flatMap((group) => group.items);
  const activeItem = items.find((item) => item.slug === slug);
  const isOverview = slug === "";

  const subtitle = [config.label, profile?.businessName || user?.businessName || null]
    .filter(Boolean)
    .join(" · ");

  const mobileTabs = MOBILE_TABS[role]
    .map((tabSlug) => items.find((item) => item.slug === tabSlug))
    .filter(Boolean) as typeof items;
  const tabSlugs = new Set(mobileTabs.map((tab) => tab.slug));
  const rest = items.filter((item) => !tabSlugs.has(item.slug));
  const moreActive = !tabSlugs.has(slug);

  return (
    <NotificationsContext.Provider value={bell}>
    <View style={styles.page}>
      {desktop ? (
        <>
          {/* Sidebar, as in the ProvOverview design */}
          <View style={[styles.sidebar, { paddingTop: insets.top + 18 }]}>
            <BrandLockup showMark={false} fontSize={20} tone="light" />
            <Text style={styles.subtitle} numberOfLines={2}>
              {subtitle}
            </Text>

            <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.navScroll} showsVerticalScrollIndicator>
              {items.map((item) => {
                const active = item.slug === slug;
                return (
                  <Pressable
                    key={item.slug}
                    onPress={() => onNavigate(item.slug)}
                    style={[styles.navItem, active && styles.navItemActive]}
                    accessibilityLabel={item.label}
                  >
                    <NavIcon slug={item.slug} size={17} color={active ? ws.ink : "#c7d2ea"} />
                    <Text style={[styles.navLabel, active && styles.navLabelActive]} numberOfLines={1}>
                      {item.label}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            <View style={styles.sidebarFooter}>
              <Text style={styles.sidebarName} numberOfLines={1}>
                {displayName}
              </Text>
              <Pressable onPress={signOut} style={styles.signOutBtn}>
                <Text style={styles.signOutText}>Sign out</Text>
              </Pressable>
            </View>
          </View>

          {/* Main */}
          <ScrollView
            style={{ flex: 1 }}
            contentContainerStyle={[styles.mainContent, { paddingTop: insets.top + 22 }]}
            showsVerticalScrollIndicator
            nestedScrollEnabled
          >
            {isOverview ? null : (
            <View style={styles.refreshRow}>
              <Pressable onPress={refreshData} style={styles.refreshData} accessibilityLabel="Refresh data">
                <Text style={styles.refreshDataText}>Refresh data</Text>
              </Pressable>
            </View>
            )}
            <View key={version}>{children}</View>
          </ScrollView>
        </>
      ) : (
        <View style={{ flex: 1 }}>
          {/* Mobile header */}
          <View style={[styles.mobileHeader, { paddingTop: insets.top + 10 }]}>
            {!isOverview && (
              <Pressable onPress={() => (onBack ? onBack() : onNavigate(""))} style={styles.mobileBack} accessibilityLabel="Back to overview">
                <Text style={styles.mobileBackIcon}>‹</Text>
              </Pressable>
            )}
            <View style={{ flex: 1, minWidth: 0 }}>
              <BrandLockup showMark={false} fontSize={20} tone="light" />
              <Text style={styles.mobileSubtitle} numberOfLines={1}>
                {isOverview ? displayName : activeItem?.label ?? config.workspace}
              </Text>
            </View>
            <BellButton onDark />
            <Pressable onPress={signOut} style={styles.mobileSignOut}>
              <Text style={styles.mobileSignOutText}>Sign out</Text>
            </Pressable>
          </View>

          <ScrollView
            style={{ flex: 1 }}
            contentContainerStyle={[styles.mobileContent, { paddingBottom: 120 + insets.bottom }]}
            showsVerticalScrollIndicator={false}
          >
            {isOverview ? null : (
            <View style={styles.refreshRow}>
              <Pressable onPress={refreshData} style={styles.refreshData} accessibilityLabel="Refresh data">
                <Text style={styles.refreshDataText}>Refresh data</Text>
              </Pressable>
            </View>
            )}
            <View key={version}>{children}</View>
          </ScrollView>

          {/* Mobile bottom bar */}
          <View style={[styles.bottomBarWrap, { paddingBottom: Math.max(insets.bottom, 10) + 4 }]}>
            <View style={styles.bottomBar}>
              {mobileTabs.map((tab) => {
                const active = tab.slug === slug;
                return (
                  <Pressable
                    key={tab.slug}
                    onPress={() => onNavigate(tab.slug)}
                    style={[styles.bottomTab, active && styles.bottomTabActive]}
                    accessibilityLabel={tab.label}
                  >
                    <NavIcon slug={tab.slug} size={20} color={active ? ws.ink : ws.inkMuted} />
                    {active && !compact && (
                      <Text style={styles.bottomTabText} numberOfLines={1}>
                        {role === "flight-operator"
                          ? (FLIGHT_TAB_LABEL[tab.slug] ?? SHORT_LABEL[tab.slug] ?? tab.label.split(" ").pop() ?? tab.label)
                          : role === "tour-operator" || role === "courier"
                            ? tab.label.split(" ").pop()
                            : (SHORT_LABEL[tab.slug] ?? tab.label.split(" ")[0])}
                      </Text>
                    )}
                  </Pressable>
                );
              })}
              <Pressable
                onPress={() => setMoreOpen(true)}
                style={[styles.bottomTab, moreActive && styles.bottomTabActive]}
                accessibilityLabel="More"
              >
                <Text style={[styles.moreIcon, moreActive && { color: ws.ink }]}>•••</Text>
              </Pressable>
            </View>
          </View>
        </View>
      )}

      {/* More sheet */}
      <Modal visible={moreOpen} transparent animationType="fade" onRequestClose={() => setMoreOpen(false)}>
        <View style={{ flex: 1, justifyContent: "flex-end" }}>
          <Pressable style={styles.sheetBackdrop} onPress={() => setMoreOpen(false)} />
          <View style={styles.sheet}>
            <View style={styles.sheetHandle} />
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle}>More</Text>
              <Pressable onPress={() => setMoreOpen(false)} style={styles.sheetClose}>
                <Text style={{ color: ws.ink, fontSize: 16 }}>×</Text>
              </Pressable>
            </View>

            <ScrollView showsVerticalScrollIndicator={false}>
              <View style={styles.sheetGrid}>
                {rest.map((item) => {
                  const active = item.slug === slug;
                  return (
                    <Pressable
                      key={item.slug}
                      onPress={() => {
                        onNavigate(item.slug);
                        setMoreOpen(false);
                      }}
                      style={[styles.sheetItem, active && { backgroundColor: ws.gold500, borderColor: ws.gold500 }]}
                    >
                      <NavIcon slug={item.slug} size={20} color={active ? ws.ink : ws.navy950} />
                      <Text style={[styles.sheetItemText, active && { color: ws.ink }]}>{item.label}</Text>
                    </Pressable>
                  );
                })}
              </View>

              <Pressable onPress={signOut} style={styles.sheetSignOut}>
                <Text style={styles.sheetSignOutText}>Sign out</Text>
              </Pressable>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
    </NotificationsContext.Provider>
  );
}

const styles = StyleSheet.create({
  refreshRow: { flexDirection: "row", justifyContent: "flex-end", marginBottom: 8 },
  refreshData: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: ws.navy950,
    backgroundColor: "#ffffff",
    paddingHorizontal: 14,
    paddingVertical: 6,
  },
  refreshDataText: { color: ws.navy950, fontSize: 12, fontWeight: "600" },
  page: { flex: 1, flexDirection: "row", backgroundColor: ws.canvas, overflow: "hidden" },

  sidebar: {
    width: 220,
    backgroundColor: ws.navy950,
    paddingHorizontal: 14,
    paddingBottom: 16,
    gap: 2,
  },
  subtitle: { color: "#c7d2ea", fontSize: 11, marginTop: 2, marginBottom: 10 },
  navScroll: { paddingBottom: 12, gap: 2 },
  navItem: {
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 8,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  navItemActive: { backgroundColor: ws.gold500 },
  navLabel: { color: "#ffffff", fontSize: 13, flex: 1, minWidth: 0 },
  navLabelActive: { color: ws.ink, fontWeight: "600" },
  sidebarFooter: {
    borderTopWidth: 1,
    borderTopColor: "rgba(255,255,255,0.16)",
    paddingTop: 12,
    gap: 6,
  },
  sidebarName: { color: "#c7d2ea", fontSize: 11 },
  signOutBtn: {
    minHeight: 36,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.35)",
    alignItems: "center",
    justifyContent: "center",
  },
  signOutText: { color: "#ffffff", fontSize: 12, fontWeight: "600" },

  mainContent: {
    paddingHorizontal: 26,
    paddingBottom: 48,
    gap: 14,
  },

  mobileHeader: {
    backgroundColor: ws.navy950,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 16,
    paddingBottom: 10,
  },
  mobileBack: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.35)",
    alignItems: "center",
    justifyContent: "center",
  },
  mobileBackIcon: { color: "#ffffff", fontSize: 22, marginTop: -3 },
  mobileSubtitle: { color: "#c7d2ea", fontSize: 11, marginTop: 1 },
  mobileSignOut: {
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.35)",
    alignItems: "center",
    justifyContent: "center",
  },
  mobileSignOutText: { color: "#ffffff", fontSize: 12, fontWeight: "600" },
  mobileContent: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 120 },

  bottomBarWrap: { position: "absolute", left: 0, right: 0, bottom: 0, paddingHorizontal: 12 },
  bottomBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: ws.glassBorder,
    borderRadius: 30,
    padding: 6,
  },
  bottomTab: {
    height: 44,
    minWidth: 44,
    paddingHorizontal: 10,
    borderRadius: 22,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  bottomTabActive: { backgroundColor: ws.gold500 },
  bottomTabText: { color: ws.ink, fontSize: 12, fontWeight: "600" },
  moreIcon: { color: ws.inkMuted, fontSize: 15, fontWeight: "700" },

  sheetBackdrop: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(20,33,61,0.35)" },
  sheet: {
    backgroundColor: "#ffffff",
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    borderWidth: 1,
    borderColor: ws.glassBorder,
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 34,
    maxHeight: "82%",
  },
  sheetHandle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: ws.glassBorder,
    alignSelf: "center",
    marginBottom: 12,
  },
  sheetHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 14 },
  sheetTitle: { color: ws.ink, fontSize: 16, fontWeight: "600" },
  sheetClose: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: ws.chip,
    alignItems: "center",
    justifyContent: "center",
  },
  sheetGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  sheetItem: {
    width: "30%",
    flexGrow: 1,
    minHeight: 84,
    borderRadius: 12,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: ws.glassBorder,
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    padding: 10,
  },
  sheetItemText: { color: ws.ink, fontSize: 11, fontWeight: "600", textAlign: "center" },
  sheetSignOut: {
    marginTop: 18,
    borderRadius: 24,
    backgroundColor: ws.errorSurface,
    minHeight: 44,
    justifyContent: "center",
    alignItems: "center",
  },
  sheetSignOutText: { color: ws.error, fontSize: 14, fontWeight: "600" },
});
