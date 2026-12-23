import * as Google from "expo-auth-session/providers/google";
import * as WebBrowser from "expo-web-browser";
import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { ws } from "./theme";

WebBrowser.maybeCompleteAuthSession();

const GOOGLE_ICON = require("../../../assets/images/icons8-google-50.png");

interface GoogleSignInButtonProps {
  busy: boolean;
  onIdToken: (idToken: string) => Promise<void>;
  onError: (message: string) => void;
}

/* ------------------------------ web (GIS) -------------------------------- */

interface GoogleIdentity {
  accounts: {
    id: {
      initialize: (options: {
        client_id: string;
        use_fedcm_for_prompt?: boolean;
        callback: (response: { credential: string }) => void;
      }) => void;
      renderButton: (
        element: HTMLElement,
        options: {
          type: "standard";
          theme: "outline";
          size: "large";
          text: "signin_with" | "signup_with";
          shape: "rectangular";
          width: number;
        },
      ) => void;
    };
  };
}

declare global {
  interface Window {
    google?: GoogleIdentity;
  }
}

let googleScriptPromise: Promise<void> | null = null;
let googleInitializedClientId = "";
let googleCredentialHandler: ((idToken: string) => void) | undefined;

function loadGoogleScript() {
  if (window.google) return Promise.resolve();
  if (googleScriptPromise) return googleScriptPromise;

  googleScriptPromise = new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("Could not load Google sign-in."));
    document.head.appendChild(script);
  });

  return googleScriptPromise;
}

function GoogleWebButton({ busy, onIdToken, onError }: GoogleSignInButtonProps) {
  const hostRef = useRef<View>(null);
  const [ready, setReady] = useState(false);
  const clientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;

  useEffect(() => {
    googleCredentialHandler = (idToken) => {
      void onIdToken(idToken).catch((error: unknown) => {
        onError(error instanceof Error ? error.message : "Google sign-in failed. Please try again.");
      });
    };
    return () => {
      googleCredentialHandler = undefined;
    };
  }, [onIdToken]);

  useEffect(() => {
    if (Platform.OS !== "web") return;
    if (!clientId) {
      onError("Google sign-in is not configured. Add EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID to .env.");
      return;
    }

    const host = hostRef.current as unknown as HTMLElement | null;
    if (!host) return;

    loadGoogleScript()
      .then(() => {
        if (!window.google) return;
        if (!googleInitializedClientId) {
          window.google.accounts.id.initialize({
            client_id: clientId,
            use_fedcm_for_prompt: true,
            callback: ({ credential }) => googleCredentialHandler?.(credential),
          });
          googleInitializedClientId = clientId;
        }
        host.innerHTML = "";
        const target = document.createElement("div");
        target.style.width = "100%";
        target.style.display = "flex";
        target.style.justifyContent = "center";
        target.style.alignItems = "center";
        host.appendChild(target);
        window.google.accounts.id.renderButton(target, {
          type: "standard",
          theme: "outline",
          size: "large",
          text: "signin_with",
          shape: "rectangular",
          width: Math.max(160, Math.min(400, Math.round(host.clientWidth || 320))),
        });
        setReady(true);
      })
      .catch(() => {
        setReady(false);
        onError("Could not load Google sign-in. Check your connection and try again.");
      });
    // Runs once per mounted sign-in screen, like the web app.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clientId]);

  return (
    <View style={styles.webHostWrap}>
      <View ref={hostRef} style={styles.webHost} />
      {!ready ? (
        <Pressable
          style={styles.fallback}
          onPress={() =>
            onError(
              clientId
                ? "Google sign-in did not load. Check your connection and try again."
                : "Google sign-in is not set up in this build. Add EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID to .env.",
            )
          }
        >
          {busy ? (
            <ActivityIndicator color={ws.navy950} />
          ) : (
            <>
              <Image source={GOOGLE_ICON} style={styles.icon} resizeMode="contain" />
              <Text style={styles.fallbackText}>Continue with Google</Text>
            </>
          )}
        </Pressable>
      ) : null}
    </View>
  );
}

/* ----------------------------- native (OAuth) ---------------------------- */

function GoogleNativeButton({ busy, onIdToken, onError }: GoogleSignInButtonProps) {
  const [request, response, promptAsync] = Google.useAuthRequest({
    webClientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID,
    iosClientId: process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID,
    androidClientId: process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID,
    responseType: "id_token",
    scopes: ["openid", "profile", "email"],
  });

  useEffect(() => {
    if (response?.type === "success") {
      const idToken = response.params.id_token ?? response.authentication?.idToken;
      if (idToken) void onIdToken(idToken);
      else onError("Google did not return a sign-in token.");
    } else if (response?.type === "error") {
      const detail = response.error;
      onError(
        typeof detail === "string"
          ? detail
          : (detail as { message?: string } | null)?.message || "Google sign-in failed.",
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [response]);

  async function press() {
    if (!request) {
      onError("Google sign-in is not ready yet. Please wait a moment.");
      return;
    }
    try {
      await promptAsync();
    } catch {
      onError("Could not open Google sign-in.");
    }
  }

  return (
    <Pressable
      onPress={press}
      disabled={busy || !request}
      style={({ pressed }) => [
        styles.nativeBtn,
        (busy || !request || pressed) && { opacity: 0.6 },
      ]}
    >
      {busy ? (
        <ActivityIndicator color={ws.navy950} />
      ) : (
        <>
          <Image source={GOOGLE_ICON} style={styles.icon} resizeMode="contain" />
          <Text style={styles.nativeText}>Continue with Google</Text>
        </>
      )}
    </Pressable>
  );
}

export function GoogleSignInButton(props: GoogleSignInButtonProps) {
  return Platform.OS === "web" ? <GoogleWebButton {...props} /> : <GoogleNativeButton {...props} />;
}

const styles = StyleSheet.create({
  webHostWrap: {
    height: 46,
    borderRadius: ws.radiusFull,
    overflow: "hidden",
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: ws.glassBorder,
    width: "100%",
    alignSelf: "stretch",
    alignItems: "center",
    justifyContent: "center",
  },
  webHost: { flex: 1, width: "100%", alignItems: "center", justifyContent: "center" },
  fallback: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    backgroundColor: "#ffffff",
  },
  fallbackText: { color: "#1f1f1f", fontSize: 14, fontWeight: "600" },
  nativeBtn: {
    height: 46,
    borderRadius: ws.radiusFull,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: ws.glassBorder,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
  },
  nativeText: { color: "#1f1f1f", fontSize: 14, fontWeight: "600" },
  icon: { width: 20, height: 20 },
});
