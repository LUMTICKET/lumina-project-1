import { useCallback, useEffect, useRef, useState } from "react";
import { useSkeletonOnce } from "../components/workspace/Skeleton";
import {
  getEvent,
  listAuditLog,
  listEvents,
  listPayments,
  listTeamInvitations,
  type AuditEntry,
  type EventDetail,
  type EventSummary,
  type PaymentRecord,
  type TeamInvitation,
} from "./api";

export type DashboardSource = "events" | "payments" | "invitations" | "audit";

export interface DashboardData {
  loading: boolean;
  events: EventSummary[];
  /** Full listing detail (with ticket types) per published event id. */
  details: Record<string, EventDetail>;
  payments: PaymentRecord[];
  invitations: TeamInvitation[];
  audit: AuditEntry[];
  /** One message per source that failed; sources fail independently. */
  errors: Partial<Record<DashboardSource, string>>;
  reload: () => void;
}

type Result<T> = { key: DashboardSource; value: T[]; error?: string };

/**
 * Loads every dashboard data source for a business profile in parallel. A
 * failing endpoint degrades to an empty list plus an error message instead of
 * blanking the whole dashboard.
 */
export function useDashboardData(
  token: string,
  businessProfileId: number | string | null | undefined,
): DashboardData {
  const [data, setData] = useState<Omit<DashboardData, "loading" | "reload">>({
    events: [],
    details: {},
    payments: [],
    invitations: [],
    audit: [],
    errors: {},
  });
  const [loading, setLoading] = useState(Boolean(businessProfileId));
  const loadedFor = useRef<string | null>(null);
  const [nonce, setNonce] = useState(0);

  const reload = useCallback(() => setNonce((n) => n + 1), []);

  useEffect(() => {
    if (!businessProfileId) {
      setLoading(false);
      loadedFor.current = null;
      return;
    }
    let cancelled = false;
    // Only the first load shows loading. Polls and reloads keep the screen as is.
    const key = String(businessProfileId);
    if (loadedFor.current !== key) setLoading(true);

    async function pick<T>(key: DashboardSource, load: () => Promise<T[]>): Promise<Result<T>> {
      try {
        return { key, value: await load() };
      } catch (error) {
        return {
          key,
          value: [],
          error: error instanceof Error ? error.message : "Request failed.",
        };
      }
    }

    (async () => {
      const results = await Promise.all([
        pick("events", () => listEvents(token, businessProfileId)),
        pick("payments", () => listPayments(token, businessProfileId)),
        pick("invitations", () => listTeamInvitations(token, businessProfileId)),
        pick("audit", () => listAuditLog(token, businessProfileId)),
      ]);
      if (cancelled) return;

      const [events, payments, invitations, audit] = results;

      // The list endpoint omits ticket types; fetch each listing's detail in
      // parallel so sold/capacity numbers come from the real remaining counts.
      const details: Record<string, EventDetail> = {};
      await Promise.all(
        events.value.map(async (event) => {
          try {
            const detail = await getEvent(token, event.id);
            if (detail && !cancelled) details[String(event.id)] = detail;
          } catch {
            // A missing detail should not blank the dashboard.
          }
        }),
      );
      if (cancelled) return;

      setData({
        events: events.value,
        details,
        payments: payments.value,
        invitations: invitations.value,
        audit: audit.value,
        errors: Object.fromEntries(
          results.filter((r) => r.error).map((r) => [r.key, r.error]),
        ),
      });
      loadedFor.current = key;
      setLoading(false);
    })();

    const timer = setInterval(() => setNonce((n) => n + 1), 15000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [token, businessProfileId, nonce]);

  const showSkeleton = useSkeletonOnce(loading);
  return { ...data, loading: showSkeleton, reload };
}
