import { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import type { WorkspaceSession } from "../../hooks/useWorkspaceSession";
import {
  createBusinessProfile,
  createTeamInvitation,
  createTeamRole,
  updateBusinessProfile,
  listCommissionInvoices,
  listTeamInvitations,
  listTeamRoles,
  type CommissionInvoice,
  type TeamInvitation,
  type TeamRole,
} from "../../lib/api";
import { formatPrice, formatShortDate } from "../../lib/format";
import { useDashboardData } from "../../lib/useDashboardData";
import { EmptyNote, PageHeader, Pill, StatCard, StatusPill } from "./ui";
import { METHOD_LABEL, ws } from "./theme";
import { SkeletonList, SkeletonStats, useSkeletonOnce } from "./Skeleton";

/* -------------------------------- finance ------------------------------- */

export function FinancePanel({
  session,
  onOpenPayments,
}: {
  session: WorkspaceSession;
  onOpenPayments?: () => void;
}) {
  const { token, profile } = session;
  const data = useDashboardData(token, profile?.id ?? null);

  const [invoices, setInvoices] = useState<CommissionInvoice[]>([]);
  const [owed, setOwed] = useState(0);
  const [commissionCurrency, setCommissionCurrency] = useState("MWK");
  const [invoicesLoading, setInvoicesLoading] = useState(Boolean(profile));
  const showInvoicesLoading = useSkeletonOnce(invoicesLoading);
  const [invoicesError, setInvoicesError] = useState("");

  useEffect(() => {
    if (!profile) {
      setInvoicesLoading(false);
      return;
    }
    let alive = true;
    setInvoicesError("");
    listCommissionInvoices()
      .then((result) => {
        if (!alive) return;
        setInvoices(result.invoices);
        setOwed(result.totalOwed);
        setCommissionCurrency(result.currency);
      })
      .catch((err) => {
        if (alive) {
          setInvoicesError(err instanceof Error ? err.message : "Could not load commission invoices.");
        }
      })
      .finally(() => {
        if (alive) setInvoicesLoading(false);
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile?.id]);

  const payments = data.payments;
  const paid = payments.filter((p) => p.status === "succeeded");
  const ticketSales = paid.filter((p) => p.paymentType === "ticket-purchase");
  const fees = paid.filter((p) => p.paymentType === "publishing-fee");
  const currency = payments.find((p) => p.currency)?.currency ?? "MWK";
  const sum = (rows: typeof payments) => rows.reduce((n, p) => n + Number(p.amount || 0), 0);

  // Payment history: searchable rows, five per page, with next/previous arrows.
  const PAGE_SIZE = 5;
  const [payQuery, setPayQuery] = useState("");
  const [payPage, setPayPage] = useState(0);

  const searchablePayments = useMemo(
    () =>
      payments.map((payment) => {
        const label =
          payment.paymentType === "publishing-fee"
            ? "Publishing fee"
            : payment.paymentType === "ticket-purchase"
              ? "Ticket purchase"
              : "Payment";
        const method = METHOD_LABEL[payment.method ?? ""] ?? payment.method ?? "";
        const status = payment.status ?? "pending";
        const date = formatShortDate(payment.paidAt);
        const amountText = formatPrice(Number(payment.amount || 0), payment.currency ?? currency);
        return {
          payment,
          label,
          method,
          date,
          text: `${label} ${method} ${status} ${date} ${amountText} ${payment.amount ?? ""}`.toLowerCase(),
        };
      }),
    [payments, currency],
  );

  const filteredPayments = useMemo(() => {
    const query = payQuery.trim().toLowerCase();
    if (!query) return searchablePayments;
    return searchablePayments.filter((row) => row.text.includes(query));
  }, [searchablePayments, payQuery]);

  const pageCount = Math.max(1, Math.ceil(filteredPayments.length / PAGE_SIZE));
  const page = Math.min(payPage, pageCount - 1);
  const visiblePayments = filteredPayments.slice(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE);

  if (!profile) {
    return (
      <View style={{ gap: 16 }}>
        <PageHeader title="Finance & settlements" description="Payments, fees and settlements for your business." />
        <EmptyNote>{"Complete your business profile to see your payments."}</EmptyNote>
      </View>
    );
  }

  return (
    <View style={{ gap: 16 }}>
      <PageHeader title="Finance & settlements" description="Payments, fees and settlements for your business." />

      {data.loading || showInvoicesLoading ? <SkeletonStats /> : null}
      {!(data.loading || showInvoicesLoading) ? (
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
        <StatCard label="Ticket sales" value={formatPrice(sum(ticketSales), currency)} featured />
        <StatCard label="Publishing fees" value={formatPrice(sum(fees), currency)} />
        <StatCard label="Pending" value={String(payments.filter((p) => p.status !== "succeeded").length)} />
        <StatCard
          label="Commission owed"
          value={formatPrice(owed, commissionCurrency)}
          hint={owed > 0 ? "Settle it from Settings → Payments" : "Nothing due"}
          warning={owed > 0}
        />
      </View>
      ) : null}

      <View style={styles.card}>
        <View style={styles.cardHeadRow}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.cardTitle}>Commission invoices</Text>
            <Text style={styles.cardSub}>
              Lumticket's fee on ticket sales you collected in your own account.
            </Text>
          </View>
          {onOpenPayments ? (
            <Pressable onPress={onOpenPayments} style={styles.linkBtn}>
              <Text style={styles.linkBtnText}>Pay in Settings</Text>
            </Pressable>
          ) : null}
        </View>

        { showInvoicesLoading ? <SkeletonList /> : null }
        {invoicesError ? <Text style={styles.error}>{invoicesError}</Text> : null}

        {!invoicesLoading && !invoicesError && invoices.length === 0 ? (
          <EmptyNote>
            {"No commission invoice yet. One is made from your first sale in your own account."}
          </EmptyNote>
        ) : null}

        <View style={{ gap: 8, marginTop: 12 }}>
          {invoices.map((invoice) => {
            const open = invoice.status !== "paid" && invoice.status !== "void";
            return (
              <View key={invoice.id} style={[styles.invoiceRow, open && styles.invoiceRowOpen]}>
                <View style={styles.invoiceMain}>
                  <Text style={styles.invoiceNumber}>{invoice.invoiceNumber}</Text>
                  <Text style={styles.invoiceMeta}>
                    {formatShortDate(invoice.periodStart)} – {formatShortDate(invoice.periodEnd)} ·{" "}
                    {invoice.lines.length} sale{invoice.lines.length === 1 ? "" : "s"} ·{" "}
                    {Number(invoice.commissionRate)}%
                  </Text>
                </View>
                <View style={styles.invoiceSide}>
                  <Text style={styles.invoiceAmount}>
                    {formatPrice(invoice.amount, invoice.currency)}
                  </Text>
                  <Pill
                    label={
                      invoice.status === "paid"
                        ? "Paid"
                        : invoice.status === "void"
                          ? "Void"
                          : invoice.status === "sent"
                            ? "Awaiting payment"
                            : "Open"
                    }
                    tone={invoice.status === "paid" ? "success" : invoice.status === "void" ? "error" : "gold"}
                  />
                </View>
                {open && invoice.amount > 0 && onOpenPayments ? (
                  <Pressable onPress={onOpenPayments} style={styles.paySmall}>
                    <Text style={styles.paySmallText}>Pay</Text>
                  </Pressable>
                ) : null}
              </View>
            );
          })}
        </View>
      </View>

      <View style={styles.card}>
        <View style={styles.cardHeadRow}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.cardTitle}>Payments</Text>
            <Text style={styles.cardSub}>
              {filteredPayments.length} payment{filteredPayments.length === 1 ? "" : "s"}
              {payQuery.trim() ? ` matching “${payQuery.trim()}”` : " in total"}
            </Text>
          </View>
        </View>

        <View style={styles.searchBox}>
          <Text style={styles.searchGlyph}>⌕</Text>
          <TextInput
            value={payQuery}
            onChangeText={(value) => {
              setPayQuery(value);
              setPayPage(0);
            }}
            placeholder="Search by type, method, status or date"
            placeholderTextColor="#8a97a8"
            style={styles.searchInput}
            autoCorrect={false}
          />
          {payQuery ? (
            <Pressable onPress={() => { setPayQuery(""); setPayPage(0); }} style={styles.searchClear}>
              <Text style={styles.searchClearText}>×</Text>
            </Pressable>
          ) : null}
        </View>

        { data.loading ? <SkeletonList /> : null }
        {data.errors.payments ? <Text style={styles.error}>{data.errors.payments}</Text> : null}
        {!data.loading && payments.length === 0 ? <EmptyNote>{"No payments yet."}</EmptyNote> : null}
        {!data.loading && payments.length > 0 && filteredPayments.length === 0 ? (
          <Text style={styles.muted}>No payment matches your search.</Text>
        ) : null}

        <View style={{ gap: 8, marginTop: 12 }}>
          {visiblePayments.map(({ payment, label, method, date }) => (
            <View key={String(payment.id)} style={styles.row}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.rowTitle}>{label}</Text>
                <Text style={styles.rowMeta}>
                  {method || "—"} · {date}
                </Text>
              </View>
              <View style={{ alignItems: "flex-end", gap: 5 }}>
                <Text style={styles.rowAmount}>{formatPrice(Number(payment.amount || 0), payment.currency ?? currency)}</Text>
                <StatusPill status={payment.status ?? "pending"} />
              </View>
            </View>
          ))}
        </View>

        {filteredPayments.length > PAGE_SIZE ? (
          <View style={styles.pager}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Previous page"
              disabled={page === 0}
              onPress={() => setPayPage(Math.max(page - 1, 0))}
              style={[styles.pageBtn, page === 0 && styles.pageBtnOff]}
            >
              <Text style={[styles.pageArrow, page === 0 && styles.pageArrowOff]}>‹</Text>
            </Pressable>
            <Text style={styles.pageLabel}>
              Page {page + 1} of {pageCount}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Next page"
              disabled={page >= pageCount - 1}
              onPress={() => setPayPage(Math.min(page + 1, pageCount - 1))}
              style={[styles.pageBtn, page >= pageCount - 1 && styles.pageBtnOff]}
            >
              <Text style={[styles.pageArrow, page >= pageCount - 1 && styles.pageArrowOff]}>›</Text>
            </Pressable>
          </View>
        ) : null}
      </View>
    </View>
  );
}

