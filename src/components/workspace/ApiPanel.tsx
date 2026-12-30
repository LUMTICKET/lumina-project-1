import { clearApiCache } from "../../lib/api";
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";
import { Text } from "./AppText";
import { loadSource, type ApiSource } from "../../lib/endpoints";
import { formatShortDate } from "../../lib/format";
import { Btn, EmptyNote, PageHeader, Pill } from "./ui";
import { ws } from "./theme";

interface SourceState {
  items: Record<string, unknown>[];
  loading: boolean;
  error?: string;
}

const TITLE_KEYS = ["title", "name", "reference", "action", "label", "email", "businessName", "origin"];
const SKIP_KEYS = new Set(["id", "createdAt", "updatedAt", "metadata", "password", "token", "userId", "businessProfileId"]);
const META_KEYS = [
  "status",
  "category",
  "type",
  "route",
  "origin",
  "destination",
  "location",
  "city",
  "country",
  "phone",
  "email",
  "role",
  "amount",
  "price",
  "currency",
  "startsAt",
  "departureAt",
  "createdAt",
  "scheduledAt",
];

function asText(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (Array.isArray(value)) return value.map(asText).filter(Boolean).join(", ");
  return "";
}

function hasTitle(item: Record<string, unknown>) {
  return TITLE_KEYS.some((key) => Boolean(asText(item[key])));
}

function titleOf(item: Record<string, unknown>) {
  for (const key of TITLE_KEYS) {
    const text = asText(item[key]);
    if (text) return text;
  }
  const first = Object.entries(item).find(([key, value]) => !SKIP_KEYS.has(key) && asText(value));
  return first ? asText(first[1]) : "Record";
}

function metaOf(item: Record<string, unknown>) {
  const parts: string[] = [];
  for (const key of META_KEYS) {
    const text = asText(item[key]);
    if (!text || parts.includes(text)) continue;
    if (/date|At$/.test(key)) {
      const date = formatShortDate(text);
      if (date && date !== text) parts.push(date);
      continue;
    }
    parts.push(text);
    if (parts.length >= 4) break;
  }
  return parts.join(" · ");
}

function statusOf(item: Record<string, unknown>) {
  const status = asText(item.status || item.state);
  return status;
}

function toneFor(status: string): "success" | "error" | "gold" | "info" {
  const value = status.toLowerCase();
  if (["active", "paid", "sent", "approved", "verified", "completed", "delivered", "accepted", "open", "live", "published", "succeeded"].includes(value)) {
    return "success";
  }
  if (["failed", "rejected", "cancelled", "expired", "suspended", "blocked", "closed", "refunded"].includes(value)) {
    return "error";
  }
  if (["pending", "review", "in_review", "in-review", "needs-details", "awaiting", "processing", "draft", "held"].includes(value)) {
    return "gold";
  }
  return "info";
}

function detailRows(item: Record<string, unknown>) {
  return Object.entries(item)
    .filter(([key, value]) => !SKIP_KEYS.has(key) && asText(value) && key !== "status")
    .slice(0, 12);
}

