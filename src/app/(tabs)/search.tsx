import Navbar from "@/components/Navbar";
import SearchPage from "@/components/SearchPage";
import { useAuth } from "@/context/AuthContext";
import { useLumTheme } from "@/theme/ThemeContext";
import { useRouter } from "expo-router";
import { StyleSheet, View, useWindowDimensions } from "react-native";

type TabRoute =
  | "Home"
  | "Search"
  | "BuyTicket"
  | "Create"
  | "Messaging"
  | "Feeds"
  | "Settings";

const ROUTE_MAP: Record<TabRoute, string> = {
  Home: "/(tabs)/home",
  Search: "/(tabs)/search",
  BuyTicket: "/(tabs)/buyticket",
  Create: "/(tabs)/create",
  Messaging: "/(tabs)/messaging",
  Feeds: "/(tabs)/feeds",
  Settings: "/(tabs)/settings",
};

export default function SearchTabScreen() {
  const router = useRouter();
  const { colors } = useLumTheme();
  const { openAuth } = useAuth();
  const { width } = useWindowDimensions();
  const isDesktop = width >= 980;

  return (
    <View style={[styles.container, { backgroundColor: colors.bg }]}>
      <Navbar
        currentRoute="Search"
        onNavigate={(route) => router.push(ROUTE_MAP[route] as never)}
      />
      <View
        style={[
          styles.content,
          {
            paddingLeft: isDesktop ? 92 : 0,
            paddingBottom: isDesktop ? 0 : 60,
          },
        ]}
      >
        <SearchPage
          onOpenAuth={() => openAuth("login")}
          onOpenSettings={() => router.push("/(tabs)/settings" as never)}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { flex: 1 },
});
