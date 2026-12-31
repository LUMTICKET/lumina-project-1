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

export function useWorkspaceSession() {
  const [state, setState] = useState<SessionState>("checking");
  const [token, setToken] = useState("");
  const [user, setUser] = useState<AuthUser | null>(null);
  const [role, setRole] = useState<WorkspaceRole>("organizer");
  const [profile, setProfile] = useState<BusinessProfile | null | undefined>(undefined);
  const [profileError, setProfileError] = useState("");
  const [authError, setAuthError] = useState("");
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
      // A business account must keep an active type. Never fall back to Events.
      if (me?.isInBusiness && !isWorkspaceRole(resolveRole(me))) {
        await clearAuthSession();
        setToken("");
        setUser(null);
        setProfile(null);
        setState("signed-out");
        const message =
          "Your business type is inactive. You cannot sign in with this account. Contact Lumticket support.";
        setAuthError(message);
        throw new ApiError(message, 403);
      }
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
      if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
        await clearAuthSession();
        if (error.status === 403) {
          setAuthError(
            error.message ||
              "Your business type is inactive. You cannot sign in with this account. Contact Lumticket support.",
          );
        }
        setState("signed-out");
        return;
      }
    }
    const settled = await settleBusinessType(session.token, me);
    if (settled?.isInBusiness && !isWorkspaceRole(resolveRole(settled))) {
      await clearAuthSession();
      setToken("");
      setUser(null);
      setProfile(null);
      const message =
        "Your business type is inactive. You cannot sign in with this account. Contact Lumticket support.";
      setAuthError(message);
      setState("signed-out");
      return;
    }
    setUser(settled);
    const nextRole = await adoptRole(settled, await getStoredRole());
    // Profile first, so a registered business never flashes the onboarding.
    if (nextRole !== "staff") await loadProfile(session.token);
    else setProfile(null);
    setState("ready");
  }, [adoptRole, loadProfile, settleBusinessType]);

  useEffect(() => {
    void boot();
  }, [boot]);

  /** Returns the 2FA challenge when the account needs an emailed code. */
  const signIn = useCallback(
    async (email: string, password: string): Promise<TwoFactorChallenge | void> => {
      setAuthError("");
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
      setAuthError("");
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
      setAuthError("");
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
      setAuthError("");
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

  const signOut = useCallback(async () => {
    const session = await getAuthSession();
    if (session?.token) await logoutSession(session.token);
    await clearAuthSession();
    setUser(null);
    setProfile(null);
    setToken("");
    setAuthError("");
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
    authError,
    busy,
    signIn,
    verifyTwoFactor,
    resendCode,
    signUp,
    signInWithGoogle,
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
