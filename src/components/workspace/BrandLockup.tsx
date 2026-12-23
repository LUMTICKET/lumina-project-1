import { Image, StyleSheet, Text, View } from "react-native";
import { ws } from "./theme";

interface BrandLockupProps {
  /** Height of the Lumina fan mark in pixels. */
  markSize?: number;
  /** Font size of the "Lumticket" word. */
  fontSize?: number;
  tone?: "light" | "dark";
  showText?: boolean;
}

// Same Lumticket mark as the website header (public/brand/lumticket-mark.svg).
const MARK_RATIO = 388 / 543;

/** Lumticket product lockup: Lumina fan mark + "Lumticket" word, same as the web header. */
export function BrandLockup({
  markSize = 28,
  fontSize = 18,
  tone = "light",
  showText = true,
}: BrandLockupProps) {
  return (
    <View style={styles.row}>
      <Image
        source={require("../../../assets/images/brand/lumina-mark.png")}
        style={{ width: markSize * MARK_RATIO, height: markSize }}
        resizeMode="contain"
      />
      {showText ? (
        <Text
          style={[
            styles.word,
            { fontSize, color: ws.ink },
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
