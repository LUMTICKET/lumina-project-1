import { useEffect, useState } from "react";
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
  updateBusinessProfile,
  listTeamInvitations,
  listTeamRoles,
  type TeamInvitation,
  type TeamRole,
} from "../../lib/api";
import { formatPrice, formatShortDate } from "../../lib/format";
import { useDashboardData } from "../../lib/useDashboardData";
import { EmptyNote, PageHeader, Pill, StatCard, StatusPill } from "./ui";
import { BusinessDocuments } from "./BusinessDocuments";
import { METHOD_LABEL, ws } from "./theme";

/* -------------------------------- finance ------------------------------- */

export function FinancePanel({ session }: { session: WorkspaceSession }) {
  const { token, profile } = session;
  const data = useDashboardData(token, profile?.id ?? null);
  const payments = data.payments;
  const paid = payments.filter((p) => p.status === "succeeded");
  const ticketSales = paid.filter((p) => p.paymentType === "ticket-purchase");
  const fees = paid.filter((p) => p.paymentType === "publishing-fee");
  const currency = payments.find((p) => p.currency)?.currency ?? "MWK";
  const sum = (rows: typeof payments) => rows.reduce((n, p) => n + Number(p.amount || 0), 0);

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

      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
        <StatCard label="Ticket sales" value={formatPrice(sum(ticketSales), currency)} featured />
        <StatCard label="Publishing fees" value={formatPrice(sum(fees), currency)} />
        <StatCard label="Pending" value={String(payments.filter((p) => p.status !== "succeeded").length)} />
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Payments</Text>
        {data.loading ? <Text style={styles.muted}>Loading payments…</Text> : null}
        {data.errors.payments ? <Text style={styles.error}>{data.errors.payments}</Text> : null}
        {!data.loading && payments.length === 0 ? <EmptyNote>{"No payments yet."}</EmptyNote> : null}
        <View style={{ gap: 8, marginTop: 12 }}>
          {payments.slice(0, 40).map((payment) => (
            <View key={String(payment.id)} style={styles.row}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.rowTitle}>
                  {payment.paymentType === "publishing-fee"
                    ? "Publishing fee"
                    : payment.paymentType === "ticket-purchase"
                      ? "Ticket purchase"
                      : "Payment"}
                </Text>
                <Text style={styles.rowMeta}>
                  {METHOD_LABEL[payment.method ?? ""] ?? payment.method ?? "—"} ·{" "}
                  {formatShortDate(payment.paidAt)}
                </Text>
              </View>
              <View style={{ alignItems: "flex-end", gap: 5 }}>
                <Text style={styles.rowAmount}>{formatPrice(Number(payment.amount || 0), payment.currency ?? currency)}</Text>
                <StatusPill status={payment.status ?? "pending"} />
              </View>
            </View>
          ))}
        </View>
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

  async function load() {
    if (!profile) return;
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
        ) : (
          <Text style={styles.muted}>No custom roles yet. The invitation uses the default role.</Text>
        )}

        {error ? <Text style={styles.error}>{error}</Text> : null}
        {notice ? <Text style={styles.notice}>{notice}</Text> : null}

        <Pressable onPress={invite} disabled={busy} style={[styles.primaryBtn, busy && { opacity: 0.6 }]}>
          {busy ? <ActivityIndicator color={ws.navy950} /> : <Text style={styles.primaryText}>Send invitation</Text>}
        </Pressable>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Invitations</Text>
        {invitations.length === 0 ? <EmptyNote>{"No invitations yet."}</EmptyNote> : null}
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

      {roles.length > 0 ? (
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
        {data.loading ? <Text style={styles.muted}>Loading activity…</Text> : null}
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

export function ProfilePanel({ session }: { session: WorkspaceSession }) {
  const { token, profile, reloadProfile } = session;
  const [businessName, setBusinessName] = useState(profile?.businessName ?? "");
  const [tradingName, setTradingName] = useState(String(profile?.tradingName ?? ""));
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
        tradingName: tradingName.trim(),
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

  return (
    <View style={{ gap: 16 }}>
      <PageHeader
        title="Business profile"
        description="This is the business the API checks before you can sell."
        action={
          <Pill
            label={profile ? (profile.isVerified ? "Verified" : "In review") : "Not set up"}
            tone={profile ? (profile.isVerified ? "success" : "gold") : "neutral"}
          />
        }
      />

      <View style={styles.card}>
        <Text style={styles.label}>Registered name</Text>
        <TextInput value={businessName} onChangeText={setBusinessName} placeholder="Registered name" placeholderTextColor="#8a97a8" style={styles.input} />

        <Text style={styles.label}>Trading name</Text>
        <TextInput value={tradingName} onChangeText={setTradingName} placeholder="Name customers see" placeholderTextColor="#8a97a8" style={styles.input} />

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
          {busy ? <ActivityIndicator color={ws.gold500} /> : <Text style={styles.primaryText}>{profile ? "Save changes" : "Create profile"}</Text>}
        </Pressable>
      </View>

      {profile ? (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Upload documents</Text>
          <Text style={[styles.muted, { marginBottom: 10 }]}>
            Add or replace your verification documents. They are reviewed with your business profile.
          </Text>
          <BusinessDocuments profileId={profile.id} />
        </View>
      ) : null}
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
    minHeight: 44,
    paddingVertical: 12,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 18,
  },
  primaryText: { color: ws.ink, fontSize: 14, fontWeight: "600" },
});
