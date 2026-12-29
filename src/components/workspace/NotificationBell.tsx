import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { AppState, Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import { listNotifications } from "../../lib/intelligence";
import { Text } from "./AppText";
import { NavIcon } from "./NavIcon";
import { ws } from "./theme";

const POLL_MS = 60_000;

interface Bell {
  unread: number;
  active: boolean;
  refresh: () => void;
  open: (slug: string) => void;
}

export const NotificationsContext = createContext<Bell | null>(null);
export const useNotificationsBell = () => useContext(NotificationsContext);

/** Unread count for the bell: on page change, every minute, and when the app comes back. */
export function useUnreadCount(profileId: number | string | null, pageKey: string) {
  const [state, setState] = useState<{ id: number | string | null; unread: number }>({ id: null, unread: 0 });

  const refresh = useCallback(() => {
    if (profileId == null) return;
    listNotifications(profileId)
      .then((result) => setState({ id: profileId, unread: result.unread }))
      // Keep the last count. The Notifications page shows load errors.
      .catch(() => {});
  }, [profileId]);

  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, POLL_MS);
    const listener = AppState.addEventListener("change", (next) => next === "active" && refresh());
    return () => {
      clearInterval(timer);
      listener.remove();
    };
  }, [refresh, pageKey]);

  // Never show one business's count on another.
  return { unread: state.id === profileId ? state.unread : 0, refresh };
}

/** The 44px round bell from the Lumticket design. `onDark` is for the navy phone header. */
export function BellButton({ onDark = false }: { onDark?: boolean }) {
  const bell = useNotificationsBell();
  if (!bell) return null;
  const { unread, active, open } = bell;
  const color = active ? ws.ink : onDark ? "#ffffff" : ws.navy950;

  return (
    <Pressable
      onPress={() => open("notifications")}
      style={[styles.button, onDark && styles.onDark, active && styles.active]}
      accessibilityRole="button"
      accessibilityLabel={unread ? `Notifications, ${unread} unread` : "Notifications"}
    >
      <NavIcon slug="notifications" size={20} color={color} />
      {unread > 0 ? (
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{unread > 99 ? "99+" : unread}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

/** Bell for page title rows. Phones already have it in the top bar. */
export function HeaderBell() {
  const { width } = useWindowDimensions();
  return width >= 1024 ? <BellButton /> : null;
}

const styles = StyleSheet.create({
  button: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: "#d5dbe6",
    backgroundColor: "#ffffff",
    alignItems: "center",
    justifyContent: "center",
  },
  onDark: { backgroundColor: "transparent", borderColor: "rgba(255,255,255,0.35)" },
  active: { backgroundColor: ws.gold500, borderColor: ws.gold500 },
  badge: {
    position: "absolute",
    top: -3,
    right: -3,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 4,
    backgroundColor: ws.error,
    alignItems: "center",
    justifyContent: "center",
  },
  badgeText: { color: "#ffffff", fontSize: 10, lineHeight: 14, fontWeight: "700" },
});
