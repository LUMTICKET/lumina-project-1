import { AuthProvider as AppAuthProvider } from "@/context/AuthContext";
import { Stack } from "expo-router";
import { AuthProvider as ApiAuthProvider } from "../auth/AuthContext";
import { LumThemeProvider } from "../theme/ThemeContext";

export default function RootLayout() {
  return (
    <LumThemeProvider>
      <ApiAuthProvider>
        <AppAuthProvider>
          <Stack screenOptions={{ headerShown: false }} />
        </AppAuthProvider>
      </ApiAuthProvider>
    </LumThemeProvider>
  );
}
