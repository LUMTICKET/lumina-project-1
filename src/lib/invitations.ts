import { apiRequest, type SessionPayload } from "./api";

export interface InvitationPreview {
  email: string;
  name: string;
  role: "viewer" | "operator" | "admin";
  businessName: string;
  hasAccount: boolean;
}

export const LEVEL_LABEL: Record<string, string> = { viewer: "Viewer", operator: "Editor", admin: "Full access" };

/** Tabs that only the owner gets. The API refuses them for team members too. */
export const OWNER_ONLY_TABS = ["", "team", "access", "payments", "commission", "profile"];

const path = (token: string) => `/api/team/invitations/${encodeURIComponent(token)}`;

export const getInvitation = (token: string) => apiRequest<InvitationPreview>(path(token));

/** With a password this creates the account; without one, the signed-in account joins. */
export const acceptInvitation = (token: string, body: { password?: string; name?: string } = {}) =>
  apiRequest<SessionPayload>(path(token), { method: "POST", body: JSON.stringify(body) });

export const resendInvitation = (id: number | string) =>
  apiRequest<{ emailSent: boolean }>("/api/team/invitations", {
    method: "POST",
    body: JSON.stringify({ resendId: id }),
  });

export const removeInvitation = (id: number | string) =>
  apiRequest<unknown>(`/api/team/invitations?id=${encodeURIComponent(String(id))}`, { method: "DELETE" });

/** Owners open everything. Team members get Overview plus the tabs ticked for them. */
export function canOpen(user: { isTeamMember?: unknown; permissions?: string[] } | null | undefined, slug: string) {
  if (!user?.isTeamMember || slug === "") return true;
  return !OWNER_ONLY_TABS.includes(slug) && Boolean(user.permissions?.includes(slug));
}
