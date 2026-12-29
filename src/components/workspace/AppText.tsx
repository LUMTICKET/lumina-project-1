import { StyleSheet, Text as RNText, type TextProps } from "react-native";

/**
 * Text for the business side. Uses the Poppins family from the Lumticket
 * design system and picks the face that matches the requested weight.
 */
export function Text({ style, ...rest }: TextProps) {
  const flat = StyleSheet.flatten(style) ?? {};
  const weight = String(flat.fontWeight ?? "400");
  const fontFamily =
    weight === "700" || weight === "bold" || weight === "800" || weight === "900"
      ? "Poppins_700Bold"
      : weight === "600"
        ? "Poppins_600SemiBold"
        : weight === "500"
          ? "Poppins_500Medium"
          : "Poppins_400Regular";
  return <RNText {...rest} style={[style, { fontFamily }]} />;
}
