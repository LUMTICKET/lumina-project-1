/**
 * Workspace design tokens taken from the Lumticket design system:
 * Lumticket Blue #002868, Lumticket Amber #e5a100, Ink #14213d, Muted #55607a,
 * Page #f3f5f9, Surface #ffffff, Border #d5dbe6.
 */
export const ws = {
  canvas: "#f3f5f9",
  canvasDeep: "#f3f5f9",
  canvasEnd: "#f3f5f9",
  navy950: "#002868",
  navy900: "#002868",
  navy800: "#002868",

  white: "#ffffff",
  ink: "#14213d",
  inkMuted: "#55607a",
  inkFaint: "#55607a",
  navy200: "#55607a",
  navy300: "#55607a",

  gold500: "#e5a100",
  gold400: "#e5a100",
  gold300: "#8a5f00",
  gold200: "#6b4a00",
  gold100: "#fff1cc",
  onGold: "#14213d",

  success: "#12602c",
  successSurface: "#dff3e4",
  error: "#8a1113",
  errorSurface: "#fde2e1",
  warning: "#6b4a00",
  warningSurface: "#fff1cc",

  /** Badges and information chips. */
  blueSurface: "#e6ebf5",
  blue: "#002868",
  chip: "#e9edf5",
  errorText: "#a4161a",

  glass: "#ffffff",
  glassStrong: "#ffffff",
  glassBorder: "#d5dbe6",
  glassBorderSoft: "#e3e7ef",
  shadow: "rgba(20,33,61,0.10)",

  radiusSm: 12,
  radiusMd: 12,
  radiusLg: 16,
  radiusXl: 16,
  radiusFull: 999,
};

export const wsShadow = {
  shadowColor: "#14213d",
  shadowOpacity: 0.08,
  shadowRadius: 16,
  shadowOffset: { width: 0, height: 6 },
  elevation: 3,
} as const;

export const METHOD_LABEL: Record<string, string> = {
  card: "Card",
  tnm: "TNM Mpamba",
  airtel: "Airtel Money",
};