/* --------------------------------- team --------------------------------- */

export function TeamPanel({ session }: { session: WorkspaceSession }) {
  const { token, profile } = session;
  const [roles, setRoles] = useState<TeamRole[]>([]);
  const [invitations, setInvitations] = useState<TeamInvitation[]>([]);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [roleId, setRoleId] = useState<string | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(Boolean(profile));
  const showLoading = useSkeletonOnce(loading);

  async function load() {
    if (!profile) { setLoading(false); return; }
    setError("");
    try {
      const [nextRoles, nextInvitations] = await Promise.all([
        listTeamRoles(token, profile.id),
        listTeamInvitations(token, profile.id),
      ]);
      setRoles(nextRoles);
      setInvitations(nextInvitations);
      if (!roleId && nextRoles[0]) setRoleId(String(nextRoles[0].id));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load your team.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile?.id]);

  async function invite() {
    if (!profile) return;
    setError("");
    setNotice("");
    if (!name.trim() || !email.trim()) {
      setError("Add the person's name and email.");
      return;
    }
    setBusy(true);
    try {
      await createTeamInvitation(token, {
        businessProfileId: profile.id,
        email: email.trim().toLowerCase(),
        name: name.trim(),
        ...(roleId ? { roleId } : {}),
      });
      setNotice(`Invitation sent to ${email.trim()}.`);
      setName("");
      setEmail("");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send the invitation.");
    } finally {
      setBusy(false);
    }
  }

  const EVENT_ROLE_SUGGESTIONS = [
    { name: "Event manager", description: "Manage assigned events", permissions: ["view-events", "process-bookings"] },
    { name: "Ticket scanner", description: "Scan and validate tickets at the gate", permissions: ["validate-tickets"] },
    { name: "Sales agent", description: "Register authorised ticket sales", permissions: ["sell-at-pos"] },
    { name: "Finance officer", description: "View financial reports", permissions: ["view-finance"] },
  ] as const;

  async function seedEventRoles() {
    if (!profile) return;
    setError("");
    setNotice("");
    setBusy(true);
    try {
      const existing = new Set(roles.map((r) => r.name.trim().toLowerCase()));
      for (const suggestion of EVENT_ROLE_SUGGESTIONS) {
        if (!existing.has(suggestion.name.toLowerCase())) {
          await createTeamRole(token, {
            businessProfileId: profile.id,
            name: suggestion.name,
            description: suggestion.description,
            permissions: [...suggestion.permissions],
          });
        }
      }
      setNotice("Event staff roles are ready. Pick one when you invite a person.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add the event staff roles.");
    } finally {
      setBusy(false);
    }
  }

  if (!profile) {
    return (
      <View style={{ gap: 16 }}>
        <PageHeader title="Team" description="Invite staff and set what they can do." />
        <EmptyNote>{"Complete your business profile before inviting team members."}</EmptyNote>
      </View>
    );
  }

  return (
    <View style={{ gap: 16 }}>
      <PageHeader title="Team" description="Invite staff and set what they can do." />

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Invite a team member</Text>
        <TextInput value={name} onChangeText={setName} placeholder="Full name" placeholderTextColor="#8a97a8" style={styles.input} />
        <TextInput
          value={email}
          onChangeText={setEmail}
          placeholder="Email"
          placeholderTextColor="#8a97a8"
          autoCapitalize="none"
          keyboardType="email-address"
          style={styles.input}
        />
        {roles.length > 0 ? (
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 10 }}>
            {roles.map((role) => {
              const active = roleId === String(role.id);
              return (
                <Pressable key={String(role.id)} onPress={() => setRoleId(String(role.id))} style={[styles.choice, active && styles.choiceActive]}>
                  <Text style={[styles.choiceText, active && { color: ws.navy950 }]}>{role.name}</Text>
                </Pressable>
              );
            })}
          </View>
        ) : loading ? null : (
          <Text style={styles.muted}>No custom roles yet. The invitation uses the default role.</Text>
        )}

        <Pressable onPress={() => void seedEventRoles()} disabled={busy} style={[styles.choice, busy && { opacity: 0.6 }]}>
          <Text style={styles.choiceText}>Add event staff roles</Text>
        </Pressable>
        <Text style={styles.muted}>Adds Event manager, Ticket scanner, Sales agent and Finance officer (once).</Text>

        {error ? <Text style={styles.error}>{error}</Text> : null}
        {notice ? <Text style={styles.notice}>{notice}</Text> : null}

        <Pressable onPress={invite} disabled={busy} style={[styles.primaryBtn, busy && { opacity: 0.6 }]}>
          {busy ? <ActivityIndicator color={ws.navy950} /> : <Text style={styles.primaryText}>Send invitation</Text>}
        </Pressable>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Invitations</Text>
        {showLoading ? <SkeletonList /> : null}
        {!loading && invitations.length === 0 ? <EmptyNote>{"No invitations yet."}</EmptyNote> : null}
        <View style={{ gap: 8, marginTop: 10 }}>
          {invitations.map((invitation) => (
            <View key={String(invitation.id)} style={styles.row}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.rowTitle}>{invitation.name || invitation.email}</Text>
                <Text style={styles.rowMeta}>{invitation.email}</Text>
              </View>
              <Pill
                label={invitation.status ?? "pending"}
                tone={invitation.status === "accepted" ? "success" : invitation.status === "expired" ? "error" : "gold"}
              />
            </View>
          ))}
        </View>
      </View>

      {showLoading ? (
        <View style={styles.card}><SkeletonList rows={2} /></View>
      ) : roles.length > 0 ? (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Roles</Text>
          <View style={{ gap: 8, marginTop: 10 }}>
            {roles.map((role) => (
              <View key={String(role.id)} style={styles.row}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.rowTitle}>{role.name}</Text>
                  <Text style={styles.rowMeta}>{role.description || (role.permissions ?? []).join(", ")}</Text>
                </View>
              </View>
            ))}
          </View>
        </View>
      ) : null}
    </View>
  );
}

