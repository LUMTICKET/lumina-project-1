import {
  ApiError,
  clearAuthSession,
  decodeJwtPayload as decodePayload,
  getAuthSession,
  getCurrentUser,
  googleAuth as apiGoogleAuth,
  login as apiLogin,
  logoutSession,
  saveAuthSession,
  signup as apiSignup,
  type AuthUser,
  type SessionPayload,
} from "../lib/api";

/** Adapter over the shared API client so older screens keep the same imports. */
export type User = AuthUser;

export interface AuthResponse {
  token: string;
  user: User;
}

export async function saveToken(token: string) {
  const session = await getAuthSession();
  await saveAuthSession({
    token,
    refreshToken: session?.refreshToken ?? "",
    sessionId: session?.sessionId,
    expiresAt: session?.expiresAt,
    refreshExpiresAt: session?.refreshExpiresAt,
  });
}

export async function getToken(): Promise<string | null> {
  const session = await getAuthSession();
  return session?.token ?? null;
}

export async function removeToken() {
  await clearAuthSession();
}

function toResponse(payload: SessionPayload): AuthResponse {
  if (!payload.user) throw new Error("The API did not return an account.");
  return { token: payload.token, user: payload.user };
}

export async function signup(
  email: string,
  password: string,
  name: string,
): Promise<AuthResponse> {
  return toResponse(await apiSignup(email, password, name));
}

export async function login(email: string, password: string): Promise<AuthResponse> {
  return toResponse(await apiLogin(email, password));
}

export async function googleAuth(
  idToken: string,
  email: string,
  name?: string,
  avatar?: string,
): Promise<AuthResponse> {
  return toResponse(await apiGoogleAuth(idToken, email, name ?? "", avatar ?? ""));
}

/** Call /api/auth/me to get the currently logged-in user. */
export async function getMe(): Promise<User | null> {
  const token = await getToken();
  if (!token) return null;
  try {
    return await getCurrentUser(token);
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) await removeToken();
    return null;
  }
}

export async function logout() {
  const token = await getToken();
  if (token) await logoutSession(token);
  await removeToken();
}

export function decodeJwtPayload(token: string): Record<string, any> {
  return decodePayload(token);
}
