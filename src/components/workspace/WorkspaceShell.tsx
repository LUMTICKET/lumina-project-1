import { LinearGradient } from "expo-linear-gradient";
import { useEffect, useState, type ReactNode } from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { WorkspaceSession } from "../../hooks/useWorkspaceSession";
import { listNotifications } from "../../lib/intelligence";
import { ROLES } from "../../lib/roles";
import {
  MOBILE_TABS,
  PRIMARY_ACTION,
  SHORT_LABEL,
  WORKSPACE_NAV,
} from "../../lib/workspace-nav";
import { BrandLockup } from "./BrandLockup";
import { NavIcon } from "./NavIcon";
import { ws } from "./theme";

interface ShellProps {
  session: WorkspaceSession;
  slug: string;
  onNavigate: (slug: string) => void;
  children: ReactNode;
}

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning," : h < 18 ? "Good afternoon," : "Good evening,";
}

export function WorkspaceShell({ session, slug, onNavigate, children }: ShellProps) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const desktop = width >= 1024;
  const compact = width < 380;
  const { role, user, profile, signOut } = session;
  const config = ROLES[role];
  const [collapsed, setCollapsed] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [unread, setUnread] = useState(0);

  const profileId = profile?.id ?? null;
  const showAlerts = Boolean(profileId);

  // Refresh the bell badge when the owner opens or leaves a page.
  useEffect(() => {
    if (!profileId) return;
    let cancelled = false;
    listNotifications(profileId)
      .then((result) => {
        if (!cancelled) setUnread(result.unread);
      })
      .catch(() => {
        if (!cancelled) setUnread(0);
      });
    return () => {
      cancelled = true;
    };
  }, [profileId, slug]);

  const displayName = user?.name || user?.email || config.label;
  const isIndividual = config.business && profile?.type === "individual";
  const groups = WORKSPACE_NAV[role]
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => !(isIndividual && item.slug === "team")),
    }))
    .filter((group) => group.items.length > 0);
  const items = groups.flatMap((group) => group.items);
  const activeItem = items.find((item) => item.slug === slug);
  const isOverview = slug === "";
  const primary = PRIMARY_ACTION[role];

  const profileStatus = !config.business
    ? null
    : !profile
      ? { label: "Profile not set up", pct: 12 }
      : profile.isVerified === true
        ? { label: "Verified business", pct: 100 }
        : { label: "Verification in review", pct: 60 };

  const mobileTabs = MOBILE_TABS[role]
    .map((tabSlug) => items.find((item) => item.slug === tabSlug))
    .filter(Boolean) as typeof items;
  const tabSlugs = new Set(mobileTabs.map((tab) => tab.slug));
  const moreActive = !tabSlugs.has(slug);
  const moreGroups = groups
    .map((group) => ({ ...group, items: group.items.filter((item) => !tabSlugs.has(item.slug)) }))
    .filter((group) => group.items.length > 0);

  function runSearch() {
    const q = query.trim().toLowerCase();
    if (!q) return;
    const hit = items.find((item) => item.label.toLowerCase().includes(q));
    if (hit) {
      onNavigate(hit.slug);
      setQuery("");
    }
  }

  return (
    <LinearGradient colors={[ws.canvasDeep, ws.canvas, ws.canvasEnd]} style={styles.wrap}>
      <View style={styles.glowGold} pointerEvents="none" />
      <View style={styles.glowNavy} pointerEvents="none" />

      {desktop ? (
        <View style={{ flex: 1 }}>
          {/* Top bar */}
          <View style={[styles.topBar, { paddingTop: insets.top, height: 80 + insets.top }]}>
            <View style={[styles.brandCell, { width: collapsed ? 96 : 288 }]}>
              <View style={styles.brandRow}>
                <BrandLockup markSize={26} fontSize={17} showText={!collapsed} />
              </View>
              <Pressable onPress={() => setCollapsed((c) => !c)} style={styles.iconBtn}>
                <Text style={styles.collapseIcon}>{collapsed ? "»" : "«"}</Text>
              </Pressable>
            </View>

            <View style={styles.searchWrap}>
              <TextInput
                value={query}
                onChangeText={setQuery}
                onSubmitEditing={runSearch}
                placeholder="Jump to a page…"
                placeholderTextColor={ws.navy300}
                style={styles.searchInput}
              />
            </View>

            <View style={styles.topRight}>
              {showAlerts && (
                <Pressable
                  onPress={() => onNavigate("notifications")}
                  style={styles.iconBtn}
                  accessibilityLabel={unread > 0 ? `Notifications, ${unread} unread` : "Notifications"}
                >
                  <NavIcon slug="notifications" size={20} color={ws.navy200} />
                  {unread > 0 && (
                    <View style={styles.badge}>
                      <Text style={styles.badgeText}>{unread > 9 ? "9+" : unread}</Text>
                    </View>
                  )}
                </Pressable>
              )}
              {items.some((item) => item.slug === "payments") && (
                <Pressable onPress={() => onNavigate("payments")} style={styles.iconBtn} accessibilityLabel="Settings">
                  <NavIcon slug="payments" size={20} color={ws.navy200} />
                </Pressable>
              )}
              <View style={styles.userBlock}>
                <View style={{ alignItems: "flex-end" }}>
                  <Text style={styles.userName} numberOfLines={1}>
                    {displayName}
                  </Text>
                  <Text style={styles.userRole}>{config.label}</Text>
                </View>
                <View style={styles.avatar}>
                  <Text style={styles.avatarLetter}>{displayName.charAt(0).toUpperCase()}</Text>
                </View>
              </View>
              <Pressable onPress={signOut} style={styles.signOutBtn}>
                <Text style={styles.signOutText}>Sign out</Text>
              </Pressable>
            </View>
          </View>

          <View style={{ flex: 1, flexDirection: "row", minHeight: 0 }}>
            {/* Sidebar */}
            <View style={[styles.sidebar, collapsed ? { width: 72, marginHorizontal: 12 } : { width: 256 }]}>
              <View style={{ paddingHorizontal: collapsed ? 7 : 20, paddingTop: 24 }}>
                <Pressable
                  onPress={() => onNavigate(primary.slug)}
                  style={styles.primaryBtn}
                  accessibilityLabel={primary.label}
                >
                  {collapsed ? (
                    <NavIcon slug={primary.slug} size={20} color={ws.navy950} />
                  ) : (
                    <Text style={styles.primaryText}>{primary.label}</Text>
                  )}
                </Pressable>
              </View>

              <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.navScroll} showsVerticalScrollIndicator={false}>
                {groups.map((group) => (
                  <View key={group.label} style={{ marginTop: 18 }}>
                    {!collapsed && <Text style={styles.groupLabel}>{group.label}</Text>}
                    <View style={{ marginTop: 6, gap: 2 }}>
                      {group.items.map((item) => {
                        const active = item.slug === slug;
                        return (
                          <Pressable
                            key={item.slug}
                            onPress={() => onNavigate(item.slug)}
                            style={[
                              styles.navItem,
                              collapsed && { justifyContent: "center", paddingHorizontal: 0 },
                              active && styles.navItemActive,
                            ]}
                            accessibilityLabel={item.label}
                          >
                            <NavIcon
                              slug={item.slug}
                              size={18}
                              color={active ? ws.gold300 : ws.navy300}
                            />
                            {!collapsed && (
                              <Text style={[styles.navLabel, active && styles.navLabelActive]}>
                                {item.label}
                              </Text>
                            )}
                          </Pressable>
                        );
                      })}
                    </View>
                  </View>
                ))}
              </ScrollView>

              {!collapsed && (
                <View style={styles.sidebarFooter}>
                  {profileStatus && (
                    <View style={{ marginBottom: 14 }}>
                      <Text style={styles.statusTitle}>Account status</Text>
                      <View style={styles.progressTrack}>
                        <View style={[styles.progressFill, { width: `${profileStatus.pct}%` as `${number}%` }]} />
                      </View>
                      <Text style={styles.statusLabel}>{profileStatus.label}</Text>
                    </View>
                  )}
                  {user?.businessId ? (
                    <Text style={styles.businessId} numberOfLines={1}>
                      Business ID <Text style={styles.businessIdValue}>{user.businessId}</Text>
                    </Text>
                  ) : null}
                </View>
              )}
            </View>

            {/* Main */}
            <ScrollView
              style={{ flex: 1 }}
              contentContainerStyle={styles.mainContent}
              showsVerticalScrollIndicator={false}
            >
              {children}
            </ScrollView>
          </View>
        </View>
      ) : (
        <View style={{ flex: 1 }}>
          {/* Mobile header */}
          <View style={[styles.mobileHeader, { paddingTop: insets.top + 12 }]}>
            {isOverview ? (
              <>
                <View style={styles.avatarBig}>
                  <Text style={styles.avatarBigLetter}>{displayName.charAt(0).toUpperCase()}</Text>
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.mobileGreeting}>{greeting()}</Text>
                  <Text style={styles.mobileName} numberOfLines={1}>
                    {displayName}
                  </Text>
                </View>
              </>
            ) : (
              <>
                <Pressable onPress={() => onNavigate("")} style={styles.backBtn} accessibilityLabel="Back to overview">
                  <Text style={styles.backIcon}>‹</Text>
                </Pressable>
                <Text style={styles.mobilePageTitle} numberOfLines={1}>
                  {activeItem?.label ?? (slug === "notifications" ? "Notifications" : config.workspace)}
                </Text>
              </>
            )}
            {showAlerts && (
              <Pressable
                onPress={() => onNavigate("notifications")}
                style={styles.backBtn}
                accessibilityLabel={unread > 0 ? `Notifications, ${unread} unread` : "Notifications"}
              >
                <NavIcon slug="notifications" size={19} color={ws.ink} />
                {unread > 0 && (
                  <View style={styles.badge}>
                    <Text style={styles.badgeText}>{unread > 9 ? "9+" : unread}</Text>
                  </View>
                )}
              </Pressable>
            )}
          </View>

          <ScrollView
            style={{ flex: 1 }}
            contentContainerStyle={[styles.mobileContent, { paddingBottom: 120 + insets.bottom }]}
            showsVerticalScrollIndicator={false}
          >
            {children}
          </ScrollView>

          {/* Mobile bottom bar */}
          <View style={[styles.bottomBarWrap, { paddingBottom: Math.max(insets.bottom, 12) + 6 }]}>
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
                    <NavIcon slug={tab.slug} size={21} color={active ? ws.navy950 : ws.navy200} />
                    {active && !compact && (
                      <Text style={styles.bottomTabText} numberOfLines={1}>
                        {SHORT_LABEL[tab.slug] ?? tab.label.split(" ")[0]}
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
                <Text style={[styles.moreIcon, moreActive && { color: ws.navy950 }]}>•••</Text>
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
              {moreGroups.map((group) => (
                <View key={group.label} style={{ marginTop: 14 }}>
                  <Text style={styles.sheetGroup}>{group.label}</Text>
                  <View style={styles.sheetGrid}>
                    {group.items.map((item) => {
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
                          <NavIcon slug={item.slug} size={22} color={active ? ws.navy950 : ws.gold300} />
                          <Text style={[styles.sheetItemText, active && { color: ws.navy950 }]}>
                            {item.label}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              ))}

              <Pressable onPress={signOut} style={styles.sheetSignOut}>
                <Text style={styles.sheetSignOutText}>Sign out</Text>
              </Pressable>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, overflow: "hidden" },
  glowGold: {
    position: "absolute",
    top: -180,
    right: -120,
    width: 560,
    height: 560,
    borderRadius: 280,
    backgroundColor: "rgba(204,159,47,0.12)",
    opacity: 0.9,
  },
  glowNavy: {
    position: "absolute",
    bottom: -220,
    left: -140,
    width: 620,
    height: 620,
    borderRadius: 310,
    backgroundColor: "rgba(55,98,155,0.10)",
  },

  topBar: {
    height: 80,
    flexDirection: "row",
    alignItems: "center",
    paddingRight: 24,
    gap: 12,
    borderBottomWidth: 1,
    borderBottomColor: ws.glassBorderSoft,
  },
  brandCell: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 22,
  },
  brandRow: { flexDirection: "row", alignItems: "center", gap: 9 },
  collapseIcon: { color: ws.navy200, fontSize: 16 },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  badge: {
    position: "absolute",
    top: 2,
    right: 2,
    minWidth: 17,
    height: 17,
    paddingHorizontal: 4,
    borderRadius: 9,
    backgroundColor: "#b3261e",
    alignItems: "center",
    justifyContent: "center",
  },
  badgeText: { color: "#ffffff", fontSize: 10, fontWeight: "700" },
  searchWrap: { flex: 1, maxWidth: 430 },
  searchInput: {
    height: 44,
    borderRadius: ws.radiusFull,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: ws.glassBorderSoft,
    paddingHorizontal: 18,
    color: ws.ink,
    fontSize: 14,
  },
  topRight: { flexDirection: "row", alignItems: "center", gap: 4, marginLeft: "auto" },
  userBlock: { flexDirection: "row", alignItems: "center", gap: 10, marginLeft: 10 },
  userName: { color: ws.ink, fontSize: 13, fontWeight: "600", maxWidth: 180 },
  userRole: { color: ws.navy300, fontSize: 11 },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: ws.gold500,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarLetter: { color: ws.navy950, fontSize: 14, fontWeight: "700" },
  signOutBtn: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 20, marginLeft: 4 },
  signOutText: { color: ws.navy200, fontSize: 13, fontWeight: "500" },

  sidebar: {
    marginLeft: 20,
    marginBottom: 20,
    borderRadius: 30,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: ws.glassBorderSoft,
    overflow: "hidden",
    shadowColor: "#0d2138",
    shadowOpacity: 0.08,
    shadowRadius: 22,
    shadowOffset: { width: 0, height: 8 },
    elevation: 3,
  },
  primaryBtn: {
    height: 44,
    borderRadius: ws.radiusFull,
    backgroundColor: ws.navy950,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 10,
  },
  primaryText: { color: ws.white, fontSize: 13, fontWeight: "700" },
  navScroll: { paddingHorizontal: 16, paddingBottom: 16 },
  groupLabel: { color: ws.navy300, fontSize: 11, paddingHorizontal: 12 },
  navItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 9,
    paddingHorizontal: 12,
    borderRadius: 12,
  },
  navItemActive: {
    backgroundColor: "rgba(204,159,47,0.16)",
    borderWidth: 1,
    borderColor: "rgba(204,159,47,0.30)",
  },
  navLabel: { color: ws.navy200, fontSize: 13, fontWeight: "500" },
  navLabelActive: { color: ws.ink, fontWeight: "700" },
  sidebarFooter: {
    borderTopWidth: 1,
    borderTopColor: "rgba(13,33,56,0.08)",
    paddingHorizontal: 22,
    paddingVertical: 18,
  },
  statusTitle: { color: ws.ink, fontSize: 11, fontWeight: "700" },
  progressTrack: {
    height: 6,
    borderRadius: 3,
    backgroundColor: "rgba(13,33,56,0.10)",
    marginTop: 8,
    overflow: "hidden",
  },
  progressFill: { height: 6, borderRadius: 3, backgroundColor: ws.gold500 },
  statusLabel: { color: ws.navy200, fontSize: 11, marginTop: 6 },
  businessId: { color: ws.navy200, fontSize: 11 },
  businessIdValue: { color: ws.ink, fontWeight: "700" },
  mainContent: { paddingHorizontal: 24, paddingBottom: 48, paddingTop: 8 },

  mobileHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 18,
    paddingTop: 18,
    paddingBottom: 8,
  },
  avatarBig: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: ws.gold500,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarBigLetter: { color: ws.navy950, fontSize: 17, fontWeight: "700" },
  mobileGreeting: { color: ws.navy200, fontSize: 11 },
  mobileName: { color: ws.ink, fontSize: 19, fontWeight: "700" },
  backBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: ws.glassBorderSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  backIcon: { color: ws.ink, fontSize: 24, marginTop: -3 },
  mobilePageTitle: { flex: 1, color: ws.ink, fontSize: 17, fontWeight: "600" },
  mobileContent: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 120 },

  bottomBarWrap: { position: "absolute", left: 0, right: 0, bottom: 0, paddingHorizontal: 16, paddingBottom: 18 },
  bottomBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: ws.glassBorder,
    borderRadius: 30,
    padding: 7,
    shadowColor: "#0d2138",
    shadowOpacity: 0.12,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 8 },
    elevation: 6,
  },
  bottomTab: {
    height: 46,
    minWidth: 46,
    paddingHorizontal: 11,
    borderRadius: 23,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
  },
  bottomTabActive: { backgroundColor: ws.gold500 },
  bottomTabText: { color: ws.navy950, fontSize: 13, fontWeight: "700" },
  moreIcon: { color: ws.navy200, fontSize: 16, fontWeight: "700" },

  sheetBackdrop: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(13,33,56,0.35)" },
  sheet: {
    backgroundColor: "#ffffff",
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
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
    backgroundColor: "rgba(13,33,56,0.18)",
    alignSelf: "center",
    marginBottom: 12,
  },
  sheetHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 14 },
  sheetTitle: { color: ws.ink, fontSize: 16, fontWeight: "700" },
  sheetClose: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: "#f1f4f9",
    alignItems: "center",
    justifyContent: "center",
  },
  sheetGroup: {
    color: ws.navy300,
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 0.6,
    textTransform: "uppercase",
    marginBottom: 8,
    paddingHorizontal: 2,
  },
  sheetGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  sheetItem: {
    width: "30%",
    flexGrow: 1,
    minHeight: 88,
    borderRadius: 18,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: ws.glassBorderSoft,
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    padding: 10,
  },
  sheetItemText: { color: ws.navy200, fontSize: 11, fontWeight: "600", textAlign: "center" },
  sheetSignOut: {
    marginTop: 18,
    borderRadius: 18,
    backgroundColor: "rgba(179,38,30,0.10)",
    paddingVertical: 14,
    alignItems: "center",
  },
  sheetSignOutText: { color: "#b3261e", fontSize: 14, fontWeight: "700" },
});
