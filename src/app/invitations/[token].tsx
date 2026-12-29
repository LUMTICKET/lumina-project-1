import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, TextInput, View } from "react-native";
import { Text } from "../../components/workspace/AppText";
import { BrandLockup } from "../../components/workspace/BrandLockup";
import { ws } from "../../components/workspace/theme";
import { useWorkspaceSessionContext } from "../../hooks/WorkspaceSessionContext";
import { saveAuthSession, saveAuthUser } from "../../lib/api";
import { acceptInvitation, getInvitation, LEVEL_LABEL, type InvitationPreview } from "../../lib/invitations";

export default function AcceptInvitation() {
  const { token } = useLocalSearchParams<{ token: string }>();
  const router = useRouter();
  const session = useWorkspaceSessionContext();
  const [invite, setInvite] = useState<InvitationPreview | null>(null);
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    getInvitation(String(token))
      .then((result) => {
        setInvite(result);
        setName(result.name);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Could not open this invitation."));
  }, [token]);

  const signedInEmail = session.state === "ready" ? (session.user?.email ?? "") : "";
  const rightAccount = signedInEmail.toLowerCase() === invite?.email.toLowerCase();

  async function accept(withPassword: boolean) {
    setError("");
    if (withPassword && password !== confirm) {
      setError("The two passwords don't match.");
      return;
    }
    setBusy(true);
    try {
      const result = await acceptInvitation(String(token), withPassword ? { name, password } : {});
      if (withPassword) {
        await saveAuthSession({
          token: result.token,
          refreshToken: result.refreshToken,
          sessionId: result.sessionId,
          expiresAt: result.expiresAt,
          refreshExpiresAt: result.refreshExpiresAt,
        });
        if (result.user) await saveAuthUser(result.user);
      }
      await session.restart();
      router.replace("/");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not accept the invitation.");
    } finally {
      setBusy(false);
    }
  }

  const button = (label: string, onPress: () => void) => (
    <Pressable onPress={onPress} disabled={busy} style={[styles.button, busy && { opacity: 0.6 }]}>
      {busy ? <ActivityIndicator color={ws.navy950} /> : <Text style={styles.buttonText}>{label}</Text>}
    </Pressable>
  );
  const field = (label: string, value: string, onChange: (text: string) => void, secure = false) => (
    <View style={{ gap: 6 }}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChange}
        secureTextEntry={secure}
        accessibilityLabel={label}
        style={styles.input}
      />
    </View>
  );

  return (
    <ScrollView style={{ backgroundColor: ws.canvas }} contentContainerStyle={styles.page}>
      <View style={styles.card}>
        <BrandLockup showMark={false} fontSize={22} />
        {invite ? (
          <>
            <Text style={styles.title}>Join {invite.businessName}</Text>
            <Text style={styles.body}>
              {invite.email} · {LEVEL_LABEL[invite.role] ?? invite.role}
            </Text>
            {session.state === "checking" ? (
              <ActivityIndicator color={ws.gold400} />
            ) : signedInEmail && rightAccount ? (
              button("Accept invitation", () => accept(false))
            ) : signedInEmail ? (
              <>
                <Text style={styles.body}>
                  You're signed in as {signedInEmail}. Sign out to use this invitation.
                </Text>
                {button("Sign out", () => void session.signOut())}
              </>
            ) : invite.hasAccount ? (
              <>
                <Text style={styles.body}>
                  You already have an account. Sign in, then open the link in your email again.
                </Text>
                {button("Go to sign in", () => router.replace("/"))}
              </>
            ) : (
              <>
                {field("Your name", name, setName)}
                {field("Choose a password", password, setPassword, true)}
                {field("Repeat the password", confirm, setConfirm, true)}
                {button("Create password and join", () => accept(true))}
              </>
            )}
          </>
        ) : !error ? (
          <ActivityIndicator color={ws.gold400} />
        ) : null}
        {error ? <Text style={styles.error}>{error}</Text> : null}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { flexGrow: 1, alignItems: "center", justifyContent: "center", padding: 16 },
  card: { width: "100%", maxWidth: 420, backgroundColor: "#ffffff", borderRadius: 16, padding: 24, gap: 14 },
  title: { color: ws.ink, fontSize: 22, fontWeight: "600" },
  body: { color: ws.inkMuted, fontSize: 13 },
  label: { color: ws.ink, fontSize: 12, fontWeight: "600" },
  input: { minHeight: 44, borderWidth: 1, borderColor: "#d5dbe6", borderRadius: 10, paddingHorizontal: 12, color: ws.ink },
  button: { minHeight: 46, borderRadius: 23, backgroundColor: ws.gold500, alignItems: "center", justifyContent: "center" },
  buttonText: { color: ws.ink, fontSize: 14, fontWeight: "600" },
  error: { color: ws.error, fontSize: 13 },
});
