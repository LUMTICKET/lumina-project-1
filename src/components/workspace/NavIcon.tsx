import type { ReactNode } from "react";
import Svg, { Circle, Path, Rect } from "react-native-svg";

/**
 * Small line icons for workspace navigation, keyed by section id.
 * Paths are the same ones the web dashboard uses. Every slug used in
 * WORKSPACE_NAV has its own icon here.
 */
const PATHS: Record<string, ReactNode> = {
  "": (
    <>
      <Rect x={4} y={4} width={7} height={7} rx={1.5} />
      <Rect x={13} y={4} width={7} height={7} rx={1.5} />
      <Rect x={4} y={13} width={7} height={7} rx={1.5} />
      <Rect x={13} y={13} width={7} height={7} rx={1.5} />
    </>
  ),
  profile: (
    <>
      <Path d="M4 20V8l8-4 8 4v12" />
      <Path d="M9 20v-5h6v5M9 11h.01M15 11h.01" />
    </>
  ),
  schedules: (
    <>
      <Rect x={4} y={5} width={16} height={15} rx={2.5} />
      <Path d="M4 10h16M8 3v4M16 3v4" />
    </>
  ),
  transport: (
    <>
      <Path d="M4 17V7a2 2 0 012-2h9l5 5v7" />
      <Path d="M4 12h12M15 5v5h5" />
      <Circle cx={8} cy={19} r={1.6} />
      <Circle cx={17} cy={19} r={1.6} />
    </>
  ),
  fleet: (
    <>
      <Rect x={3} y={5} width={18} height={12} rx={2.5} />
      <Path d="M3 11h18M8 5v6M16 5v6" />
      <Circle cx={7.5} cy={19.5} r={1.4} />
      <Circle cx={16.5} cy={19.5} r={1.4} />
    </>
  ),
  routes: (
    <>
      <Circle cx={6} cy={18} r={2.2} />
      <Circle cx={18} cy={6} r={2.2} />
      <Path d="M8 18h6a4 4 0 000-8H9a4 4 0 010-8h1" strokeDasharray="2.5 2.5" />
    </>
  ),
  seats: (
    <>
      <Path d="M7 4v10a2 2 0 002 2h6" />
      <Path d="M7 16h9a2 2 0 002-2V9" />
      <Path d="M4 20h9" />
    </>
  ),
  departures: (
    <>
      <Path d="M4 19h16M6 19V9l6-4 6 4v10" />
      <Path d="M10 19v-4h4v4" />
      <Path d="M17 4l3 2-3 2" />
    </>
  ),
  staff: (
    <>
      <Circle cx={9} cy={8} r={3} />
      <Path d="M3.5 19c.6-3.2 2.7-4.8 5.5-4.8s4.9 1.6 5.5 4.8" />
      <Path d="M16 8h5M18.5 5.5v5" />
    </>
  ),
  terminals: (
    <>
      <Path d="M4 20V6l8-2 8 2v14" />
      <Path d="M4 20h16M9 20v-6h6v6" />
      <Path d="M8 8h.01M12 8h.01M16 8h.01" />
    </>
  ),
  revenue: (
    <>
      <Path d="M4 19h16" />
      <Path d="M6 16V9M11 16V5M16 16v-4M21 16v-8" />
    </>
  ),
  maintenance: (
    <>
      <Path d="M14.5 6.5a4 4 0 00-5.4 5.4L4 17v3h3l5.1-5.1a4 4 0 005.4-5.4l-2.5 2.5-2-2 2.5-2.5z" />
    </>
  ),
  analytics: (
    <>
      <Path d="M4 20h16" />
      <Path d="M7 20v-6M12 20V8M17 20v-9" />
      <Path d="M4 11l5-6 4 4 7-6" />
    </>
  ),
  notifications: (
    <>
      <Path d="M6 9a6 6 0 1112 0c0 4 1.5 5.5 2 6H4c.5-.5 2-2 2-6z" />
      <Path d="M10 19a2 2 0 004 0" />
    </>
  ),
  access: (
    <>
      <Circle cx={9} cy={8} r={3} />
      <Path d="M3.5 19c.6-3.2 2.7-4.8 5.5-4.8s4.9 1.6 5.5 4.8" />
      <Rect x={16} y={9} width={5} height={4} rx={1.2} />
      <Path d="M18.5 9V7.5a1.5 1.5 0 013 0V9" />
    </>
  ),
  bookings: (
    <>
      <Path d="M4 8a2 2 0 012-2h12a2 2 0 012 2v2a2 2 0 000 4v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2a2 2 0 000-4V8z" />
      <Path d="M14.5 6.5v11" strokeDasharray="1.8 2.2" />
    </>
  ),
  dispatch: (
    <>
      <Path d="M3 7h11v9H3zM14 10h4l3 3v3h-7" />
      <Circle cx={7} cy={18} r={1.6} />
      <Circle cx={17} cy={18} r={1.6} />
    </>
  ),
  scanning: (
    <>
      <Path d="M4 8V5a1 1 0 011-1h3M16 4h3a1 1 0 011 1v3M20 16v3a1 1 0 01-1 1h-3M8 20H5a1 1 0 01-1-1v-3M4 12h16" />
    </>
  ),
  compliance: (
    <>
      <Path d="M12 3l7 3v5.5c0 4.2-2.9 7.6-7 9.5-4.1-1.9-7-5.3-7-9.5V6l7-3z" />
      <Path d="M9 12l2.2 2.2L15.5 10" />
    </>
  ),
  trips: (
    <>
      <Rect x={4} y={4} width={16} height={13} rx={2.5} />
      <Path d="M4 11h16" />
      <Circle cx={8} cy={19.5} r={1.2} />
      <Circle cx={16} cy={19.5} r={1.2} />
    </>
  ),
  "trips/new": (
    <>
      <Circle cx={12} cy={12} r={8.5} />
      <Path d="M12 8v8M8 12h8" />
    </>
  ),
  events: (
    <Path d="M4 8a2 2 0 012-2h12a2 2 0 012 2v2a2 2 0 000 4v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2a2 2 0 000-4V8z" />
  ),
  "events/new": (
    <>
      <Circle cx={12} cy={12} r={8.5} />
      <Path d="M12 8v8M8 12h8" />
    </>
  ),
  orders: (
    <>
      <Path d="M6 3h12v18l-3-2-3 2-3-2-3 2V3z" />
      <Path d="M9 8h6M9 12h4" />
    </>
  ),
  reports: (
    <>
      <Circle cx={9} cy={8} r={3.2} />
      <Path d="M3.5 19c.6-3.2 2.7-4.8 5.5-4.8s4.9 1.6 5.5 4.8" />
      <Circle cx={17.2} cy={9.2} r={2.4} />
      <Path d="M16.8 14.5c2 .3 3.3 1.7 3.7 4.5" />
    </>
  ),
  attendance: (
    <>
      <Circle cx={9} cy={8} r={3.2} />
      <Path d="M3.5 19c.6-3.2 2.7-4.8 5.5-4.8s4.9 1.6 5.5 4.8" />
      <Circle cx={17.2} cy={9.2} r={2.4} />
      <Path d="M16.8 14.5c2 .3 3.3 1.7 3.7 4.5" />
    </>
  ),
  finance: (
    <>
      <Rect x={3.5} y={6} width={17} height={13} rx={2.5} />
      <Path d="M3.5 10h17M16 14.5h1.5" />
    </>
  ),
  payments: (
    <>
      <Path d="M12 15.5a3.5 3.5 0 100-7 3.5 3.5 0 000 7z" />
      <Path d="M19.4 15a1.6 1.6 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.6 1.6 0 00-1.8-.3 1.6 1.6 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.6 1.6 0 00-1-1.5 1.6 1.6 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.6 1.6 0 00.3-1.8 1.6 1.6 0 00-1.5-1H3a2 2 0 110-4h.1a1.6 1.6 0 001.5-1 1.6 1.6 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.6 1.6 0 001.8.3H9a1.6 1.6 0 001-1.5V3a2 2 0 114 0v.1a1.6 1.6 0 001 1.5 1.6 1.6 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.6 1.6 0 00-.3 1.8V9a1.6 1.6 0 001.5 1H21a2 2 0 110 4h-.1a1.6 1.6 0 00-1.5 1z" />
    </>
  ),
  team: (
    <>
      <Circle cx={9} cy={9} r={3} />
      <Path d="M3.5 19c.6-3 2.7-4.5 5.5-4.5s4.9 1.5 5.5 4.5M16 6.3a3 3 0 010 5.4M17.5 14.7c1.8.5 2.8 1.8 3.2 4.3" />
    </>
  ),
  audit: (
    <>
      <Circle cx={12} cy={12} r={8.5} />
      <Path d="M12 7.5V12l3 2" />
    </>
  ),
  parcels: (
    <>
      <Path d="M12 3l8 4.2v9.6L12 21l-8-4.2V7.2L12 3z" />
      <Path d="M4 7.2l8 4.3 8-4.3M12 11.5V21" />
    </>
  ),
  "parcel-services": (
    <>
      <Path d="M12 3l8 4.2v9.6L12 21l-8-4.2V7.2L12 3z" />
      <Path d="M4 7.2l8 4.3 8-4.3M12 11.5V21M9 15.5h6" />
    </>
  ),
  flights: (
    <>
      <Path d="M10.5 13.5L3 11l1.5-1.5 6.5 1 5-5a1.8 1.8 0 112.5 2.5l-5 5 1 6.5L13 21l-2.5-7.5z" />
    </>
  ),
  "flights/new": (
    <>
      <Path d="M10.5 13.5L3 11l1.5-1.5 6.5 1 5-5a1.8 1.8 0 112.5 2.5l-5 5 1 6.5L13 21l-2.5-7.5z" />
      <Path d="M4 20h6M7 17v6" />
    </>
  ),
  sell: (
    <>
      <Path d="M3.5 12.5V4.5h8l9 9-8 8-9-9z" />
      <Circle cx={8} cy={9} r={1.2} />
    </>
  ),
  transactions: (
    <>
      <Path d="M6 3h12v18l-3-2-3 2-3-2-3 2V3z" />
      <Path d="M9 8h6M9 12h6" />
    </>
  ),
  reconciliation: (
    <Path d="M4 12a8 8 0 0114-5.3L20 9M20 4v5h-5M20 12a8 8 0 01-14 5.3L4 15M4 20v-5h5" />
  ),
  kyc: (
    <>
      <Rect x={3.5} y={5} width={17} height={14} rx={2.5} />
      <Circle cx={9} cy={11} r={2} />
      <Path d="M6 16c.5-1.6 1.7-2.3 3-2.3s2.5.7 3 2.3M14.5 10h3M14.5 13h3" />
    </>
  ),
  operators: (
    <>
      <Rect x={3.5} y={7.5} width={17} height={12} rx={2.5} />
      <Path d="M9 7.5V6a2 2 0 012-2h2a2 2 0 012 2v1.5M3.5 13h17" />
    </>
  ),
  commission: (
    <>
      <Path d="M19 5L5 19" />
      <Circle cx={7} cy={7} r={2.2} />
      <Circle cx={17} cy={17} r={2.2} />
    </>
  ),
  roles: (
    <>
      <Circle cx={8.5} cy={14.5} r={4} />
      <Path d="M11.5 11.5L20 3M16 7l3 3" />
    </>
  ),
  support: (
    <>
      <Path d="M4 14v-2a8 8 0 0116 0v2" />
      <Rect x={3} y={13} width={4} height={6} rx={1.5} />
      <Rect x={17} y={13} width={4} height={6} rx={1.5} />
    </>
  ),
};