/* --------------------------------- audit --------------------------------- */

export function AuditPanel({ session }: { session: WorkspaceSession }) {
  const data = useDashboardData(session.token, session.profile?.id ?? null);

  return (
    <View style={{ gap: 16 }}>
      <PageHeader title="Audit log" description="Every recorded action for your business." />
      <View style={styles.card}>
        { data.loading ? <SkeletonList /> : null }
        {data.errors.audit ? <Text style={styles.error}>{data.errors.audit}</Text> : null}
        {!data.loading && data.audit.length === 0 ? <EmptyNote>{"No recorded activity yet."}</EmptyNote> : null}
        <View style={{ gap: 8 }}>
          {data.audit.map((entry) => (
            <View key={String(entry.id)} style={styles.row}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.rowTitle}>{entry.action}</Text>
                <Text style={styles.rowMeta}>
                  {formatShortDate(entry.createdAt as string | undefined)}
                </Text>
              </View>
            </View>
          ))}
        </View>
      </View>
    </View>
  );
}

/* -------------------------------- profile -------------------------------- */

const COUNTRIES = ["MW", "ZM", "TZ", "ZA", "KE"];

export function ProfilePanel({
  session,
  embedded = false,
}: {
  session: WorkspaceSession;
  embedded?: boolean;
}) {
  const { token, profile, reloadProfile } = session;
  const [businessName, setBusinessName] = useState(profile?.businessName ?? "");
  const [email, setEmail] = useState(profile?.email ?? session.user?.email ?? "");
  const [phone, setPhone] = useState(profile?.phone ?? "");
  const [address, setAddress] = useState(profile?.address ?? "");
  const [city, setCity] = useState(profile?.city ?? "");
  const [country, setCountry] = useState(profile?.country ?? "MW");
  const [type, setType] = useState<"company" | "individual">(
    (profile?.type as "company" | "individual") ?? "company",
  );
  const [website, setWebsite] = useState(profile?.website ?? "");
  const [description, setDescription] = useState(profile?.description ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function save() {
    setError("");
    setNotice("");
    if (!businessName.trim() || !email.trim() || !phone.trim() || !address.trim() || !city.trim()) {
      setError("Business name, email, phone, address and city are required.");
      return;
    }
    setBusy(true);
    try {
      const payload = {
        businessName: businessName.trim(),
        email: email.trim(),
        phone: phone.trim(),
        address: address.trim(),
        city: city.trim(),
        country,
        type,
        website: website.trim(),
        description: description.trim(),
      };
      if (profile) await updateBusinessProfile(token, profile.id, payload);
      else await createBusinessProfile(token, payload);
      setNotice("Business profile saved.");
      await reloadProfile();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the profile.");
    } finally {
      setBusy(false);
    }
  }

  const statusPill = (
    <Pill
      label={profile ? (profile.isVerified ? "Verified" : "In review") : "Not set up"}
      tone={profile ? (profile.isVerified ? "success" : "gold") : "neutral"}
    />
  );

  return (
    <View style={{ gap: 16 }}>
      {embedded ? (
        <View style={styles.embeddedHead}>
          <Text style={styles.embeddedTitle}>Business details</Text>
          {statusPill}
        </View>
      ) : (
        <PageHeader
          title="Business profile"
          description="The details customers see, and what we use to verify your business."
          action={statusPill}
        />
      )}

      <View style={styles.card}>
        <Text style={styles.label}>Business name</Text>
        <TextInput value={businessName} onChangeText={setBusinessName} placeholder="Registered name" placeholderTextColor="#8a97a8" style={styles.input} />

        <Text style={styles.label}>Account type</Text>
        <View style={{ flexDirection: "row", gap: 8 }}>
          {(["company", "individual"] as const).map((option) => (
            <Pressable key={option} onPress={() => setType(option)} style={[styles.choice, type === option && styles.choiceActive]}>
              <Text style={[styles.choiceText, type === option && { color: ws.navy950 }]}>{option}</Text>
            </Pressable>
          ))}
        </View>

        <Text style={styles.label}>Email</Text>
        <TextInput value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" placeholder="business@example.com" placeholderTextColor="#8a97a8" style={styles.input} />

        <Text style={styles.label}>Phone</Text>
        <TextInput value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="+265…" placeholderTextColor="#8a97a8" style={styles.input} />

        <Text style={styles.label}>Address</Text>
        <TextInput value={address} onChangeText={setAddress} placeholder="Street address" placeholderTextColor="#8a97a8" style={styles.input} />

        <View style={{ flexDirection: "row", gap: 10 }}>
          <View style={{ flex: 1 }}>
            <Text style={styles.label}>City</Text>
            <TextInput value={city} onChangeText={setCity} placeholder="Lilongwe" placeholderTextColor="#8a97a8" style={styles.input} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.label}>Country</Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 2 }}>
              {COUNTRIES.map((code) => (
                <Pressable key={code} onPress={() => setCountry(code)} style={[styles.codePill, country === code && styles.choiceActive]}>
                  <Text style={[styles.choiceText, country === code && { color: ws.navy950 }]}>{code}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        </View>

        <Text style={styles.label}>Website (optional)</Text>
        <TextInput value={website} onChangeText={setWebsite} autoCapitalize="none" placeholder="https://…" placeholderTextColor="#8a97a8" style={styles.input} />

        <Text style={styles.label}>About (optional)</Text>
        <TextInput
          value={description}
          onChangeText={setDescription}
          multiline
          placeholder="What your business does"
          placeholderTextColor="#8a97a8"
          style={[styles.input, { height: 86, textAlignVertical: "top", paddingTop: 12 }]}
        />

        {error ? <Text style={styles.error}>{error}</Text> : null}
        {notice ? <Text style={styles.notice}>{notice}</Text> : null}

        <Pressable onPress={save} disabled={busy} style={[styles.primaryBtn, busy && { opacity: 0.6 }]}>
          {busy ? <ActivityIndicator color={ws.navy950} /> : <Text style={styles.primaryText}>{profile ? "Save changes" : "Create profile"}</Text>}
        </Pressable>
      </View>
    </View>
  );
}

/* ------------------------------ placeholders ----------------------------- */

export function SimplePanel({
  title,
  description,
  note,
}: {
  title: string;
  description: string;
  note: string;
}) {
  return (
    <View style={{ gap: 16 }}>
      <PageHeader title={title} description={description} />
      <View style={styles.card}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <Pill label="Not connected" tone="gold" />
        </View>
        <Text style={[styles.muted, { marginTop: 12, lineHeight: 20 }]}>{note}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: ws.glass,
    borderWidth: 1,
    borderColor: ws.glassBorderSoft,
    borderRadius: ws.radiusXl,
    padding: 18,
  },
  cardTitle: { color: ws.ink, fontSize: 15, fontWeight: "600" },
  cardHeadRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: 10,
  },
  cardSub: { color: ws.inkMuted, fontSize: 12, marginTop: 4, lineHeight: 17 },
  linkBtn: {
    borderRadius: ws.radiusFull,
    borderWidth: 1,
    borderColor: ws.gold500,
    backgroundColor: ws.gold100,
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  linkBtnText: { color: ws.navy950, fontSize: 11, fontWeight: "700" },
  invoiceRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 12,
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: ws.glassBorderSoft,
    borderRadius: ws.radiusMd,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  invoiceRowOpen: {
    backgroundColor: "#fffdf7",
    borderColor: "rgba(204,159,47,0.45)",
    borderLeftWidth: 3,
    borderLeftColor: ws.gold500,
  },
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 12,
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: ws.glassBorderSoft,
    borderRadius: ws.radiusFull,
    paddingHorizontal: 14,
    paddingVertical: 2,
  },
  searchGlyph: { color: ws.navy300, fontSize: 15 },
  searchInput: {
    flex: 1,
    minWidth: 0,
    height: 40,
    color: ws.ink,
    fontSize: 13,
  },
  searchClear: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#e8edf4",
  },
  searchClearText: { color: ws.inkMuted, fontSize: 14, lineHeight: 16 },
  pager: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 14,
    marginTop: 14,
  },
  pageBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: ws.glassBorder,
    backgroundColor: "#ffffff",
  },
  pageBtnOff: { opacity: 0.35 },
  pageArrow: { color: ws.ink, fontSize: 18, lineHeight: 20 },
  pageArrowOff: { color: ws.navy300 },
  pageLabel: { color: ws.inkMuted, fontSize: 12, fontWeight: "600" },
  invoiceMain: { flex: 1, minWidth: 150 },
  invoiceNumber: { color: ws.ink, fontSize: 13, fontWeight: "700" },
  invoiceMeta: { color: ws.navy300, fontSize: 11, marginTop: 3 },
  invoiceSide: { alignItems: "flex-end", gap: 5 },
  invoiceAmount: { color: ws.ink, fontSize: 14, fontWeight: "700" },
  paySmall: {
    borderRadius: ws.radiusFull,
    backgroundColor: ws.navy950,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  paySmallText: { color: ws.white, fontSize: 12, fontWeight: "700" },
  embeddedHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  embeddedTitle: { color: ws.ink, fontSize: 17, fontWeight: "700" },
  muted: { color: ws.inkMuted, fontSize: 12, marginTop: 8 },
  error: {
    color: "#b3261e",
    backgroundColor: ws.errorSurface,
    borderRadius: ws.radiusMd,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 12,
    marginTop: 10,
  },
  notice: {
    color: ws.success,
    backgroundColor: ws.successSurface,
    borderRadius: ws.radiusMd,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 12,
    marginTop: 10,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: ws.glassBorderSoft,
    borderRadius: ws.radiusMd,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  rowTitle: { color: ws.ink, fontSize: 13, fontWeight: "600" },
  rowMeta: { color: ws.navy300, fontSize: 11, marginTop: 3 },
  rowAmount: { color: ws.ink, fontSize: 13, fontWeight: "700" },
  input: {
    height: 44,
    borderRadius: ws.radiusMd,
    borderWidth: 1,
    borderColor: ws.glassBorder,
    backgroundColor: "#ffffff",
    paddingHorizontal: 12,
    color: ws.ink,
    fontSize: 14,
    marginTop: 6,
  },
  label: { color: ws.navy300, fontSize: 11, fontWeight: "600", marginTop: 14 },
  choice: {
    borderRadius: ws.radiusFull,
    borderWidth: 1,
    borderColor: ws.glassBorder,
    paddingHorizontal: 14,
    paddingVertical: 7,
    backgroundColor: "#ffffff",
  },
  choiceActive: { backgroundColor: ws.gold500, borderColor: ws.gold500 },
  choiceText: { color: ws.ink, fontSize: 12, fontWeight: "600", textTransform: "capitalize" },
  codePill: {
    borderRadius: ws.radiusFull,
    borderWidth: 1,
    borderColor: ws.glassBorder,
    paddingHorizontal: 10,
    paddingVertical: 7,
    backgroundColor: "#ffffff",
  },
  primaryBtn: {
    backgroundColor: ws.gold500,
    borderRadius: ws.radiusFull,
    paddingVertical: 13,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 18,
  },
  primaryText: { color: ws.navy950, fontSize: 13, fontWeight: "700" },
});
