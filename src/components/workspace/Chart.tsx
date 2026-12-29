import { StyleSheet, View, useWindowDimensions } from "react-native";
import { Text } from "./AppText";
import Svg, { Circle, G } from "react-native-svg";
import { ws } from "./theme";

/** Brand colours used by every chart: navy and gold shades only. */
export const CHART_COLORS = [
  ws.navy950,
  ws.gold400,
  ws.navy800,
  ws.gold500,
  ws.navy300,
  ws.success,
];

export interface Slice {
  label: string;
  value: number;
  color?: string;
}

export function Donut({
  slices,
  size = 148,
  thickness = 20,
  centerValue,
  centerLabel,
}: {
  slices: Slice[];
  size?: number;
  thickness?: number;
  centerValue?: string;
  centerLabel?: string;
}) {
  const total = slices.reduce((sum, slice) => sum + Math.max(0, slice.value), 0);
  const radius = (size - thickness) / 2;
  const circle = 2 * Math.PI * radius;
  const center = size / 2;

  let offset = 0;
  const arcs = slices
    .filter((slice) => slice.value > 0)
    .map((slice, index) => {
      const length = total > 0 ? (slice.value / total) * circle : 0;
      const dash = `${length} ${circle - length}`;
      const arc = {
        key: `${slice.label}-${index}`,
        color: slice.color ?? CHART_COLORS[index % CHART_COLORS.length],
        dash,
        offset: -offset,
      };
      offset += length;
      return arc;
    });

  return (
    <View style={{ width: size, height: size }}>
      <Svg width={size} height={size}>
        <G rotation={-90} origin={`${center}, ${center}`}>
          <Circle cx={center} cy={center} r={radius} stroke={ws.canvasDeep} strokeWidth={thickness} fill="none" />
          {arcs.map((arc) => (
            <Circle
              key={arc.key}
              cx={center}
              cy={center}
              r={radius}
              stroke={arc.color}
              strokeWidth={thickness}
              strokeDasharray={arc.dash}
              strokeDashoffset={arc.offset}
              fill="none"
            />
          ))}
        </G>
      </Svg>
      {centerValue || centerLabel ? (
        <View style={[StyleSheet.absoluteFill, styles.center]}>
          {centerValue ? <Text style={styles.centerValue}>{centerValue}</Text> : null}
          {centerLabel ? <Text style={styles.centerLabel}>{centerLabel}</Text> : null}
        </View>
      ) : null}
    </View>
  );
}

export function ChartLegend({ slices, format }: { slices: Slice[]; format?: (value: number) => string }) {
  const total = slices.reduce((sum, slice) => sum + Math.max(0, slice.value), 0);
  return (
    <View style={{ gap: 8, flex: 1, minWidth: 140 }}>
      {slices.map((slice, index) => {
        const share = total > 0 ? Math.round((Math.max(0, slice.value) / total) * 100) : 0;
        return (
          <View key={`${slice.label}-${index}`} style={styles.legendRow}>
            <View style={[styles.swatch, { backgroundColor: slice.color ?? CHART_COLORS[index % CHART_COLORS.length] }]} />
            <Text style={styles.legendLabel} numberOfLines={1}>
              {slice.label}
            </Text>
            <Text style={styles.legendValue}>{format ? format(slice.value) : String(slice.value)}</Text>
            <Text style={styles.legendShare}>{share}%</Text>
          </View>
        );
      })}
    </View>
  );
}

export function DonutCard({
  title,
  hint,
  slices,
  centerValue,
  centerLabel,
  format,
}: {
  title: string;
  hint?: string;
  slices: Slice[];
  centerValue?: string;
  centerLabel?: string;
  format?: (value: number) => string;
}) {
  const { width } = useWindowDimensions();
  const stacked = width < 420;
  const empty = slices.every((slice) => slice.value <= 0);

  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>{title}</Text>
      {hint ? <Text style={styles.cardHint}>{hint}</Text> : null}
      {empty ? (
        <Text style={styles.empty}>No data for this period.</Text>
      ) : (
        <View style={[styles.chartRow, stacked && { flexDirection: "column", alignItems: "center" }]}>
          <Donut
            slices={slices}
            size={stacked ? 132 : 148}
            centerValue={centerValue}
            centerLabel={centerLabel}
          />
          <ChartLegend slices={slices} format={format} />
        </View>
      )}
    </View>
  );
}

export function ColumnChart({
  values,
  labels,
  height = 110,
}: {
  values: number[];
  labels: string[];
  height?: number;
}) {
  const max = Math.max(1, ...values);
  return (
    <View style={[styles.columns, { height }]}>
      {values.map((value, index) => {
        const ratio = Math.max(0.03, value / max);
        const last = index === values.length - 1;
        return (
          <View key={`${labels[index] ?? index}-${index}`} style={styles.columnSlot}>
            <View
              style={[
                styles.column,
                { height: `${Math.round(ratio * 100)}%` as `${number}%` },
                last && { backgroundColor: ws.gold400 },
              ]}
            />
            <Text style={styles.columnLabel} numberOfLines={1}>
              {labels[index] ?? ""}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: ws.white,
    borderRadius: ws.radiusLg,
    borderWidth: 1,
    borderColor: ws.glassBorderSoft,
    padding: 16,
    gap: 4,
  },
  cardTitle: { color: ws.ink, fontSize: 15, fontWeight: "700" },
  cardHint: { color: ws.inkMuted, fontSize: 11, marginTop: 2 },
  empty: { color: ws.inkMuted, fontSize: 12, marginTop: 10 },
  chartRow: { flexDirection: "row", alignItems: "center", gap: 16, marginTop: 12 },
  center: { alignItems: "center", justifyContent: "center" },
  centerValue: { color: ws.ink, fontSize: 16, fontWeight: "700" },
  centerLabel: { color: ws.inkMuted, fontSize: 10, marginTop: 2 },
  legendRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  swatch: { width: 10, height: 10, borderRadius: 3 },
  legendLabel: { color: ws.ink, fontSize: 12, flex: 1, minWidth: 0 },
  legendValue: { color: ws.ink, fontSize: 12, fontWeight: "600" },
  legendShare: { color: ws.inkFaint, fontSize: 11, width: 36, textAlign: "right" },
  columns: { flexDirection: "row", alignItems: "flex-end", gap: 4, marginTop: 12 },
  columnSlot: { flex: 1, alignItems: "center", height: "100%", justifyContent: "flex-end", gap: 4 },
  column: { width: "100%", maxWidth: 26, backgroundColor: ws.navy800, borderRadius: 5 },
  columnLabel: { color: ws.inkFaint, fontSize: 9 },
});
