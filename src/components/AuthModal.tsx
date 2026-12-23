import {
  decodeJwtPayload,
  googleAuth,
  login,
  signup,
  User,
} from "@/services/auth";
import { Feather } from "@expo/vector-icons";
import * as WebBrowser from "expo-web-browser";
import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Modal,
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
import { GoogleSignInButton } from "./workspace/GoogleSignInButton";

WebBrowser.maybeCompleteAuthSession();

type AuthMode = "login" | "signup";

/** A server failure becomes a plain sentence instead of "Server error". */
function authErrorMessage(err: unknown, fallback = "Something went wrong. Please try again.") {
  const status = (err as { status?: number } | null)?.status ?? 0;
  if (status >= 500) return "The Lumticket server cannot sign you in right now. Please try again later.";
  const message = err instanceof Error ? err.message : "";
  if (!message || message === "Failed to fetch" || message === "Network request failed") {
    return "Cannot reach the Lumticket server. Check your internet connection and try again.";
  }
  return message || fallback;
}

interface AuthModalProps {
  visible: boolean;
  onClose: () => void;
  initialMode?: AuthMode;
  onAuthSuccess?: (user: User, token: string) => void;
}

export default function AuthModal({
  visible,
  onClose,
  initialMode = "signup",
  onAuthSuccess,
}: AuthModalProps) {
  const { colors } = useLumTheme();
  const { width } = useWindowDimensions();
  const isDesktop = width >= 980;
  const isSmallPhone = width < 380;

  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isSignup = mode === "signup";

  /*
   * Google sign-in uses the shared button: Google Identity Services on web (no
   * page reload, so the session is not lost) and the system browser on phones.
   */

  useEffect(() => {
    if (visible) {
      setError(null);
      setEmail("");
      setPassword("");
      setName("");
    }
  }, [visible]);

  const toggleMode = () => {
    setMode(isSignup ? "login" : "signup");
    setEmail("");
    setPassword("");
    setName("");
    setError(null);
  };

  const validate = useCallback(() => {
    if (!email.trim() || !password.trim())
      return "Email and password are required.";
    if (isSignup && !name.trim()) return "Please enter your full name.";
    if (password.length < 6) return "Password must be at least 6 characters.";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
      return "Please enter a valid email address.";
    return null;
  }, [email, password, name, isSignup]);

  const handleSubmit = async () => {
    const validationError = validate();
    if (validationError) {
      setError(validationError);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const data = isSignup
        ? await signup(email, password, name)
        : await login(email, password);

      onAuthSuccess?.(data.user, data.token);
      onClose();
    } catch (err: any) {
      setError(authErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleIdToken = async (idToken: string) => {
    setLoading(true);
    setError(null);
    try {
      const payload = decodeJwtPayload(idToken);
      if (!payload.email) throw new Error("No email found in Google account.");

      const data = await googleAuth(
        idToken,
        payload.email,
        payload.name || payload.given_name || "",
        payload.picture || ""
      );
      onAuthSuccess?.(data.user, data.token);
      onClose();
    } catch (err: any) {
      setError(authErrorMessage(err, "Google sign-in failed."));
    } finally {
      setLoading(false);
    }
  };


  const cardPadding = isDesktop
    ? spacing(6)
    : isSmallPhone
    ? spacing(4)
    : spacing(5);
  const wrapperPadding = isDesktop ? spacing(6) : spacing(3);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <View style={styles.overlay}>
        <Pressable style={styles.backdrop} onPress={onClose} />

        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          style={styles.keyboardView}
          keyboardVerticalOffset={Platform.OS === "ios" ? 40 : 0}
        >
          <ScrollView
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            overScrollMode="never"
            bounces={false}
          >
            <View style={[styles.cardWrapper, { padding: wrapperPadding }]}>
              <View
                style={[
                  styles.card,
                  {
                    backgroundColor: colors.bg,
                    borderColor: colors.border,
                    shadowColor: colors.shadow,
                    padding: cardPadding,
                    paddingTop: cardPadding + spacing(2),
                  },
                ]}
              >
                {/* Close */}
                <Pressable style={styles.closeBtn} onPress={onClose}>
                  <Feather name="x" size={22} color={colors.inkMuted} />
                </Pressable>

                {/* Logo */}
                <View style={styles.logoArea}>
                  <Image
                    source={require("../../assets/images/brand/lumina-mark.png")}
                    style={styles.logoMark}
                    resizeMode="contain"
                  />
                  <Text
                    style={[
                      styles.logoText,
                      {
                        color: colors.ink,
                        fontFamily: fontFamilies.display,
                      },
                    ]}
                  >
                    lumticket
                  </Text>
                </View>

                {/* Heading */}
                <Text
                  style={[
                    styles.heading,
                    {
                      color: colors.ink,
                      fontFamily: fontFamilies.display,
                      fontSize: isSmallPhone ? 20 : 24,
                    },
                  ]}
                >
                  {isSignup ? "Welcome to LumTicket" : "Welcome back"}
                </Text>
                <Text
                  style={[
                    styles.subheading,
                    {
                      color: colors.inkMuted,
                      fontFamily: fontFamilies.body,
                    },
                  ]}
                >
                  {isSignup
                    ? "Find events, book buses, and track deliveries"
                    : "Log in to continue your journey"}
                </Text>

                {/* Error banner */}
                {error && (
                  <View
                    style={[
                      styles.errorBox,
                      {
                        backgroundColor: colors.bgAlt,
                        borderColor: colors.border,
                      },
                    ]}
                  >
                    <Feather
                      name="alert-circle"
                      size={16}
                      color="#ef4444"
                      style={{ marginRight: 8 }}
                    />
                    <Text
                      style={[
                        styles.errorText,
                        {
                          color: "#ef4444",
                          fontFamily: fontFamilies.body,
                        },
                      ]}
                    >
                      {error}
                    </Text>
                  </View>
                )}

                {/* Google */}
                <GoogleSignInButton
                  busy={loading}
                  onIdToken={handleGoogleIdToken}
                  onError={(message) => setError(message)}
                />

                {/* Divider */}
                <View style={styles.dividerRow}>
                  <View
                    style={[
                      styles.dividerLine,
                      { backgroundColor: colors.border },
                    ]}
                  />
                  <Text
                    style={[
                      styles.dividerText,
                      {
                        color: colors.inkMuted,
                        fontFamily: fontFamilies.body,
                      },
                    ]}
                  >
                    or
                  </Text>
                  <View
                    style={[
                      styles.dividerLine,
                      { backgroundColor: colors.border },
                    ]}
                  />
                </View>

                {/* Form */}
                {isSignup && (
                  <View
                    style={[
                      styles.inputWrap,
                      {
                        backgroundColor: colors.bgAlt,
                        borderColor: colors.border,
                      },
                    ]}
                  >
                    <Feather name="user" size={18} color={colors.inkMuted} />
                    <TextInput
                      placeholder="Full name"
                      placeholderTextColor={colors.inkMuted}
                      value={name}
                      onChangeText={setName}
                      editable={!loading}
                      autoComplete="name"
                      textContentType="name"
                      style={[
                        styles.input,
                        {
                          color: colors.ink,
                          fontFamily: fontFamilies.body,
                        },
                      ]}
                    />
                  </View>
                )}

                <View
                  style={[
                    styles.inputWrap,
                    {
                      backgroundColor: colors.bgAlt,
                      borderColor: colors.border,
                    },
                  ]}
                >
                  <Feather name="mail" size={18} color={colors.inkMuted} />
                  <TextInput
                    placeholder="Email"
                    placeholderTextColor={colors.inkMuted}
                    value={email}
                    onChangeText={setEmail}
                    autoCapitalize="none"
                    keyboardType="email-address"
                    editable={!loading}
                    autoComplete="email"
                    textContentType="emailAddress"
                    style={[
                      styles.input,
                      {
                        color: colors.ink,
                        fontFamily: fontFamilies.body,
                      },
                    ]}
                  />
                </View>

                <View
                  style={[
                    styles.inputWrap,
                    {
                      backgroundColor: colors.bgAlt,
                      borderColor: colors.border,
                    },
                  ]}
                >
                  <Feather name="lock" size={18} color={colors.inkMuted} />
                  <TextInput
                    placeholder="Password"
                    placeholderTextColor={colors.inkMuted}
                    value={password}
                    onChangeText={setPassword}
                    secureTextEntry={!showPassword}
                    editable={!loading}
                    autoComplete={isSignup ? "new-password" : "password"}
                    textContentType={isSignup ? "newPassword" : "password"}
                    style={[
                      styles.input,
                      {
                        color: colors.ink,
                        fontFamily: fontFamilies.body,
                      },
                    ]}
                  />
                  <Pressable
                    onPress={() => setShowPassword(!showPassword)}
                    disabled={loading}
                  >
                    <Feather
                      name={showPassword ? "eye-off" : "eye"}
                      size={18}
                      color={colors.inkMuted}
                    />
                  </Pressable>
                </View>

                {/* Submit */}
                <Pressable
                  style={[
                    styles.submitBtn,
                    {
                      backgroundColor: colors.gold,
                      opacity: loading ? 0.7 : 1,
                    },
                  ]}
                  onPress={handleSubmit}
                  disabled={loading}
                >
                  {loading ? (
                    <ActivityIndicator color={colors.white} />
                  ) : (
                    <Text
                      style={[
                        styles.submitText,
                        {
                          color: colors.white,
                          fontFamily: fontFamilies.bodySemi,
                        },
                      ]}
                    >
                      {isSignup ? "Create account" : "Log in"}
                    </Text>
                  )}
                </Pressable>

                {/* Toggle */}
                <View style={styles.toggleRow}>
                  <Text
                    style={[
                      styles.toggleText,
                      {
                        color: colors.inkMuted,
                        fontFamily: fontFamilies.body,
                      },
                    ]}
                  >
                    {isSignup
                      ? "Already have an account?"
                      : "No account yet?"}
                  </Text>
                  <Pressable onPress={toggleMode} disabled={loading}>
                    <Text
                      style={[
                        styles.toggleLink,
                        {
                          color: colors.gold,
                          fontFamily: fontFamilies.bodySemi,
                        },
                      ]}
                    >
                      {isSignup ? "Log in" : "Sign up"}
                    </Text>
                  </Pressable>
                </View>

                {/* Terms */}
                <Text
                  style={[
                    styles.terms,
                    {
                      color: colors.inkMuted,
                      fontFamily: fontFamilies.body,
                    },
                  ]}
                >
                  By continuing, you agree to LumTicket's Terms of Service and
                  Privacy Policy.
                </Text>
              </View>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.6)",
  },
  backdrop: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  keyboardView: {
    flex: 1,
    width: "100%",
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: "center",
  },
  cardWrapper: {
    width: "100%",
    alignItems: "center",
  },
  card: {
    width: "100%",
    maxWidth: 480,
    borderRadius: radii.xl,
    borderWidth: 1,
    shadowOpacity: 0.15,
    shadowRadius: 40,
    shadowOffset: { width: 0, height: 16 },
    elevation: 10,
    position: "relative",
  },
  closeBtn: {
    position: "absolute",
    top: spacing(2),
    right: spacing(2),
    width: 36,
    height: 36,
    borderRadius: radii.full,
    alignItems: "center",
    justifyContent: "center",
    zIndex: 10,
  },
  logoArea: {
    alignItems: "center",
    marginBottom: spacing(4),
    gap: spacing(2),
  },
  logoMark: {
    width: 48 * (388 / 543),
    height: 48,
  },
  logoText: {
    fontSize: 22,
    fontWeight: "700",
    letterSpacing: -0.5,
  },
  heading: {
    fontWeight: "700",
    textAlign: "center",
    marginBottom: spacing(1),
  },
  subheading: {
    fontSize: 14,
    textAlign: "center",
    marginBottom: spacing(5),
  },
  errorBox: {
    flexDirection: "row",
    alignItems: "center",
    padding: spacing(3),
    borderRadius: radii.lg,
    borderWidth: 1,
    marginBottom: spacing(4),
  },
  errorText: {
    fontSize: 13,
    flex: 1,
    lineHeight: 18,
  },
  socialBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing(2.5),
    height: 48,
    borderRadius: radii.full,
    borderWidth: 1,
    marginBottom: spacing(4),
  },
  googleIcon: {
    width: 20,
    height: 20,
  },
  socialText: {
    fontSize: 15,
  },
  dividerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing(3),
    marginBottom: spacing(4),
  },
  dividerLine: {
    flex: 1,
    height: 1,
    minWidth: 0,
  },
  dividerText: {
    fontSize: 13,
  },
  inputWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing(2.5),
    height: 48,
    borderRadius: radii.lg,
    borderWidth: 1,
    paddingHorizontal: spacing(3.5),
    marginBottom: spacing(2.5),
  },
  input: {
    flex: 1,
    fontSize: 15,
    height: "100%",
    minWidth: 0,
  },
  submitBtn: {
    height: 48,
    borderRadius: radii.full,
    alignItems: "center",
    justifyContent: "center",
    marginTop: spacing(1),
    marginBottom: spacing(4),
  },
  submitText: {
    fontSize: 15,
  },
  toggleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing(1.5),
    marginBottom: spacing(3),
    flexWrap: "wrap",
  },
  toggleText: {
    fontSize: 14,
  },
  toggleLink: {
    fontSize: 14,
  },
  terms: {
    fontSize: 11,
    textAlign: "center",
    lineHeight: 16,
  },
});