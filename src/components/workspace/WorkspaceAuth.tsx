import { useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, TextInput, useWindowDimensions, View } from "react-native";
import { Text } from "./AppText";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  ApiError,
  requestPasswordReset,
  resetPassword,
  verifyPasswordResetCode,
  type TwoFactorChallenge,
} from "../../lib/api";
import { BrandLockup } from "./BrandLockup";
import { GoogleSignInButton } from "./GoogleSignInButton";
import { ws } from "./theme";

/** Turns an API failure into a sentence a business owner can act on. */
function authErrorMessage(err: unknown) {
  if (err instanceof ApiError && err.status >= 500) {
    return "The Lumticket server cannot sign you in right now. Please try again later.";
  }
  const message = err instanceof Error ? err.message : "";
  if (!message || message === "Failed to fetch" || message === "Network request failed") {
    return "Cannot reach the Lumticket server. Check your internet connection and try again.";
  }
  return message;
}

interface WorkspaceAuthProps {
  busy: boolean;
  onSignIn: (email: string, password: string) => Promise<TwoFactorChallenge | void>;
  onVerifyCode: (challengeToken: string, code: string) => Promise<void>;
  onResendCode: (challengeToken: string) => Promise<TwoFactorChallenge>;
  onSignUp: (email: string, password: string, name: string) => Promise<TwoFactorChallenge | void>;
  onGoogle: (idToken: string, businessType?: string) => Promise<void>;
  initialError?: string;
}

/**
 * Business sign-in, following the BizSignIn design:
 * white header with the Lumticket wordmark and Business badge, then a plain
 * card on the page with the form fields and the navy Sign in button.
 * Sign-up, the emailed login code and the Forgot password flow keep the same look.
 */
