import { listingWords } from "./listing-words";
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

/** Flight and tour businesses: the same pages as events, under their own names. */
function listingNav(role: WorkspaceRole, group: string): NavGroup[] {
  const words = listingWords(role);
  return [
    { label: "Workspace", items: [{ slug: "", label: "Overview" }, profile] },
    {
      label: group,
      items: [
        { slug: "events", label: words.myTab },
        { slug: "events/new", label: words.createTab },
        { slug: "orders", label: words.ordersTab },
        { slug: "scanning", label: words.scanTitle },
        { slug: "attendance", label: words.attendanceTitle },
      ],
    },
    { label: "Business", items: [finance, ...money, team, audit] },
  ];
}

export const WORKSPACE_NAV: Record<WorkspaceRole, NavGroup[]> = {
  "bus-operator": [
    { label: "Workspace", items: [{ slug: "", label: "Overview" }, profile] },
    {
      label: "Operations",
      items: [
        { slug: "fleet", label: "Fleet" },
        { slug: "schedules", label: "Trips & schedules" },
        { slug: "bookings", label: "Bookings & manifests" },
        { slug: "departures", label: "Departures & boarding" },
        { slug: "scanning", label: "Ticket scanning" },
        { slug: "staff", label: "Drivers & conductors" },
        { slug: "compliance", label: "Compliance" },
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
      label: "Published trips",
      items: [
        { slug: "trips", label: "My trips" },
        { slug: "trips/new", label: "Publish a trip" },
      ],
    },
    {
      label: "Financial",
      items: [{ slug: "revenue", label: "Revenue & reconciliation" }, finance, ...money],
    },
    {
      label: "Business",
      items: [team, audit],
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
    { label: "Workspace", items: [{ slug: "", label: "Overview" }, profile] },
    {
      label: "Deliveries",
      items: [
        { slug: "parcel-services", label: "Parcel services" },
        { slug: "parcels", label: "Parcels" },
        { slug: "dispatch", label: "Riders" },
        { slug: "scanning", label: "Handover scanning" },
        { slug: "compliance", label: "Licences & insurance" },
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
        { slug: "orders", label: "Orders" },
        { slug: "attendance", label: "Attendance" },
        { slug: "reports", label: "Sales & attendance" },
      ],
    },
    { label: "Business", items: [finance, ...money, team, audit] },
  ],
  "flight-operator": [
    { label: "Workspace", items: [{ slug: "", label: "Overview" }, profile] },
    {
      label: "Operations",
      items: [
        { slug: "fleet", label: "Aircraft" },
        { slug: "schedules", label: "Flights & schedules" },
        { slug: "bookings", label: "Bookings & manifests" },
        { slug: "departures", label: "Departures & boarding" },
        { slug: "scanning", label: "Boarding scan" },
        { slug: "compliance", label: "Compliance" },
      ],
    },
    {
      label: "Flight setup",
      items: [
        { slug: "routes", label: "Flight routes" },
        { slug: "seats", label: "Seat layouts" },
        { slug: "terminals", label: "Airports & terminals" },
      ],
    },
    {
      label: "Published flights",
      items: [
        { slug: "flights", label: "My flights" },
        { slug: "flights/new", label: "Add flight" },
      ],
    },
    {
      label: "Financial",
      items: [finance, ...money],
    },
    { label: "Business", items: [team, audit] },
    {
      label: "Intelligence",
      items: [
        { slug: "analytics", label: "Business analytics" },
        { slug: "notifications", label: "Notifications" },
      ],
    },
  ],
  "tour-operator": listingNav("tour-operator", "Tours"),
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
        { slug: "flights-admin", label: "Flights & schedules" },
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
  courier: { slug: "parcel-services", label: "Publish a parcel service" },
  organizer: { slug: "events/new", label: "Create event" },
  "flight-operator": { slug: "flights/new", label: "Add flight" },
  "tour-operator": { slug: "events/new", label: "Add tour" },
  agent: { slug: "sell", label: "New sale" },
  staff: { slug: "kyc", label: "Review KYC" },
};

/** The four sections pinned to the mobile bottom bar per role. */
export const MOBILE_TABS: Record<WorkspaceRole, string[]> = {
  "bus-operator": ["", "schedules", "scanning", "bookings"],
  courier: ["", "parcels", "dispatch", "scanning"],
  organizer: ["", "events", "scanning", "attendance"],
  "flight-operator": ["", "fleet", "schedules", "bookings"],
  "tour-operator": ["", "events", "orders", "scanning"],
  agent: ["", "sell", "transactions", "reconciliation"],
  staff: ["", "kyc", "operators", "support"],
};

export const SHORT_LABEL: Record<string, string> = {
  "": "Home",
  profile: "Profile",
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
  flights: "Flights",
  "flights-admin": "Flights",
  "flights/new": "Add flight",
  "parcel-services": "Parcel services",
  dispatch: "Dispatch",
  events: "Events",
  reports: "Attendance",
  attendance: "Attendance",
  orders: "Orders",
  sell: "Sell",
  transactions: "Sales",
  reconciliation: "Day end",
  kyc: "KYC",
  operators: "Operators",
  support: "Support",
  payments: "Payments",
  commission: "Commission",
  finance: "Finance",
  team: "Team",
};

export function workspaceHasPage(role: WorkspaceRole, slug: string) {
  return WORKSPACE_NAV[role].some((group) => group.items.some((item) => item.slug === slug));
}

export function workspaceTitle(role: WorkspaceRole) {
  return ROLES[role].workspace;
}
