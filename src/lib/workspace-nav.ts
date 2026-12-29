import { ROLES, type WorkspaceRole } from "./roles";

export type { WorkspaceRole } from "./roles";

export interface NavItem {
  /** Section id; "" is the landing page. */
  slug: string;
  label: string;
}

export interface NavGroup {
  label: string;
  items: NavItem[];
}

const team: NavItem = { slug: "team", label: "Team" };
const audit: NavItem = { slug: "audit", label: "Audit log" };
const finance: NavItem = { slug: "finance", label: "Finance & settlements" };
const payments: NavItem = { slug: "payments", label: "Payments" };
const commission: NavItem = { slug: "commission", label: "Commission" };
const profile: NavItem = { slug: "profile", label: "Business profile" };

/** Business money pages shown in the sidebar, as in the Lumticket provider design. */
const money: NavItem[] = [payments, commission];

export const WORKSPACE_NAV: Record<WorkspaceRole, NavGroup[]> = {
  "bus-operator": [
    { label: "Workspace", items: [{ slug: "", label: "Overview" }, profile] },
    {
      label: "Operations",
      items: [
        { slug: "schedules", label: "Schedules & fleet" },
        { slug: "bookings", label: "Bookings" },
        { slug: "dispatch", label: "Dispatch & drivers" },
        { slug: "scanning", label: "Ticket scanning" },
        { slug: "compliance", label: "Compliance" },
      ],
    },
    {
      label: "Published trips",
      items: [
        { slug: "trips", label: "My trips" },
        { slug: "trips/new", label: "Publish a trip" },
      ],
    },
    { label: "Business", items: [finance, ...money, team, audit] },
  ],
  courier: [
    { label: "Workspace", items: [{ slug: "", label: "Overview" }, profile] },
    {
      label: "Operations",
      items: [
        { slug: "parcels", label: "Parcel queue" },
        { slug: "dispatch", label: "Couriers & dispatch" },
        { slug: "scanning", label: "Delivery scanning" },
        { slug: "compliance", label: "Compliance" },
      ],
    },
    { label: "Business", items: [finance, ...money, team, audit] },
  ],
  organizer: [
    { label: "Workspace", items: [{ slug: "", label: "Overview" }, profile] },
    {
      label: "Events",
      items: [
        { slug: "events", label: "My events" },
        { slug: "events/new", label: "Create event" },
        { slug: "scanning", label: "Entry scanning" },
        { slug: "reports", label: "Sales & attendance" },
      ],
    },
    { label: "Business", items: [finance, ...money, team, audit] },
  ],
  agent: [
    { label: "Workspace", items: [{ slug: "", label: "Today's till" }, profile] },
    {
      label: "Point of sale",
      items: [
        { slug: "sell", label: "Sell & register" },
        { slug: "transactions", label: "Transactions" },
        { slug: "reconciliation", label: "End of day" },
      ],
    },
    { label: "Business", items: [...money, team, audit] },
  ],
  staff: [
    {
      label: "System administration",
      items: [
        { slug: "", label: "Overview" },
        { slug: "kyc", label: "KYC review" },
        { slug: "operators", label: "Operators & agents" },
        { slug: "commission", label: "Commission & settlement" },
        { slug: "roles", label: "Roles & permissions" },
        { slug: "reconciliation", label: "Payment reconciliation" },
        { slug: "audit", label: "Platform audit log" },
      ],
    },
    { label: "Support", items: [{ slug: "support", label: "Support console" }] },
  ],
};

export const PRIMARY_ACTION: Record<WorkspaceRole, { slug: string; label: string }> = {
  "bus-operator": { slug: "trips/new", label: "Publish a trip" },
  courier: { slug: "parcels", label: "Open parcel queue" },
  organizer: { slug: "events/new", label: "Create event" },
  agent: { slug: "sell", label: "New sale" },
  staff: { slug: "kyc", label: "Review KYC" },
};

/** The four sections pinned to the mobile bottom bar per role. */
export const MOBILE_TABS: Record<WorkspaceRole, string[]> = {
  "bus-operator": ["", "trips", "bookings", "scanning"],
  courier: ["", "parcels", "dispatch", "scanning"],
  organizer: ["", "events", "scanning", "reports"],
  agent: ["", "sell", "transactions", "reconciliation"],
  staff: ["", "kyc", "operators", "support"],
};

export const SHORT_LABEL: Record<string, string> = {
  "": "Home",
  trips: "Trips",
  bookings: "Bookings",
  scanning: "Scan",
  parcels: "Parcels",
  dispatch: "Dispatch",
  events: "Events",
  reports: "Reports",
  sell: "Sell",
  transactions: "Sales",
  reconciliation: "Day end",
  payments: "Payments",
  commission: "Commission",
  kyc: "KYC",
  operators: "Operators",
  support: "Support",
};

export function workspaceHasPage(role: WorkspaceRole, slug: string) {
  return WORKSPACE_NAV[role].some((group) => group.items.some((item) => item.slug === slug));
}

export function workspaceTitle(role: WorkspaceRole) {
  return ROLES[role].workspace;
}