export function WorkspaceAuth({ busy, onSignIn, onVerifyCode, onResendCode, onSignUp, onGoogle, initialError }: WorkspaceAuthProps) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const desktop = width >= 720;
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState(initialError ?? "");
  const [notice, setNotice] = useState("");
  const [challenge, setChallenge] = useState<TwoFactorChallenge | null>(null);
  const [code, setCode] = useState("");
  // Forgot password: idle -> email (code) -> verified (new password).
  const [resetStep, setResetStep] = useState<"idle" | "email" | "code" | "verified">("idle");
  const [resetId, setResetId] = useState("");
  const [resetChallenge, setResetChallenge] = useState("");
  const [resetDestination, setResetDestination] = useState("");
  const [resetCode, setResetCode] = useState("");
  const [resetToken, setResetToken] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [resetBusy, setResetBusy] = useState(false);

  const isSignup = mode === "signup";
  const inReset = resetStep !== "idle";

  async function verifyCode() {
    if (!challenge) return;
    setError("");
    setNotice("");
    if (code.length !== 6) {
      setError("Enter the 6-digit code from your email.");
      return;
    }
    try {
      await onVerifyCode(challenge.challengeToken, code);
    } catch (err) {
      setError(authErrorMessage(err));
    }
  }

  async function resendCode() {
    if (!challenge) return;
    setError("");
    setNotice("");
    try {
      const next = await onResendCode(challenge.challengeToken);
      setChallenge(next);
      setNotice("A new code was sent to your email.");
    } catch (err) {
      setError(authErrorMessage(err));
    }
  }

  async function submit() {
    if (busy || inReset) return;
    setError("");
    setNotice("");
    if (challenge) {
      await verifyCode();
      return;
    }
    if (!email.trim() || !password) {
      setError("Email and password are required.");
      return;
    }
    if (isSignup && !name.trim()) {
      setError("Please enter your full name.");
      return;
    }
    if (password.length < 6) {
      setError("Password must be at least 6 characters.");
      return;
    }
    try {
      const result = isSignup
        ? await onSignUp(email, password, name)
        : await onSignIn(email, password);
      if (result) {
        setChallenge(result);
        setCode("");
      }
    } catch (err) {
      setError(authErrorMessage(err));
    }
  }

  /** Google errors must reach the screen, or the button looks like it does nothing. */
  async function handleGoogle(idToken: string) {
    setError("");
    setNotice("");
    try {
      await onGoogle(idToken);
    } catch (err) {
      setError(authErrorMessage(err));
    }
  }

  function openReset() {
    setError("");
    setNotice("");
    setResetId(email.trim());
    setResetStep("email");
    setResetCode("");
    setNewPassword("");
    setConfirmPassword("");
  }

  function closeReset() {
    setResetStep("idle");
    setResetChallenge("");
    setResetToken("");
    setResetCode("");
    setNewPassword("");
    setConfirmPassword("");
    setError("");
    setNotice("");
  }

  async function sendResetCode() {
    setError("");
    setNotice("");
    if (!resetId.trim()) {
      setError("Enter your email first, then tap Send code.");
      return;
    }
    setResetBusy(true);
    try {
      const result = await requestPasswordReset(resetId);
      setResetChallenge(result.challengeToken ?? "");
      setResetDestination(result.maskedDestination ?? "the email on your account");
      setResetCode("");
      setResetStep("code");
      setNotice(`We sent a 6-digit code to ${result.maskedDestination ?? "the email on your account"}.`);
    } catch (err) {
      setError(authErrorMessage(err));
    } finally {
      setResetBusy(false);
    }
  }

  async function verifyReset() {
    setError("");
    setNotice("");
    if (resetCode.length !== 6) {
      setError("Enter the 6-digit code from your email.");
      return;
    }
    if (!resetChallenge) {
      setError("Request a new code first, then enter it here.");
      return;
    }
    setResetBusy(true);
    try {
      const proof = await verifyPasswordResetCode(resetChallenge, resetCode);
      setResetToken(proof.resetToken ?? "");
      setResetStep("verified");
      setNotice("Code accepted. Choose your new password.");
    } catch (err) {
      setError(authErrorMessage(err));
    } finally {
      setResetBusy(false);
    }
  }

  async function saveNewPassword() {
    setError("");
    setNotice("");
    if (!resetToken) {
      setError("This reset has expired. Start again from Forgot password.");
      return;
    }
    if (newPassword.length < 8) {
      setError("Your new password must be at least 8 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("The passwords do not match. Type the same password twice.");
      return;
    }
    setResetBusy(true);
    try {
      await resetPassword(resetToken, newPassword);
      setResetStep("idle");
      setMode("login");
      if (resetId.includes("@")) setEmail(resetId.trim());
      setPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setResetToken("");
      setResetChallenge("");
      setNotice("Your password is changed. Sign in with your new password.");
    } catch (err) {
      setError(authErrorMessage(err));
    } finally {
      setResetBusy(false);
    }
  }

  function openPos() {
    setNotice("Sign in with a counter staff account to open the POS.");
  }

  return (
    <View style={[styles.page, { paddingTop: insets.top }]}>
      <View style={[styles.header, !desktop && { paddingHorizontal: 16, paddingVertical: 10 }]}>
        <View style={styles.headerLeft}>
          <BrandLockup showMark={false} fontSize={24} />
          <View style={styles.businessBadge}>
            <Text style={styles.businessBadgeText}>Business</Text>
          </View>
        </View>
        <View style={styles.headerRight}>
          <Pressable
            onPress={submit}
            disabled={busy || inReset}
            style={[styles.navyBtn, (busy || inReset) && { opacity: 0.65 }]}
          >
            <Text style={styles.navyText}>{isSignup ? "Sign up" : "Sign in"}</Text>
          </Pressable>
        </View>
      </View>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView
          contentContainerStyle={[styles.main, !desktop && { paddingHorizontal: 16, paddingVertical: 16 }]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.card}>
            {resetStep === "email" ? (
              <>
                <Text style={styles.heading}>Forgot password</Text>
                <Text style={styles.helper}>
                  Enter the email or Business ID on your account. We will email a 6-digit code to the address on the
                  account.
                </Text>
              </>
            ) : resetStep === "code" ? (
              <>
                <Text style={styles.heading}>Check your email</Text>
                <Text style={styles.helper}>
                  We sent a 6-digit code to {resetDestination || "the email on your account"}. It lasts 10 minutes.
                </Text>
              </>
            ) : resetStep === "verified" ? (
              <>
                <Text style={styles.heading}>New password</Text>
                <Text style={styles.helper}>Choose a new password with at least 8 characters.</Text>
              </>
            ) : challenge ? (
              <>
                <Text style={styles.heading}>Check your email</Text>
                <Text style={styles.helper}>
                  {isSignup
                    ? "Your account is created. We sent a 6-digit code to your email. Enter it to continue."
                    : "We sent a 6-digit code to the email on this account."}
                  {challenge.delivery === "failed"
                    ? " The email may not have arrived — tap Resend code."
                    : ""}
                </Text>
              </>
            ) : (
              <>
                <Text style={styles.heading}>
                  {isSignup ? "Create your business account" : "Sign in to your business"}
                </Text>
              </>
            )}

            {error ? (
              <View style={styles.errorBox}>
                <Text style={styles.errorText}>{error}</Text>
              </View>
            ) : null}

            {notice ? (
              <View style={styles.noticeBox}>
                <Text style={styles.noticeText}>{notice}</Text>
              </View>
            ) : null}

            {resetStep === "email" ? (
              <>
                <FieldBox label="Email or Business ID">
                  <TextInput
                    value={resetId}
                    onChangeText={setResetId}
                    placeholder="you@business.com"
                    placeholderTextColor="#8a97a8"
                    editable={!resetBusy && !busy}
                    autoCapitalize="none"
                    keyboardType="email-address"
                    autoComplete="email"
                    style={styles.input}
                    onSubmitEditing={sendResetCode}
                  />
                </FieldBox>
                <View style={styles.actionRow}>
                  <Pressable
                    onPress={sendResetCode}
                    disabled={resetBusy || busy}
                    style={[styles.navyBtn, (resetBusy || busy) && { opacity: 0.65 }]}
                  >
                    {resetBusy ? (
                      <ActivityIndicator color="#ffffff" size="small" />
                    ) : (
                      <Text style={styles.navyText}>Send code</Text>
                    )}
                  </Pressable>
                </View>
                <Pressable onPress={closeReset} disabled={resetBusy}>
                  <Text style={styles.linkText}>Back to sign in</Text>
                </Pressable>
              </>
            ) : resetStep === "code" ? (
              <>
                <FieldBox label="6-digit code">
                  <TextInput
                    value={resetCode}
                    onChangeText={(next) => setResetCode(next.replace(/\D/g, "").slice(0, 6))}
                    placeholder="123456"
                    placeholderTextColor="#8a97a8"
                    editable={!resetBusy}
                    keyboardType="number-pad"
                    maxLength={6}
                    autoComplete="one-time-code"
                    style={styles.input}
                    onSubmitEditing={verifyReset}
                  />
                </FieldBox>
                <View style={styles.actionRow}>
                  <Pressable
                    onPress={verifyReset}
                    disabled={resetBusy}
                    style={[styles.navyBtn, resetBusy && { opacity: 0.65 }]}
                  >
                    {resetBusy ? (
                      <ActivityIndicator color="#ffffff" size="small" />
                    ) : (
                      <Text style={styles.navyText}>Verify code</Text>
                    )}
                  </Pressable>
                  <Pressable onPress={sendResetCode} disabled={resetBusy}>
                    <Text style={styles.linkText}>Resend code</Text>
                  </Pressable>
                </View>
                <Pressable onPress={closeReset} disabled={resetBusy}>
                  <Text style={styles.linkText}>Back to sign in</Text>
                </Pressable>
              </>
            ) : resetStep === "verified" ? (
              <>
                <FieldBox label="New password">
                  <TextInput
                    value={newPassword}
                    onChangeText={setNewPassword}
                    placeholder="At least 8 characters"
                    placeholderTextColor="#8a97a8"
                    editable={!resetBusy}
                    secureTextEntry
                    autoComplete="new-password"
                    style={styles.input}
                  />
                </FieldBox>
                <FieldBox label="Confirm new password">
                  <TextInput
                    value={confirmPassword}
                    onChangeText={setConfirmPassword}
                    placeholder="Type it again"
                    placeholderTextColor="#8a97a8"
                    editable={!resetBusy}
                    secureTextEntry
                    autoComplete="new-password"
                    style={styles.input}
                    onSubmitEditing={saveNewPassword}
                  />
                </FieldBox>
                <View style={styles.actionRow}>
                  <Pressable
                    onPress={saveNewPassword}
                    disabled={resetBusy}
                    style={[styles.navyBtn, resetBusy && { opacity: 0.65 }]}
                  >
                    {resetBusy ? (
                      <ActivityIndicator color="#ffffff" size="small" />
                    ) : (
                      <Text style={styles.navyText}>Save new password</Text>
                    )}
                  </Pressable>
                </View>
                <Pressable onPress={closeReset} disabled={resetBusy}>
                  <Text style={styles.linkText}>Back to sign in</Text>
                </Pressable>
              </>
            ) : challenge ? (
              <>
                <FieldBox label="6-digit code">
                  <TextInput
                    value={code}
                    onChangeText={(next) => setCode(next.replace(/\D/g, "").slice(0, 6))}
                    placeholder="123456"
                    placeholderTextColor="#8a97a8"
                    editable={!busy}
                    keyboardType="number-pad"
                    maxLength={6}
                    autoComplete="one-time-code"
                    style={styles.input}
                    onSubmitEditing={verifyCode}
                  />
                </FieldBox>

                <View style={styles.actionRow}>
                  <Pressable
                    onPress={verifyCode}
                    disabled={busy}
                    style={[styles.navyBtn, busy && { opacity: 0.65 }]}
                  >
                    {busy ? (
                      <ActivityIndicator color="#ffffff" size="small" />
                    ) : (
                      <Text style={styles.navyText}>Verify code</Text>
                    )}
                  </Pressable>
                  <Pressable onPress={resendCode} disabled={busy}>
                    <Text style={styles.linkText}>Resend code</Text>
                  </Pressable>
                </View>

                <Pressable
                  onPress={() => {
                    setChallenge(null);
                    setCode("");
                    setError("");
                    setNotice("");
                  }}
                  disabled={busy}
                >
                  <Text style={styles.linkText}>Use another account</Text>
                </Pressable>
              </>
            ) : (
              <>
                {isSignup ? (
                  <FieldBox label="Your name">
                    <TextInput
                      value={name}
                      onChangeText={setName}
                      placeholder="Full name"
                      placeholderTextColor="#8a97a8"
                      editable={!busy}
                      style={styles.input}
                      autoComplete="name"
                    />
                  </FieldBox>
                ) : null}

                <FieldBox label={isSignup ? "Email" : "Email or phone"}>
                  <TextInput
                    value={email}
                    onChangeText={setEmail}
                    placeholder={isSignup ? "you@business.com" : ""}
                    placeholderTextColor="#8a97a8"
                    editable={!busy}
                    autoCapitalize="none"
                    keyboardType="email-address"
                    autoComplete="email"
                    style={styles.input}
                  />
                </FieldBox>

                <FieldBox label="Password">
                  <TextInput
                    value={password}
                    onChangeText={setPassword}
                    placeholder=""
                    placeholderTextColor="#8a97a8"
                    editable={!busy}
                    secureTextEntry
                    autoComplete={isSignup ? "new-password" : "password"}
                    style={styles.input}
                    onSubmitEditing={submit}
                  />
                </FieldBox>

                {isSignup ? null : (
                  <Pressable onPress={openReset} disabled={busy} style={{ alignSelf: "flex-end" }}>
                    <Text style={styles.linkText}>Forgot password?</Text>
                  </Pressable>
                )}

                <View style={styles.actionRow}>
                  <Pressable
                    onPress={submit}
                    disabled={busy}
                    style={[styles.navyBtn, busy && { opacity: 0.65 }]}
                  >
                    {busy ? (
                      <ActivityIndicator color="#ffffff" size="small" />
                    ) : (
                      <Text style={styles.navyText}>{isSignup ? "Create account" : "Sign in"}</Text>
                    )}
                  </Pressable>
                </View>

                {isSignup ? null : (
                  <>
                    <Text style={styles.helper}>
                      You go to the dashboard for your services and role. Counter staff can
                    </Text>
                    <Pressable onPress={openPos} style={styles.outlineBtn}>
                      <Text style={styles.outlineText}>Open POS</Text>
                    </Pressable>
                  </>
                )}

                <View style={styles.dividerRow}>
                  <View style={styles.dividerLine} />
                  <Text style={styles.dividerText}>or</Text>
                  <View style={styles.dividerLine} />
                </View>

                <GoogleSignInButton busy={busy} onIdToken={handleGoogle} onError={setError} />

                <View style={styles.toggleRow}>
                  <Text style={styles.toggleText}>
                    {isSignup ? "Already have an account?" : "New to Lumticket?"}
                  </Text>
                  <Pressable
                    onPress={() => {
                      setMode(isSignup ? "login" : "signup");
                      setChallenge(null);
                      setError("");
                      setNotice("");
                    }}
                    disabled={busy}
                  >
                    <Text style={styles.linkText}>{isSignup ? "Sign in" : "Create one"}</Text>
                  </Pressable>
                </View>
              </>
            )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

function FieldBox({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={styles.fieldBox}>
      <Text style={styles.fieldLabel}>{label}</Text>
      {children}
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
  businessBadge: { backgroundColor: ws.blueSurface, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 3 },
  businessBadgeText: { color: ws.navy950, fontSize: 11, fontWeight: "600" },
  main: {
    paddingHorizontal: 40,
    paddingVertical: 24,
    gap: 18,
    paddingBottom: 48,
    alignItems: "flex-start",
  },
  card: {
    width: "100%",
    maxWidth: 440,
    backgroundColor: "#ffffff",
    borderRadius: 16,
    padding: 18,
    gap: 10,
  },
  heading: { color: ws.ink, fontSize: 22, fontWeight: "600" },
  fieldBox: {
    borderWidth: 1,
    borderColor: ws.glassBorder,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 7,
    backgroundColor: "#ffffff",
  },
  fieldLabel: { fontSize: 11, color: ws.inkMuted },
  input: {
    fontFamily: "Poppins_400Regular",
    padding: 0,
    marginTop: 2,
    fontSize: 15,
    fontWeight: "500",
    color: ws.ink,
    minHeight: 22,
    ...(Platform.OS === "web" ? ({ outlineStyle: "none" } as object) : null),
  },
  actionRow: { flexDirection: "row", flexWrap: "wrap", gap: 12, alignItems: "center" },
  helper: { color: ws.inkMuted, fontSize: 13, lineHeight: 19 },
  errorBox: {
    backgroundColor: ws.errorSurface,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  errorText: { color: ws.error, fontSize: 13 },
  noticeBox: {
    backgroundColor: ws.blueSurface,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  noticeText: { color: ws.navy950, fontSize: 13 },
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
  dividerRow: { flexDirection: "row", alignItems: "center", gap: 12, marginTop: 4 },
  dividerLine: { flex: 1, height: 1, backgroundColor: ws.glassBorder },
  dividerText: { color: ws.inkMuted, fontSize: 12 },
  toggleRow: { flexDirection: "row", justifyContent: "center", gap: 6, marginTop: 2, flexWrap: "wrap" },
  toggleText: { color: ws.inkMuted, fontSize: 13 },
  linkText: { color: ws.navy950, fontSize: 13, fontWeight: "600" },
});