function SourceBlock({ source }: { source: ApiSource }) {
  const [state, setState] = useState<SourceState>({ items: [], loading: true });
  const [openKey, setOpenKey] = useState<string | null>(null);

  const load = useCallback(async () => {
    setState((prev) => ({ ...prev, loading: true, error: undefined }));
    try {
      const items = await loadSource(source);
      setState({ items, loading: false });
    } catch (error) {
      setState({
        items: [],
        loading: false,
        error: error instanceof Error ? error.message : "Request failed.",
      });
    }
  }, [source.path]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <View style={styles.card}>
      <View style={styles.cardHead}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.cardTitle}>{source.label}</Text>
          <Text style={styles.path} numberOfLines={1}>
            {source.path}
          </Text>
        </View>
        <Pill label={state.loading ? "Loading" : `${state.items.length}`} tone="info" />
        <Pressable
          onPress={() => {
            clearApiCache();
            void load();
          }}
          style={styles.refresh}
        >
          <Text style={styles.refreshText}>Refresh</Text>
        </Pressable>
      </View>

      {state.error ? <Text style={styles.error}>{state.error}</Text> : null}
      {state.loading && state.items.length === 0 ? (
        <View style={{ paddingVertical: 20, alignItems: "center" }}>
          <ActivityIndicator color={ws.gold500} />
        </View>
      ) : null}

      {state.items.map((item, index) => {
        const key = String(item.id ?? index);
        const expanded = openKey === key || (state.items.length === 1 && !hasTitle(item));
        const status = statusOf(item);
        const meta = metaOf(item);
        return (
          <Pressable
            key={key}
            onPress={() => setOpenKey(expanded && openKey === key ? null : key)}
            style={styles.row}
          >
            <View style={{ flex: 1, minWidth: 0 }}>
              <View style={styles.rowTop}>
                <Text style={styles.rowTitle} numberOfLines={2}>
                  {titleOf(item)}
                </Text>
                {status ? <Pill label={status} tone={toneFor(status)} /> : null}
              </View>
              {meta ? <Text style={styles.rowMeta}>{meta}</Text> : null}

              {expanded ? (
                <View style={{ marginTop: 10, gap: 4 }}>
                  {detailRows(item).map(([field, value]) => (
                    <View key={field} style={styles.detailRow}>
                      <Text style={styles.detailKey}>{field}</Text>
                      <Text style={styles.detailValue} numberOfLines={2}>
                        {asText(value)}
                      </Text>
                    </View>
                  ))}
                </View>
              ) : null}
            </View>
            <Text style={styles.chevron}>{expanded ? "▴" : "▾"}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/**
 * A dashboard page backed by one or more API endpoints. Each endpoint loads on
 * its own, so one failing route never blanks the whole page.
 */
export function ApiPanel({
  title,
  description,
  sources,
  emptyLabel = "This section has no data yet.",
}: {
  title: string;
  description: string;
  sources: ApiSource[];
  emptyLabel?: string;
}) {
  const [nonce, setNonce] = useState(0);

  if (sources.length === 0) {
    return (
      <View style={{ gap: 14 }}>
        <PageHeader title={title} description={description} />
        <EmptyNote>{emptyLabel}</EmptyNote>
      </View>
    );
  }

  return (
    <View style={{ gap: 14 }}>
      <PageHeader
        title={title}
        description={description}
        action={
          <Btn label="Reload all" variant="outline" onPress={() => { clearApiCache(); setNonce((n) => n + 1); }} />
        }
      />
      {sources.map((source) => (
        <SourceBlock key={`${source.key}-${nonce}`} source={source} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: "#ffffff",
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 4,
  },
  cardHead: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    flexWrap: "wrap",
    paddingVertical: 10,
    paddingHorizontal: 6,
    borderBottomWidth: 1,
    borderBottomColor: "#e3e7ef",
  },
  cardTitle: { color: ws.ink, fontSize: 15, fontWeight: "600" },
  path: { color: ws.inkMuted, fontSize: 11, marginTop: 2 },
  refresh: {
    minHeight: 36,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: ws.glassBorder,
    paddingHorizontal: 14,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#ffffff",
  },
  refreshText: { color: ws.navy950, fontSize: 12, fontWeight: "600" },
  error: {
    color: ws.error,
    backgroundColor: ws.errorSurface,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 12,
    marginVertical: 8,
  },
  row: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    paddingVertical: 11,
    paddingHorizontal: 6,
    borderBottomWidth: 1,
    borderBottomColor: "#eef1f7",
  },
  rowTop: { flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" },
  rowTitle: { color: ws.ink, fontSize: 13, fontWeight: "600", flexShrink: 1 },
  rowMeta: { color: ws.inkMuted, fontSize: 11, marginTop: 4, lineHeight: 15 },
  chevron: { color: ws.inkMuted, fontSize: 11, marginTop: 3 },
  detailRow: { flexDirection: "row", gap: 8 },
  detailKey: { color: ws.inkMuted, fontSize: 11, width: 96 },
  detailValue: { color: ws.ink, fontSize: 11, flex: 1, minWidth: 0 },
});
