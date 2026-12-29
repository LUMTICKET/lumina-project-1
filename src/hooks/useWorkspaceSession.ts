import { useCallback, useEffect, useState } from "react";
import {
  ApiError,
  clearAuthSession,
  decodeJwtPayload,
  getAuthSession,
  getBusinessProfile,
  getCurrentUser,
  googleAuth as apiGoogleAuth,
  isTwoFactorChallenge,
  login as apiLogin,
  logoutSession,
  resendTwoFactor,
  signup as apiSignup,
  verifyTwoFactor as apiVerifyTwoFactor,
  type AuthUser,
  type BusinessProfile,
  type SessionPayload,
  type TwoFactorChallenge,
} from "../lib/api";
import {
  getStoredRole,
  isWorkspaceRole,
  resolveRole,
  saveRole,
  type AccountRole,
  type WorkspaceRole,
} from "../lib/roles";

export type SessionState = "checking" | "signed-out" | "ready";

/** The business type a new account picks at sign-up (same slugs the API seeds). */
export const SIGNUP_VENTURES: { slug: string; label: string }[] = [
  { slug: "event-organizer", label: "Event organizer" },
  { slug: "bus-operator", label: "Bus operator" },
  { slug: "flight-operator", label: "Flight operator" },
  { slug: "tour-operator", label: "Tour operator" },
];

export function useWorkspaceSession() {
  const [state, setState] = useState<SessionState>("checking");
  const [token, setToken] = useState("");
  const [user, setUser] = useState<AuthUser | null>(null);
  const [role, setRole] = useState<WorkspaceRole>("organizer");
  const [profile, setProfile] = useState<BusinessProfile | null | undefined>(undefined);
  const [profileError, setProfileError] = useState("");
  const [busy, setBusy] = useState(false);

  const loadProfile = useCallback(async (bearer: string) => {
    try {
      setProfileError("");
      const loaded = await getBusinessProfile(bearer);
      setProfile(loaded);
    } catch (error) {
      setProfileError(error instanceof Error ? error.message : "Could not load your business profile.");
      setProfile(undefined);
    }
  }, []);

  const adoptRole = useCallback(async (me: AuthUser | null, stored: AccountRole | null) => {
    const resolved = resolveRole(me);
    const next: WorkspaceRole = isWorkspaceRole(resolved)
      ? resolved
      : isWorkspaceRole(stored)
        ? stored
        : "organizer";
    setRole(next);
    await saveRole(next);
    return next;
  }, []);

  /** Store a session payload and open the workspace (login, signup and Google). */
  const adoptSession = useCallback(
    async (payload: SessionPayload) => {
      const bearer = payload.token;
      const me = payload.user ?? (await getCurrentUser(bearer)) ?? null;
      setToken(bearer);
      setUser(me);
      const nextRole = await adoptRole(me, await getStoredRole());
      if (nextRole !== "staff") await loadProfile(bearer);
      else setProfile(null);
      setState("ready");
    },
    [adoptRole, loadProfile],
  );

  const boot = useCallback(async () => {
    setState("checking");
    const session = await getAuthSession();
    if (!session?.token) {
      setState("signed-out");
      return;
    }
    setToken(session.token);
    let me: AuthUser | null = null;
    try {
      me = await getCurrentUser(session.token);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        await clearAuthSession();
        setState("signed-out");
        return;
      }
    }
    setUser(me);
    const nextRole = await adoptRole(me, await getStoredRole());
    setState("ready");
    if (nextRole !== "staff") await loadProfile(session.token);
    else setProfile(null);
  }, [adoptRole, loadProfile]);

  useEffect(() => {
    void boot();
  }, [boot]);

  /** Returns the 2FA challenge when the account needs an emailed code. */
  const signIn = useCallback(
    async (email: string, password: string): Promise<TwoFactorChallenge | void> => {
      setBusy(true);
      try {
        const result = await apiLogin(email, password);
        if (isTwoFactorChallenge(result)) return result;
        await adoptSession(result);
      } finally {
        setBusy(false);
      }
    },
    [adoptSession],
  );

  const verifyTwoFactor = useCallback(
    async (challengeToken: string, code: string) => {
      setBusy(true);
      try {
        await adoptSession(await apiVerifyTwoFactor(challengeToken, code));
      } finally {
        setBusy(false);
      }
    },
    [adoptSession],
  );

  const resendCode = useCallback((challengeToken: string) => resendTwoFactor(challengeToken), []);

  const signUp = useCallback(
    async (email: string, password: string, name: string, businessType?: string) => {
      setBusy(true);
      try {
        await adoptSession(await apiSignup(email, password, name, businessType));
      } finally {
        setBusy(false);
      }
    },
    [adoptSession],
  );

  /** Google sign-in posts the id token to /api/auth/google, like the web app. */
  const signInWithGoogle = useCallback(
    async (idToken: string, businessType?: string) => {
      setBusy(true);
      try {
        const profile = decodeJwtPayload(idToken) as {
          email?: string;
          name?: string;
          given_name?: string;
          picture?: string;
        };
        if (!profile.email) throw new Error("No email found in Google account.");
        await adoptSession(
          await apiGoogleAuth(
            idToken,
            profile.email,
            profile.name || profile.given_name || "",
            profile.picture || "",
            businessType,
          ),
        );
      } finally {
        setBusy(false);
      }
    },
    [adoptSession],
  );

  const signOut = useCallback(async () => {
    const session = await getAuthSession();
    if (session?.token) await logoutSession(session.token);
    await clearAuthSession();
    setUser(null);
    setProfile(null);
    setToken("");
    setState("signed-out");
  }, []);

  const refresh = useCallback(async () => {
    const session = await getAuthSession();
    if (!session?.token) return;
    try {
      const me = await getCurrentUser(session.token);
      setUser(me);
      await adoptRole(me, await getStoredRole());
    } catch {
      // Keep the cached user; the data panels report their own errors.
    }
    await loadProfile(session.token);
  }, [adoptRole, loadProfile]);

  return {
    state,
    token,
    user,
    role,
    profile,
    profileError,
    busy,
    signIn,
    verifyTwoFactor,
    resendCode,
    signUp,
    signInWithGoogle,
    signOut,
    refresh,
    reloadProfile: async () => {
      const session = await getAuthSession();
      if (!session?.token) return;
      try {
        const me = await getCurrentUser(session.token);
        setUser(me);
        await adoptRole(me, await getStoredRole());
      } catch {
        // Keep the cached user; the profile still reloads below.
      }
      await loadProfile(session.token);
    },
  };
}

export type WorkspaceSession = ReturnType<typeof useWorkspaceSession>;
