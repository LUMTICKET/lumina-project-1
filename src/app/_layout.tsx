import { AuthProvider } from "@/context/AuthContext";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import "../global.css";
import { LumThemeProvider } from "../theme/ThemeContext";

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <LumThemeProvider>
        <AuthProvider>
          <StatusBar style="dark" />
          <Stack screenOptions={{ headerShown: false }} />
        </AuthProvider>
      </LumThemeProvider>
    </SafeAreaProvider>
  );
}
