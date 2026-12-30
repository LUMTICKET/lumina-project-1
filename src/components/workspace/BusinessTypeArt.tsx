import { useEffect, useRef, type ReactNode } from "react";
import { Animated, Easing, Platform, StyleSheet, View } from "react-native";
import Svg, { Circle, Ellipse, G, Path, Rect } from "react-native-svg";
import { ws } from "./theme";

/**
 * Cartoon pictures for the business types, drawn in Lumticket colours.
 * The scene stays still and the subject moves gently.
 */

const SKY = ws.blueSurface;
const BLUE = ws.navy950;
const AMBER = ws.gold500;
const PALE = ws.gold100;
const WHITE = ws.white;
const GREY = "#c7d2ea";

type Scene = { back: ReactNode; front: ReactNode };

const wheel = (x: number) => (
  <G key={x}>
    <Circle cx={x} cy={94} r={11} fill={ws.ink} />
    <Circle cx={x} cy={94} r={4} fill={GREY} />
  </G>
);

const cloud = (x: number, y: number) => (
  <G fill={WHITE}>
    <Circle cx={x} cy={y} r={9} />
    <Circle cx={x + 12} cy={y - 5} r={12} />
    <Circle cx={x + 25} cy={y} r={9} />
    <Rect x={x} y={y} width={25} height={9} />
  </G>
);

const road = (
  <G>
    <Rect x={0} y={103} width={200} height={17} fill={GREY} />
    <Path d="M10 112h24M62 112h24M114 112h24M166 112h24" stroke={WHITE} strokeWidth={3} />
  </G>
);

