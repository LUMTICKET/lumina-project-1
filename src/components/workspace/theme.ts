/**
 * Workspace design tokens — a light, professional theme built on the Lumticket
 * navy and gold brand colours. Surfaces are white, text is deep navy, and gold
 * is used only for emphasis and primary actions.
 */
export const ws = {
  canvas: "#f4f6fb",
  canvasDeep: "#eef2f9",
  canvasEnd: "#f8fafc",
  navy950: "#042045",
  navy900: "#0b2b52",
  navy800: "#123a66",

  white: "#ffffff",
  ink: "#0d2138",
  inkMuted: "#5a6b82",
  inkFaint: "#7b8aa0",
  navy200: "#4a5d75",
  navy300: "#6b7c93",

  gold500: "#c1912a",
  gold400: "#d3a63c",
  gold300: "#8f6d12",
  gold200: "#a9822a",
  gold100: "#f6ecd2",
  onGold: "#042045",

  success: "#1e7a4f",
  successSurface: "rgba(30,122,79,0.12)",
  error: "#b3261e",
  errorSurface: "rgba(179,38,30,0.10)",
  warning: "#8a6a12",
  warningSurface: "rgba(204,159,47,0.16)",

  glass: "#ffffff",
  glassStrong: "#ffffff",
  glassBorder: "rgba(13,33,56,0.10)",
  glassBorderSoft: "rgba(13,33,56,0.07)",
  shadow: "rgba(13,33,56,0.10)",

  radiusSm: 12,
  radiusMd: 16,
  radiusLg: 24,
  radiusXl: 28,
  radiusFull: 999,
};

export const wsShadow = {
  shadowColor: "#0d2138",
  shadowOpacity: 0.1,
  shadowRadius: 24,
  shadowOffset: { width: 0, height: 10 },
  elevation: 4,
} as const;

export const METHOD_LABEL: Record<string, string> = {
  card: "Card",
  tnm: "TNM Mpamba",
  airtel: "Airtel Money",
};
