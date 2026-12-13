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
const payments: NavItem = { slug: "payments", label: "Settings" };

export const WORKSPACE_NAV: Record<WorkspaceRole, NavGroup[]> = {
  "bus-operator": [
    { label: "Workspace", items: [{ slug: "", label: "Home" }] },
    {
      label: "Operations",
      items: [
        { slug: "fleet", label: "Fleet" },
        { slug: "schedules", label: "Trips & schedules" },
        { slug: "bookings", label: "Bookings & manifests" },
        { slug: "departures", label: "Departures & boarding" },
        { slug: "staff", label: "Drivers & conductors" },
      ],
    },
    {
      label: "Transport setup",
      items: [
        { slug: "routes", label: "Routes" },
        { slug: "seats", label: "Seat layouts" },
        { slug: "terminals", label: "Terminals & branches" },
      ],
    },
    {
      label: "Financial",
      items: [
        { slug: "revenue", label: "Revenue & reconciliation" },
        { slug: "payments", label: "Payment settings" },
      ],
    },
    {
      label: "Business",
      items: [
        team,
        { slug: "access", label: "Roles & permissions" },
        { slug: "audit", label: "Audit log" },
      ],
    },
    {
      label: "Intelligence",
      items: [
        { slug: "maintenance", label: "Maintenance & fuel" },
        { slug: "analytics", label: "Business analytics" },
        { slug: "notifications", label: "Notifications" },
      ],
    },
  ],
  courier: [
    { label: "Workspace", items: [{ slug: "", label: "Overview" }] },
    {
      label: "Operations",
      items: [
        { slug: "parcels", label: "Parcel queue" },
        { slug: "dispatch", label: "Couriers & dispatch" },
        { slug: "scanning", label: "Delivery scanning" },
        { slug: "compliance", label: "Compliance" },
      ],
    },
    { label: "Business", items: [finance, team, audit, payments] },
  ],
  organizer: [
    { label: "Workspace", items: [{ slug: "", label: "Overview" }] },
    {
      label: "Events",
      items: [
        { slug: "events", label: "My events" },
        { slug: "events/new", label: "Create event" },
        { slug: "scanning", label: "Entry scanning" },
        { slug: "reports", label: "Sales & attendance" },
      ],
    },
    { label: "Business", items: [{ slug: "orders", label: "Orders" }, finance, team, audit, payments] },
  ],
  agent: [
    { label: "Workspace", items: [{ slug: "", label: "Today's till" }] },
    {
      label: "Point of sale",
      items: [
        { slug: "sell", label: "Sell & register" },
        { slug: "transactions", label: "Transactions" },
        { slug: "reconciliation", label: "End of day" },
      ],
    },
    { label: "Business", items: [team, audit] },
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
  "bus-operator": { slug: "schedules", label: "Add a trip" },
  courier: { slug: "parcels", label: "Open parcel queue" },
  organizer: { slug: "events/new", label: "Create event" },
  agent: { slug: "sell", label: "New sale" },
  staff: { slug: "kyc", label: "Review KYC" },
};

/** The four sections pinned to the mobile bottom bar per role. */
export const MOBILE_TABS: Record<WorkspaceRole, string[]> = {
  "bus-operator": ["", "fleet", "schedules", "bookings"],
  courier: ["", "parcels", "dispatch", "scanning"],
  organizer: ["", "events", "scanning", "reports"],
  agent: ["", "sell", "transactions", "reconciliation"],
  staff: ["", "kyc", "operators", "support"],
};

export const SHORT_LABEL: Record<string, string> = {
  "": "Home",
  transport: "Fleet",
  fleet: "Fleet",
  routes: "Routes",
  schedules: "Trips",
  seats: "Seats",
  departures: "Boarding",
  staff: "Crew",
  terminals: "Terminals",
  revenue: "Revenue",
  maintenance: "Maintenance",
  analytics: "Analytics",
  notifications: "Alerts",
  access: "Access",
  trips: "Trips",
  bookings: "Bookings",
  scanning: "Scan",
  parcels: "Parcels",
  dispatch: "Dispatch",
  events: "Events",
  reports: "Reports",
  orders: "Orders",
  sell: "Sell",
  transactions: "Sales",
  reconciliation: "Day end",
  kyc: "KYC",
  operators: "Operators",
  support: "Support",
  payments: "Settings",
};

export function workspaceHasPage(role: WorkspaceRole, slug: string) {
  return WORKSPACE_NAV[role].some((group) => group.items.some((item) => item.slug === slug));
}

export function workspaceTitle(role: WorkspaceRole) {
  return ROLES[role].workspace;
}
