import { ActivityIndicator, StyleSheet, View } from "react-native";
import { ws } from "./theme";

/**
 * Loading UI for workspace pages.
 * Each page shows a small circular activity indicator while its data loads.
 * Realtime updates and refreshes change the screen without a spinner.
 */

/** Kept for compatibility. Does nothing now. */
export function claimSkeletonOnce(): boolean {
  return false;
}

/** Kept for compatibility. Does nothing now. */
export function resetSkeletonOnce() {
  // no-op
}

/**
 * Shows the loading indicator only while the page really has no data yet.
 * Pass `active` = loading, and keep it short so the UI does not feel late.
 */
export function useSkeletonOnce(active: boolean): boolean {
  return active;
}

/** Small circular loader used on every workspace page. */
export function LoadingSpinner({
  size = "small",
  padded = true,
  label,
}: {
  size?: "small" | "large";
  padded?: boolean;
  label?: string;
}) {
  return (
    <View
      style={[styles.wrap, padded && styles.padded]}
      accessibilityLabel={label ?? "Loading"}
      accessibilityRole="progressbar"
    >
      <ActivityIndicator size={size} color={ws.navy800} />
    </View>
  );
}

/** Centered spinner for list areas. */
export function SkeletonList({ rows }: { rows?: number }) {
  void rows;
  return <LoadingSpinner />;
}

/** Centered spinner for stat cards. */
export function SkeletonStats({ count }: { count?: number }) {
  void count;
  return <LoadingSpinner />;
}

/** Centered spinner for forms. */
export function SkeletonForm({ fields }: { fields?: number }) {
  void fields;
  return <LoadingSpinner />;
}

/** Small inline spinner (for example in a header or amount slot). */
export function SkeletonBar(_props: {
  width?: number | `${number}%`;
  height?: number;
  radius?: number;
  soft?: boolean;
  style?: object;
}) {
  return (
    <View style={styles.inline} accessibilityLabel="Loading" accessibilityRole="progressbar">
      <ActivityIndicator size="small" color={ws.navy800} />
    </View>
  );
}

/** Full page spinner shown while the workspace opens. */
export function SkeletonScreen({ rows }: { rows?: number }) {
  void rows;
  return (
    <View style={styles.screen} accessibilityLabel="Loading" accessibilityRole="progressbar">
      <ActivityIndicator size="large" color={ws.navy800} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: "center",
    justifyContent: "center",
  },
  padded: {
    paddingVertical: 20,
  },
  inline: {
    alignItems: "center",
    justifyContent: "center",
    minWidth: 24,
    minHeight: 24,
  },
  screen: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
});
