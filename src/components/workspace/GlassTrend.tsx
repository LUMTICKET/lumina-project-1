import { useId } from "react";
import { View } from "react-native";
import Svg, {
  Circle,
  Defs,
  G,
  LinearGradient,
  Path,
  Rect,
  Stop,
  Text as SvgText,
} from "react-native-svg";
import { ws } from "./theme";

export interface TrendPoint {
  label: string;
  value: number;
}

const W = 560;
const H = 190;
const PAD = { top: 22, right: 18, bottom: 30, left: 34 };

/** Smooth path through the points (Catmull-Rom converted to cubic béziers). */
function smooth(pts: { x: number; y: number }[]) {
  if (pts.length < 2) return "";
  let d = `M${pts[0].x},${pts[0].y}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[i + 2] ?? p2;
    const c1x = p1.x + (p2.x - p0.x) / 6;
    const c1y = p1.y + (p2.y - p0.y) / 6;
    const c2x = p2.x - (p3.x - p1.x) / 6;
    const c2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C${c1x},${c1y} ${c2x},${c2y} ${p2.x},${p2.y}`;
  }
  return d;
}

function niceMax(max: number) {
  if (max <= 0) return 4;
  const pow = Math.pow(10, Math.floor(Math.log10(max)));
  const n = max / pow;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * pow;
}

const compact = (v: number) =>
  v >= 1_000_000 ? `${+(v / 1_000_000).toFixed(1)}M` : v >= 1_000 ? `${+(v / 1_000).toFixed(1)}k` : String(Math.round(v));

/** Gold line chart for the glass dashboard. Same geometry as the web version. */
export function GlassTrend({
  points,
  format,
}: {
  points: TrendPoint[];
  format: (value: number) => string;
}) {
  const id = useId();
  const innerW = W - PAD.left - PAD.right;
  const innerH = H - PAD.top - PAD.bottom;
  const top = niceMax(Math.max(0, ...points.map((p) => p.value)));
  const x = (i: number) => PAD.left + (points.length <= 1 ? innerW / 2 : (i / (points.length - 1)) * innerW);
  const y = (v: number) => PAD.top + innerH - (v / top) * innerH;
  const xy = points.map((p, i) => ({ x: x(i), y: y(p.value) }));
  const line = smooth(xy);
  const area = xy.length > 1 ? `${line} L${xy[xy.length - 1].x},${PAD.top + innerH} L${xy[0].x},${PAD.top + innerH} Z` : "";
  const ticks = [0, 0.5, 1].map((t) => t * top);
  const every = Math.max(1, Math.ceil(points.length / 5));
  const active = points.length ? points.length - 1 : null;
  const text = active !== null ? format(points[active].value) : "";
  const labelWidth = Math.max(38, text.length * 7 + 18);
  const labelX = active !== null ? Math.min(W - PAD.right - labelWidth / 2, Math.max(PAD.left + labelWidth / 2, x(active))) : 0;

  return (
    <View style={{ flexDirection: "row", width: "100%" }}>
      <Svg viewBox={`0 0 ${W} ${H}`} width="100%" height={190}>
        <Defs>
          <LinearGradient id={`${id}-fill`} x1="0" x2="0" y1="0" y2="1">
            <Stop offset="0%" stopColor={ws.gold500} stopOpacity={0.32} />
            <Stop offset="100%" stopColor={ws.gold500} stopOpacity={0} />
          </LinearGradient>
        </Defs>

        {ticks.map((t, index) => (
          <G key={`tick-${index}`}>
            <Path
              d={`M${PAD.left},${y(t)} L${W - PAD.right},${y(t)}`}
              stroke={ws.navy950}
              strokeOpacity={0.1}
              strokeDasharray="3 5"
            />
            <SvgText x={PAD.left - 8} y={y(t) + 4} textAnchor="end" fontSize={11} fill={ws.inkFaint}>
              {compact(t)}
            </SvgText>
          </G>
        ))}

        {points.map((p, i) =>
          i % every === 0 || i === points.length - 1 ? (
            <SvgText
              key={`label-${i}`}
              x={x(i)}
              y={H - 8}
              textAnchor="middle"
              fontSize={11}
              fill={ws.inkFaint}
            >
              {p.label}
            </SvgText>
          ) : null,
        )}

        {area ? <Path d={area} fill={`url(#${id}-fill)`} /> : null}
        <Path d={line} fill="none" stroke={ws.gold300} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" />

        {active !== null && points[active] ? (
          <G>
            <Path
              d={`M${x(active)},${PAD.top - 6} L${x(active)},${PAD.top + innerH}`}
              stroke={ws.navy950}
              strokeOpacity={0.35}
              strokeWidth={1}
            />
            <Circle cx={x(active)} cy={y(points[active].value)} r={5} fill={ws.canvas} stroke={ws.gold300} strokeWidth={2.5} />
            <Rect
              x={labelX - labelWidth / 2}
              y={PAD.top - 20}
              width={labelWidth}
              height={20}
              rx={10}
              fill={ws.canvas}
              fillOpacity={0.92}
              stroke={ws.navy950}
              strokeOpacity={0.2}
            />
            <SvgText x={labelX} y={PAD.top - 6} textAnchor="middle" fontSize={11} fontWeight={600} fill={ws.navy950}>
              {text}
            </SvgText>
          </G>
        ) : null}
      </Svg>
    </View>
  );
}
