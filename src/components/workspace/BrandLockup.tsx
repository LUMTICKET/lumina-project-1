import { Image, StyleSheet, View } from "react-native";
import { Text } from "./AppText";
import { ws } from "./theme";

interface BrandLockupProps {
  /** Height of the Lumina fan mark in pixels. */
  markSize?: number;
  /** Font size of the "Lumticket" word. */
  fontSize?: number;
  /** "dark" = navy wordmark for light headers; "light" = white wordmark for the navy sidebar. */
  tone?: "light" | "dark";
  showText?: boolean;
  /** Hide the fan mark to show the plain text wordmark, as on the Biz pages. */
  showMark?: boolean;
}

const MARK_RATIO = 567 / 665;

/** Lumticket product lockup: Lumina fan mark + "Lumticket" word, same as the web header. */
export function BrandLockup({
  markSize = 28,
  fontSize = 18,
  tone = "dark",
  showText = true,
  showMark = true,
}: BrandLockupProps) {
  return (
    <View style={styles.row}>
      {showMark ? (
        <Image
          source={require("../../../assets/images/brand/lumina-mark.png")}
          style={{ width: markSize * MARK_RATIO, height: markSize }}
          resizeMode="contain"
        />
      ) : null}
      {showText ? (
        <Text
          style={[
            styles.word,
            { fontSize, color: tone === "light" ? "#ffffff" : ws.navy950 },
          ]}
        >
          Lum<Text style={{ color: ws.gold500 }}>ticket</Text>
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  word: { fontWeight: "700", letterSpacing: -0.5 },
});