const SCENES: Record<string, Scene> = {
  "bus-operator": {
    back: (
      <G>
        {cloud(22, 26)}
        {cloud(148, 18)}
        {road}
      </G>
    ),
    front: (
      <G>
        <Rect x={38} y={38} width={124} height={56} rx={12} fill={BLUE} />
        {[48, 72, 96, 120].map((x) => (
          <Rect key={x} x={x} y={48} width={19} height={19} rx={3} fill={SKY} />
        ))}
        <Path d="M144 48h10a4 4 0 0 1 4 4v24h-14z" fill={SKY} />
        <Rect x={38} y={75} width={124} height={7} fill={AMBER} />
        <Circle cx={158} cy={87} r={3} fill={PALE} />
        {wheel(66)}
        {wheel(134)}
      </G>
    ),
  },
  "flight-operator": {
    back: (
      <G>
        {cloud(20, 88)}
        {cloud(140, 30)}
        {cloud(112, 102)}
        <Path d="M6 70h34M14 58h22" stroke={WHITE} strokeWidth={3} strokeLinecap="round" />
      </G>
    ),
    front: (
      <G>
        <Path d="M92 62L70 28h16l36 34z" fill={AMBER} />
        <Path d="M52 58L40 36h12l22 22z" fill={AMBER} />
        <Path d="M46 56h98c16 0 28 7 28 12s-12 10-28 10H66c-10 0-18-10-20-22z" fill={WHITE} stroke={BLUE} strokeWidth={3} />
        {[80, 96, 112, 128].map((x) => (
          <Circle key={x} cx={x} cy={65} r={4} fill={BLUE} />
        ))}
        <Path d="M148 59c8 1 14 3 17 7h-17z" fill={BLUE} />
        <Path d="M98 72l-24 34h16l40-32z" fill={BLUE} />
      </G>
    ),
  },
  "parcel-operator": {
    back: (
      <G>
        {cloud(30, 22)}
        {road}
        <Path d="M8 58h22M2 72h24M10 86h18" stroke={BLUE} strokeWidth={3} strokeLinecap="round" />
      </G>
    ),
    front: (
      <G>
        <Rect x={36} y={36} width={86} height={58} rx={6} fill={AMBER} />
        <Rect x={62} y={50} width={34} height={28} rx={3} fill={PALE} />
        <Path d="M79 50v28M62 62h34" stroke={BLUE} strokeWidth={3} />
        <Path d="M122 52h28l20 22v20h-48z" fill={BLUE} />
        <Path d="M130 59h17l13 15h-30z" fill={SKY} />
        {wheel(62)}
        {wheel(148)}
      </G>
    ),
  },
  "event-organizer": {
    back: (
      <G>
        <Path d="M22 0l34 104H8zM178 0l14 104h-48z" fill={PALE} />
        <Rect x={0} y={102} width={200} height={18} fill={BLUE} />
        {[14, 40, 68, 96, 124, 152, 180].map((x) => (
          <Circle key={x} cx={x} cy={106} r={9} fill={ws.ink} />
        ))}
      </G>
    ),
    front: (
      <G>
        <G rotation={-8} origin="100, 58">
          <Path d="M48 34h104v16a9 9 0 0 0 0 18v16H48V68a9 9 0 0 0 0-18z" fill={AMBER} />
          <Path d="M124 38v42" stroke={WHITE} strokeWidth={3} strokeDasharray="5 5" />
          <Path d="M86 43l5 11 12 1-9 8 3 12-11-7-11 7 3-12-9-8 12-1z" fill={WHITE} />
        </G>
        <Path d="M164 40V16l16-4v22" stroke={BLUE} strokeWidth={3} fill="none" />
        <Ellipse cx={159} cy={40} rx={6} ry={4} fill={BLUE} />
        <Ellipse cx={175} cy={34} rx={6} ry={4} fill={BLUE} />
      </G>
    ),
  },
  "tour-operator": {
    back: (
      <G>
        <Circle cx={160} cy={28} r={15} fill={AMBER} />
        <Path d="M0 106L56 36l34 44 28-32 82 58z" fill={BLUE} />
        <Path d="M42 54l14-18 14 18-8-3-6 6-6-6z" fill={WHITE} />
        <Rect x={0} y={104} width={200} height={16} fill={GREY} />
      </G>
    ),
    front: (
      <G>
        <Path d="M108 108l34-48 34 48z" fill={AMBER} />
        <Path d="M142 76l-14 32h28z" fill={ws.ink} />
        <Path d="M142 60V46" stroke={ws.ink} strokeWidth={2} />
        <Path d="M142 46l16 5-16 6z" fill={WHITE} />
      </G>
    ),
  },
};
SCENES.courier = SCENES["parcel-operator"]!;

/** For a type an admin adds later. */
const DEFAULT_SCENE: Scene = {
  back: <G>{cloud(24, 30)}{cloud(146, 92)}</G>,
  front: (
    <G>
      <Rect x={54} y={46} width={92} height={56} rx={8} fill={BLUE} />
      <Path d="M82 46V34h36v12" stroke={BLUE} strokeWidth={7} fill="none" />
      <Rect x={54} y={66} width={92} height={8} fill={AMBER} />
    </G>
  ),
};

export function BusinessTypeArt({ slug }: { slug: string }) {
  const scene = SCENES[slug] ?? DEFAULT_SCENE;
  const move = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const step = (toValue: number) =>
      Animated.timing(move, {
        toValue,
        duration: 900,
        easing: Easing.inOut(Easing.sin),
        useNativeDriver: Platform.OS !== "web",
      });
    const loop = Animated.loop(Animated.sequence([step(1), step(0)]));
    loop.start();
    return () => loop.stop();
  }, [move]);

  const translateY = move.interpolate({ inputRange: [0, 1], outputRange: [0, -4] });

  return (
    <View style={styles.frame} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg width="100%" height="100%" viewBox="0 0 200 120">
        {scene.back}
      </Svg>
      <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ translateY }] }]}>
        <Svg width="100%" height="100%" viewBox="0 0 200 120">
          {scene.front}
        </Svg>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { width: "100%", height: 130, borderRadius: 12, overflow: "hidden", backgroundColor: SKY },
});
