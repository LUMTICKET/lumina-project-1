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
  saveAuthUser,
  setBusinessType as apiSetBusinessType,
  signup as apiSignup,
  verifyTwoFactor as apiVerifyTwoFactor,
  type AuthUser,
  type BusinessProfile,
  type SessionPayload,
  type TwoFactorChallenge,
} from "../lib/api";
import {
  businessTypeFromServer,
  getStoredBusinessType,
  getStoredRole,
  isWorkspaceRole,
  resolveRole,
  saveRole,
  saveStoredBusinessType,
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

  /**
   * A returning account keeps its business type. If the login answer has no
   * business type but this device saved one for the same email, send it to the
   * server instead of showing the picker again.
   */
  const settleBusinessType = useCallback(
    async (bearer: string, me: AuthUser | null): Promise<AuthUser | null> => {
      if (!me || businessTypeFromServer(me) || me.isInBusiness) return me;
      const stored = await getStoredBusinessType(me.email);
      if (!stored) return me;
      try {
        const updated = await apiSetBusinessType(bearer, stored);
        if (!updated) return me;
        await saveAuthUser(updated);
        return updated;
      } catch {
        // Keep the picker as the fallback.
        return me;
      }
    },
    [],
  );

  /** Store a session payload and open the workspace (login, signup and Google). */
  const adoptSession = useCallback(
    async (payload: SessionPayload) => {
      const bearer = payload.token;
      const me = await settleBusinessType(
        bearer,
        payload.user ?? (await getCurrentUser(bearer)) ?? null,
      );
      setToken(bearer);
      setUser(me);
      const nextRole = await adoptRole(me, await getStoredRole());
      if (nextRole !== "staff") await loadProfile(bearer);
      else setProfile(null);
      setState("ready");
    },
    [adoptRole, loadProfile, settleBusinessType],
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
    const settled = await settleBusinessType(session.token, me);
    setUser(settled);
    const nextRole = await adoptRole(settled, await getStoredRole());
    setState("ready");
    if (nextRole !== "staff") await loadProfile(session.token);
    else setProfile(null);
  }, [adoptRole, loadProfile, settleBusinessType]);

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

  /** Creates the account; the API emails a code, so this returns the challenge. */
  const signUp = useCallback(
    async (email: string, password: string, name: string): Promise<TwoFactorChallenge | void> => {
      setBusy(true);
      try {
        const result = await apiSignup(email, password, name);
        if (isTwoFactorChallenge(result)) return result;
        await adoptSession(result);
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

  /**
   * Saves the business type picked on the business type page, then adopts the
   * role and profile that go with it. The workspace opens afterwards.
   */
  const chooseBusinessType = useCallback(
    async (slug: string) => {
      const session = await getAuthSession();
      if (!session?.token) throw new Error("Please sign in again.");
      setBusy(true);
      try {
        const updated = await apiSetBusinessType(session.token, slug);
        if (!updated) throw new Error("The server did not save your business type. Try again.");
        await saveAuthUser(updated);
        await saveStoredBusinessType(updated.email, slug);
        setUser(updated);
        const nextRole = await adoptRole(updated, await getStoredRole());
        if (nextRole !== "staff") await loadProfile(session.token);
      } finally {
        setBusy(false);
      }
    },
    [adoptRole, loadProfile],
  );

  /**
   * Only an account that has no business type AND no business yet must pick
   * one. Returning accounts keep the type they picked before.
   */
  const needsBusinessType =
    state === "ready" && !!user && !businessTypeFromServer(user) && !user.isInBusiness;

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
      const settled = await settleBusinessType(session.token, me);
      setUser(settled);
    } catch {
      // Keep the cached user; the data panels report their own errors.
    }
    await loadProfile(session.token);
  }, [loadProfile, settleBusinessType]);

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
    needsBusinessType,
    chooseBusinessType,
    signOut,
    refresh,
    /** Re-reads the stored session, after an invitation is accepted. */
    restart: boot,
    reloadProfile: async () => {
      const session = await getAuthSession();
      if (session?.token) await loadProfile(session.token);
    },
  };
}

export type WorkspaceSession = ReturnType<typeof useWorkspaceSession>;
