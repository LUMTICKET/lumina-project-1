import { LinearGradient } from "expo-linear-gradient";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { SIGNUP_VENTURES } from "../../hooks/useWorkspaceSession";
import { listBusinessTypes, requestPasswordReset, resetPassword, verifyPasswordResetCode, type TwoFactorChallenge } from "../../lib/api";
import { BrandLockup } from "./BrandLockup";
import { GoogleSignInButton } from "./GoogleSignInButton";
import { ws } from "./theme";

interface WorkspaceAuthProps {
  busy: boolean;
  onSignIn: (email: string, password: string) => Promise<TwoFactorChallenge | void>;
  onVerifyCode: (challengeToken: string, code: string) => Promise<void>;
  onResendCode: (challengeToken: string) => Promise<TwoFactorChallenge>;
  onSignUp: (email: string, password: string, name: string, businessType: string) => Promise<void>;
  onGoogle: (idToken: string, businessType?: string) => Promise<void>;
}

/** Glass sign-in / sign-up screen in the workspace theme. */
export function WorkspaceAuth({ busy, onSignIn, onVerifyCode, onResendCode, onSignUp, onGoogle }: WorkspaceAuthProps) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [venture, setVenture] = useState(SIGNUP_VENTURES[0].slug);
  const [ventures, setVentures] = useState(SIGNUP_VENTURES);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [challenge, setChallenge] = useState<TwoFactorChallenge | null>(null);
  const [code, setCode] = useState("");
  // Forgot password: idle -> sent (code) -> verified (new password). The views below reuse the same transparent fields.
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

  // The venture list comes from /api/business-types; the static list is the fallback.
  useEffect(() => {
    let cancelled = false;
    listBusinessTypes()
      .then((rows) => {
        if (cancelled || rows.length === 0) return;
        setVentures(rows.map((row) => ({ slug: row.slug, label: row.name })));
        setVenture((current) => (rows.some((row) => row.slug === current) ? current : rows[0].slug));
      })
      .catch(() => {
        // Keep the seeded list when the API is unreachable.
      });
    return () => {
      cancelled = true;
    };
  }, []);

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
      setError(err instanceof Error ? err.message : "That code did not work. Try again.");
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
      setError(err instanceof Error ? err.message : "Could not resend the code.");
    }
  }

  async function submit() {
    setError("");
    setNotice("");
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
      if (isSignup) await onSignUp(email, password, name, venture);
      else {
        const result = await onSignIn(email, password);
        if (result) {
          setChallenge(result);
          setCode("");
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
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
      setError(err instanceof Error ? err.message : "Could not send the code. Try again.");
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
      setError(err instanceof Error ? err.message : "That code did not work. Try again.");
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
      setError(err instanceof Error ? err.message : "Could not change the password. Try again.");
    } finally {
      setResetBusy(false);
    }
  }

  return (
    <LinearGradient colors={[ws.canvasDeep, ws.canvas, ws.canvasEnd]} style={styles.wrap}>
      <View style={styles.glowGold} />
      <View style={styles.glowNavy} />
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
      <ScrollView
        contentContainerStyle={[
          styles.scroll,
          {
            paddingTop: insets.top + 28,
            paddingBottom: insets.bottom + 28,
          },
          width < 360 && { paddingHorizontal: 12 },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={[styles.card, width < 420 && { padding: 18 }]}>
          <View style={styles.brandRow}>
            <BrandLockup markSize={36} fontSize={23} />
          </View>

                    {resetStep === "email" ? (
            <>
              <Text style={styles.heading}>Forgot password</Text>
              <Text style={styles.sub}>
                Enter the email or Business ID on your account. We will email a 6-digit code to the address on the account.
              </Text>
              {error ? (
                <View style={styles.errorBox}>
                  <Text style={styles.errorText}>{error}</Text>
                </View>
              ) : null}
              <Text style={styles.label}>Email or Business ID</Text>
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
              <Pressable onPress={sendResetCode} disabled={resetBusy || busy} style={[styles.primaryBtn, (resetBusy || busy) && { opacity: 0.65 }]}>
                {resetBusy ? <ActivityIndicator color={ws.onGold} /> : <Text style={styles.primaryText}>Send code</Text>}
              </Pressable>
              <View style={styles.toggleRow}>
                <Pressable onPress={closeReset} disabled={resetBusy}>
                  <Text style={styles.toggleLink}>Back to sign in</Text>
                </Pressable>
              </View>
            </>
          ) : resetStep === "code" ? (
            <>
              <Text style={styles.heading}>Check your email</Text>
              <Text style={styles.sub}>
                We sent a 6-digit code to {resetDestination || "the email on your account"}. It lasts 10 minutes.
              </Text>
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
              <Text style={styles.label}>6-digit code</Text>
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
              <Pressable onPress={verifyReset} disabled={resetBusy} style={[styles.primaryBtn, resetBusy && { opacity: 0.65 }]}>
                {resetBusy ? <ActivityIndicator color={ws.onGold} /> : <Text style={styles.primaryText}>Verify code</Text>}
              </Pressable>
              <View style={styles.toggleRow}>
                <Text style={styles.toggleText}>No code yet?</Text>
                <Pressable onPress={sendResetCode} disabled={resetBusy}>
                  <Text style={styles.toggleLink}>Resend code</Text>
                </Pressable>
              </View>
              <View style={styles.toggleRow}>
                <Pressable onPress={closeReset} disabled={resetBusy}>
                  <Text style={styles.toggleLink}>Back to sign in</Text>
                </Pressable>
              </View>
            </>
          ) : resetStep === "verified" ? (
            <>
              <Text style={styles.heading}>New password</Text>
              <Text style={styles.sub}>Choose a new password with at least 8 characters.</Text>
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
              <Text style={styles.label}>New password</Text>
              <TextInput
                value={newPassword}
                onChangeText={setNewPassword}
                placeholder="At least 8 characters"
                placeholderTextColor="#8a97a8"
                editable={!resetBusy}
                secureTextEntry
                autoComplete="new-password"
                textContentType="newPassword"
                style={styles.input}
              />
              <Text style={styles.label}>Confirm new password</Text>
              <TextInput
                value={confirmPassword}
                onChangeText={setConfirmPassword}
                placeholder="Type it again"
                placeholderTextColor="#8a97a8"
                editable={!resetBusy}
                secureTextEntry
                autoComplete="new-password"
                textContentType="newPassword"
                style={styles.input}
                onSubmitEditing={saveNewPassword}
              />
              <Pressable onPress={saveNewPassword} disabled={resetBusy} style={[styles.primaryBtn, resetBusy && { opacity: 0.65 }]}>
                {resetBusy ? <ActivityIndicator color={ws.onGold} /> : <Text style={styles.primaryText}>Save new password</Text>}
              </Pressable>
              <View style={styles.toggleRow}>
                <Pressable onPress={closeReset} disabled={resetBusy}>
                  <Text style={styles.toggleLink}>Back to sign in</Text>
                </Pressable>
              </View>
            </>
          ) : challenge ? (
            <>
              <Text style={styles.heading}>Check your email</Text>
              <Text style={styles.sub}>
                We sent a 6-digit code to the email on this account.
                {challenge.delivery === "failed" ? " The email may not have arrived — tap Resend code." : ""}
              </Text>
            </>
          ) : (
            <>
              <Text style={styles.heading}>{isSignup ? "Create your workspace" : "Welcome back"}</Text>
              <Text style={styles.sub}>
                {isSignup
                  ? "Pick your venture and start selling in minutes."
                  : "Sign in to open your Lumticket workspace."}
              </Text>
            </>
          )}
          {!inReset && error ? (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : null}

          {!inReset && notice ? (
            <View style={styles.noticeBox}>
              <Text style={styles.noticeText}>{notice}</Text>
            </View>
          ) : null}

          {!inReset && challenge ? (
            <>
              <Text style={styles.label}>6-digit code</Text>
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
              <Pressable onPress={verifyCode} disabled={busy} style={[styles.primaryBtn, busy && { opacity: 0.65 }]}>
                {busy ? <ActivityIndicator color={ws.onGold} /> : <Text style={styles.primaryText}>Verify code</Text>}
              </Pressable>
              <View style={styles.toggleRow}>
                <Text style={styles.toggleText}>No code yet?</Text>
                <Pressable onPress={resendCode} disabled={busy}>
                  <Text style={styles.toggleLink}>Resend code</Text>
                </Pressable>
              </View>
              <View style={styles.toggleRow}>
                <Pressable onPress={() => { setChallenge(null); setCode(""); setError(""); setNotice(""); }} disabled={busy}>
                  <Text style={styles.toggleLink}>Use another account</Text>
                </Pressable>
              </View>
            </>
          ) : null}

          {!inReset && !challenge ? (
            <>
              {isSignup ? (
                <>
                  <Text style={styles.label}>Your name</Text>
                  <TextInput value={name} onChangeText={setName} placeholder="Full name" placeholderTextColor="#8a97a8" editable={!busy} style={styles.input} autoComplete="name" />
                  <Text style={styles.label}>Venture</Text>
                  <View style={styles.ventureGrid}>
                    {ventures.map((item) => {
                      const active = venture === item.slug;
                      return (
                        <Pressable key={item.slug} onPress={() => setVenture(item.slug)} style={[styles.venture, active && styles.ventureActive]}>
                          <Text style={[styles.ventureText, active && { color: ws.onGold }]}>{item.label}</Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </>
              ) : null}

              <Text style={styles.label}>Email</Text>
              <TextInput value={email} onChangeText={setEmail} placeholder="you@business.com" placeholderTextColor="#8a97a8" editable={!busy} autoCapitalize="none" keyboardType="email-address" autoComplete="email" style={styles.input} />

              <Text style={styles.label}>Password</Text>
              <TextInput value={password} onChangeText={setPassword} placeholder="At least 6 characters" placeholderTextColor="#8a97a8" editable={!busy} secureTextEntry autoComplete={isSignup ? "new-password" : "password"} style={styles.input} onSubmitEditing={submit} />

              {!isSignup ? (
                <View style={styles.forgotRow}>
                  <Pressable onPress={openReset} disabled={busy}>
                    <Text style={styles.toggleLink}>Forgot password?</Text>
                  </Pressable>
                </View>
              ) : null}

              <Pressable onPress={submit} disabled={busy} style={[styles.primaryBtn, busy && { opacity: 0.65 }]}>
                {busy ? <ActivityIndicator color={ws.onGold} /> : <Text style={styles.primaryText}>{isSignup ? "Create account" : "Sign in"}</Text>}
              </Pressable>

              <View style={styles.dividerRow}>
                <View style={styles.dividerLine} />
                <Text style={styles.dividerText}>or</Text>
                <View style={styles.dividerLine} />
              </View>

              <GoogleSignInButton busy={busy} onIdToken={(idToken) => onGoogle(idToken, isSignup ? venture : undefined)} onError={setError} />

              <View style={styles.toggleRow}>
                <Text style={styles.toggleText}>{isSignup ? "Already have an account?" : "New to Lumticket?"}</Text>
                <Pressable onPress={() => { setMode(isSignup ? "login" : "signup"); setChallenge(null); setError(""); setNotice(""); }} disabled={busy}>
                  <Text style={styles.toggleLink}>{isSignup ? "Sign in" : "Create one"}</Text>
                </Pressable>
              </View>
            </>
          ) : null}
        </View>
      </ScrollView>
      </KeyboardAvoidingView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, overflow: "hidden" },
  glowGold: { position: "absolute", top: -140, right: -80, width: 380, height: 380, borderRadius: 190, backgroundColor: "rgba(204,159,47,0.14)" },
  glowNavy: { position: "absolute", bottom: -160, left: -100, width: 420, height: 420, borderRadius: 210, backgroundColor: "rgba(55,98,155,0.10)" },
  scroll: { flexGrow: 1, justifyContent: "center", alignItems: "center", padding: 20 },
  card: { width: "100%", maxWidth: 470, backgroundColor: "transparent", borderWidth: 0, borderRadius: ws.radiusXl, padding: 28, shadowOpacity: 0, elevation: 0 },
  brandRow: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 22 },
  dividerRow: { flexDirection: "row", alignItems: "center", gap: 12, marginTop: 18 },
  dividerLine: { flex: 1, height: 1, backgroundColor: ws.glassBorder },
  dividerText: { color: ws.inkMuted, fontSize: 12 },
  heading: { color: ws.ink, fontSize: 26, fontWeight: "700", letterSpacing: -0.5 },
  sub: { color: ws.inkMuted, fontSize: 14, marginTop: 6, marginBottom: 18, lineHeight: 20 },
  errorBox: { backgroundColor: ws.errorSurface, borderRadius: ws.radiusMd, paddingHorizontal: 14, paddingVertical: 10, marginBottom: 14 },
  errorText: { color: "#b3261e", fontSize: 13 },
  noticeBox: { backgroundColor: ws.successSurface, borderRadius: ws.radiusMd, paddingHorizontal: 14, paddingVertical: 10, marginBottom: 14 },
  noticeText: { color: ws.success, fontSize: 13 },
  label: { color: ws.navy300, fontSize: 12, fontWeight: "600", marginTop: 12, marginBottom: 6 },
  input: { height: 46, borderRadius: ws.radiusMd, borderWidth: 1, borderColor: "rgba(13,33,56,0.22)", backgroundColor: "rgba(255,255,255,0.35)", paddingHorizontal: 14, color: ws.ink, fontSize: 16 },
  ventureGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  venture: { borderRadius: ws.radiusFull, borderWidth: 1, borderColor: ws.glassBorder, paddingHorizontal: 14, paddingVertical: 8, backgroundColor: "rgba(255,255,255,0.35)" },
  ventureActive: { backgroundColor: ws.gold500, borderColor: ws.gold500 },
  ventureText: { color: ws.ink, fontSize: 12, fontWeight: "600" },
  primaryBtn: { height: 48, borderRadius: ws.radiusFull, backgroundColor: ws.gold500, alignItems: "center", justifyContent: "center", marginTop: 22 },
  primaryText: { color: ws.onGold, fontSize: 15, fontWeight: "700" },
  forgotRow: { alignSelf: "flex-end", marginTop: 10 },
  toggleRow: { flexDirection: "row", justifyContent: "center", gap: 6, marginTop: 18, flexWrap: "wrap" },
  toggleText: { color: ws.inkMuted, fontSize: 13 },
  toggleLink: { color: ws.gold300, fontSize: 13, fontWeight: "700" },
});
