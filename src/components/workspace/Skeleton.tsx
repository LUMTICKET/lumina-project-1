import { useEffect, useMemo, useState } from "react";
import { Animated, StyleSheet, View } from "react-native";
import { ws } from "./theme";

/**
 * Skeleton loading — grey placeholder shapes shown while data loads.
 * Matches the reference layout: a search bar, a greeting with a round
 * avatar, a summary card, then list rows.
 */

// Brand-tinted grey so it sits well on the light workspace surfaces.
const BLOCK = "#d9e2ee";
const BLOCK_SOFT = "#e6edf5";

// The skeleton shows only once when the workspace opens. Later loads, polls
// and page switches update the screen without showing it again.
let skeletonShown = false;

/** Take the one-time skeleton slot. True only for the first caller. */
export function claimSkeletonOnce(): boolean {
  if (skeletonShown) return false;
  skeletonShown = true;
  return true;
}

/** Forget the one-time skeleton, for example when the workspace closes. */
export function resetSkeletonOnce() {
  skeletonShown = false;
}

/**
 * Returns true only while the first load after the workspace opens is running.
 * Realtime updates and refreshes return false, so the UI changes silently.
 */
export function useSkeletonOnce(active: boolean): boolean {
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (!active) {
      setShow(false);
      return;
    }
    if (skeletonShown) return;
    skeletonShown = true;
    setShow(true);
  }, [active]);
  return active && show;
}

function usePulse() {
  const opacity = useMemo(() => new Animated.Value(1), []);
  useEffect(() => {
    const anim = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: 0.45, duration: 650, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 1, duration: 650, useNativeDriver: true }),
      ]),
    );
    anim.start();
    return () => anim.stop();
  }, [opacity]);
  return opacity;
}

export function SkeletonBar({
  width = "100%",
  height = 12,
  radius = 6,
  soft = false,
  style,
}: {
  width?: number | `${number}%`;
  height?: number;
  radius?: number;
  soft?: boolean;
  style?: object;
}) {
  const opacity = usePulse();
  return (
    <Animated.View
      style={[
        {
          width,
          height,
          borderRadius: radius,
          backgroundColor: soft ? BLOCK_SOFT : BLOCK,
          opacity,
        },
        style as never,
      ]}
    />
  );
}

export function SkeletonCircle({ size = 44, style }: { size?: number; style?: object }) {
  const opacity = usePulse();
  return (
    <Animated.View
      style={[
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: BLOCK,
          opacity,
        },
        style as never,
      ]}
    />
  );
}

export function SkeletonCard({ children, style }: { children?: React.ReactNode; style?: object }) {
  return (
    <View
      style={[
        {
          backgroundColor: "#ffffff",
          borderWidth: 1,
          borderColor: ws.glassBorderSoft,
          borderRadius: ws.radiusLg,
          padding: 16,
        },
        style as never,
      ]}
    >
      {children}
    </View>
  );
}

/** One list row: title bar, amount block on the right, two short lines below. */
export function SkeletonRow() {
  return (
    <View style={styles.row}>
      <View style={{ flex: 1, gap: 8 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <SkeletonBar width="55%" height={13} />
          <SkeletonBar width={54} height={18} radius={9} soft />
        </View>
        <SkeletonBar width="38%" height={11} soft />
        <SkeletonBar width="64%" height={11} soft />
      </View>
      <SkeletonBar width={44} height={44} radius={ws.radiusMd} soft />
    </View>
  );
}

/** Full screen skeleton: search bar, avatar greeting, summary card, rows. */
export function SkeletonScreen({ rows = 3 }: { rows?: number }) {
  return (
    <View style={{ gap: 16 }} accessibilityLabel="Loading">
      {/* Search bar */}
      <SkeletonBar width="100%" height={44} radius={ws.radiusMd} soft />

      {/* Greeting: round avatar + two text bars */}
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <SkeletonCircle size={48} />
        <View style={{ flex: 1, gap: 8 }}>
          <SkeletonBar width="45%" height={14} />
          <SkeletonBar width="70%" height={11} soft />
        </View>
      </View>

      {/* Summary card: two sides with a divider */}
      <SkeletonCard>
        <View style={{ flexDirection: "row", alignItems: "center" }}>
          <View style={{ flex: 1, gap: 8 }}>
            <SkeletonBar width="70%" height={20} radius={8} />
            <SkeletonBar width="55%" height={11} soft />
          </View>
          <View style={styles.divider} />
          <View style={{ flex: 1, gap: 8, alignItems: "flex-end" }}>
            <SkeletonBar width="45%" height={20} radius={8} />
            <SkeletonBar width="60%" height={11} soft />
          </View>
        </View>
      </SkeletonCard>

      {/* Section title bar */}
      <SkeletonBar width="40%" height={16} radius={7} />

      {/* List rows */}
      <View style={{ gap: 10 }}>
        {Array.from({ length: rows }).map((_, i) => (
          <SkeletonRow key={i} />
        ))}
      </View>
    </View>
  );
}


/** Stacked input bars — for Create/Edit forms while they load. */
export function SkeletonForm({ fields = 5 }: { fields?: number }) {
  return (
    <View style={{ gap: 12 }} accessibilityLabel="Loading">
      <SkeletonBar width="45%" height={14} radius={6} />
      {Array.from({ length: fields }).map((_, i) => (
        <SkeletonBar key={i} width="100%" height={44} radius={ws.radiusMd} soft />
      ))}
    </View>
  );
}

/** Four number-card placeholders — for Finance / Revenue top stats. */
export function SkeletonStats({ count = 4 }: { count?: number }) {
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }} accessibilityLabel="Loading">
      {Array.from({ length: count }).map((_, i) => (
        <View key={i} style={{ flexGrow: 1, flexBasis: 150, backgroundColor: "#ffffff", borderWidth: 1, borderColor: ws.glassBorderSoft, borderRadius: ws.radiusLg, padding: 14, gap: 8 }}>
          <SkeletonBar width="55%" height={11} soft />
          <SkeletonBar width="75%" height={20} radius={7} />
        </View>
      ))}
    </View>
  );
}

/** Just the list rows — for panels that already show their own headings. */
export function SkeletonList({ rows = 3 }: { rows?: number }) {
  return (
    <View style={{ gap: 10 }} accessibilityLabel="Loading">
      {Array.from({ length: rows }).map((_, i) => (
        <SkeletonRow key={i} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: ws.glassBorderSoft,
    borderRadius: ws.radiusLg,
    padding: 14,
  },
  divider: {
    width: 1,
    alignSelf: "stretch",
    backgroundColor: BLOCK_SOFT,
    marginHorizontal: 16,
  },
});