export function NavIcon({ slug, size = 18, color = "currentColor" }: { slug: string; size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round">
      {PATHS[slug] ?? <Circle cx={12} cy={12} r={3} />}
    </Svg>
  );
}

/**
 * Line icons for buttons and notices. These are drawn with SVG, so they show
 * on every platform without loading a separate icon font.
 */
const ACTION_PATHS: Record<string, ReactNode> = {
  "create-outline": (
    <>
      <Path d="M4 20h4l10-10-4-4L4 16v4z" />
      <Path d="M13.5 6.5l4 4" />
    </>
  ),
  "trash-outline": (
    <>
      <Path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6" />
    </>
  ),
  "alert-circle-outline": (
    <>
      <Circle cx={12} cy={12} r={9} />
      <Path d="M12 7.5v5.5M12 16.2h.01" />
    </>
  ),
  "alert-circle": (
    <>
      <Circle cx={12} cy={12} r={9} />
      <Path d="M12 7.5v5.5M12 16.2h.01" />
    </>
  ),
  "cloud-upload-outline": (
    <>
      <Path d="M7 18a4.5 4.5 0 01-.6-8.96A6 6 0 0118 10a4 4 0 011 7.9" />
      <Path d="M12 20v-8M9 15l3-3 3 3" />
    </>
  ),
  "play-outline": (
    <>
      <Circle cx={12} cy={12} r={9} />
      <Path d="M10 8.5l6 3.5-6 3.5z" />
    </>
  ),
  "pause-outline": (
    <>
      <Circle cx={12} cy={12} r={9} />
      <Path d="M10 9v6M14 9v6" />
    </>
  ),
  "copy-outline": (
    <>
      <Rect x={9} y={9} width={11} height={11} rx={2} />
      <Path d="M5 15V6a2 2 0 012-2h9" />
    </>
  ),
  "phone-portrait-outline": (
    <>
      <Rect x={7} y={3} width={10} height={18} rx={2} />
      <Path d="M11 18h2" />
    </>
  ),
  "shield-checkmark": (
    <>
      <Path d="M12 3l7 3v5.5c0 4.2-2.9 7.6-7 9.5-4.1-1.9-7-5.3-7-9.5V6l7-3z" />
      <Path d="M9 12l2.2 2.2L15.5 10" />
    </>
  ),
  "lock-closed": (
    <>
      <Rect x={5} y={10.5} width={14} height={9.5} rx={2} />
      <Path d="M8 10.5V8a4 4 0 018 0v2.5" />
    </>
  ),
  "checkmark-circle": (
    <>
      <Circle cx={12} cy={12} r={9} />
      <Path d="M8 12.3l2.7 2.7L16 9.5" />
    </>
  ),
  refresh: <Path d="M4 12a8 8 0 0114-5.3L20 9M20 4v5h-5M20 12a8 8 0 01-14 5.3L4 15M4 20v-5h5" />,
  "add-outline": (
    <>
      <Circle cx={12} cy={12} r={9} />
      <Path d="M12 8v8M8 12h8" />
    </>
  ),
  "eye-outline": (
    <>
      <Path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6z" />
      <Circle cx={12} cy={12} r={2.7} />
    </>
  ),
  "arrow-back-outline": <Path d="M19 12H5M11 6l-6 6 6 6" />,
  "save-outline": (
    <>
      <Path d="M5 4h11l3 3v13H5z" />
      <Path d="M8 4v5h7V4M8 20v-6h8v6" />
    </>
  ),
  "archive-outline": (
    <>
      <Rect x={4} y={4} width={16} height={5} rx={1.5} />
      <Path d="M6 9v10a1 1 0 001 1h10a1 1 0 001-1V9M10 13h4" />
    </>
  ),
  "cash-outline": (
    <>
      <Rect x={3} y={6} width={18} height={12} rx={2.5} />
      <Circle cx={12} cy={12} r={2.5} />
      <Path d="M6 9v.01M18 15v.01" />
    </>
  ),
  "calculator-outline": (
    <>
      <Rect x={5} y={3} width={14} height={18} rx={2} />
      <Path d="M8 7h8M8 11h.01M12 11h.01M16 11h.01M8 15h.01M12 15h.01M16 15h.01M8 18h.01M12 18h.01M16 18h.01" />
    </>
  ),
  "location-outline": (
    <>
      <Path d="M12 21s7-5.3 7-11a7 7 0 10-14 0c0 5.7 7 11 7 11z" />
      <Circle cx={12} cy={10} r={2.5} />
    </>
  ),
  "truck-outline": (
    <>
      <Path d="M3 7h11v9H3zM14 10h4l3 3v3h-7" />
      <Circle cx={7} cy={18} r={1.6} />
      <Circle cx={17} cy={18} r={1.6} />
    </>
  ),
  "close-outline": <Path d="M6 6l12 12M18 6L6 18" />,
  "cube-outline": (
    <>
      <Path d="M12 3l8 4.2v9.6L12 21l-8-4.2V7.2L12 3z" />
      <Path d="M4 7.2l8 4.3 8-4.3M12 11.5V21" />
    </>
  ),
  "information-circle-outline": (
    <>
      <Circle cx={12} cy={12} r={9} />
      <Path d="M12 11v6M12 7.5h.01" />
    </>
  ),
  "shield-outline": (
    <>
      <Path d="M12 3l7 3v5.5c0 4.2-2.9 7.6-7 9.5-4.1-1.9-7-5.3-7-9.5V6l7-3z" />
      <Path d="M9 12l2.2 2.2L15.5 10" />
    </>
  ),
  "tag-outline": (
    <>
      <Path d="M3.5 12.5V4.5h8l9 9-8 8-9-9z" />
      <Circle cx={8} cy={9} r={1.2} />
    </>
  ),
  "document-text-outline": (
    <>
      <Path d="M6 3h8l4 4v14H6z" />
      <Path d="M14 3v5h5M9 12h6M9 16h6" />
    </>
  ),
  "airplane-outline": (
    <>
      <Path d="M10.5 13.5L3 11l1.5-1.5 6.5 1 5-5a1.8 1.8 0 112.5 2.5l-5 5 1 6.5L13 21l-2.5-7.5z" />
    </>
  ),
  "qr-code-outline": (
    <>
      <Rect x={4} y={4} width={6} height={6} rx={1} />
      <Rect x={14} y={4} width={6} height={6} rx={1} />
      <Rect x={4} y={14} width={6} height={6} rx={1} />
      <Path d="M14 14h2v2h-2zM18 18h2v2h-2zM14 18h2M18 14h2" />
    </>
  ),
};

export type AppIconName =
  | "create-outline"
  | "trash-outline"
  | "alert-circle-outline"
  | "alert-circle"
  | "cloud-upload-outline"
  | "play-outline"
  | "pause-outline"
  | "copy-outline"
  | "phone-portrait-outline"
  | "shield-checkmark"
  | "lock-closed"
  | "checkmark-circle"
  | "refresh"
  | "add-outline"
  | "eye-outline"
  | "arrow-back-outline"
  | "save-outline"
  | "archive-outline"
  | "cash-outline"
  | "calculator-outline"
  | "location-outline"
  | "truck-outline"
  | "close-outline"
  | "cube-outline"
  | "information-circle-outline"
  | "shield-outline"
  | "tag-outline"
  | "document-text-outline"
  | "airplane-outline"
  | "qr-code-outline";

export function AppIcon({
  name,
  size = 16,
  color = "#14213d",
  strokeWidth = 1.8,
}: {
  name: AppIconName;
  size?: number;
  color?: string;
  strokeWidth?: number;
}) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
      {ACTION_PATHS[name]}
    </Svg>
  );
}
