import { LEVEL_LABEL, OWNER_ONLY_TABS, removeInvitation, resendInvitation } from "../../lib/invitations";
import { useEffect, useState } from "react";
import { Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import { Text } from "./AppText";
import type { WorkspaceSession } from "../../hooks/useWorkspaceSession";
import {
  createBusinessProfile,
  createTeamInvitation,
  createTeamRole,
  updateBusinessProfile,
  listTeamInvitations,
  listTeamRoles,
  type TeamInvitation,
  type TeamRole,
} from "../../lib/api";
import { formatPrice, formatShortDate } from "../../lib/format";
import { WORKSPACE_NAV } from "../../lib/workspace-nav";
import { useDashboardData } from "../../lib/useDashboardData";
import {
  Btn,
  Chip,
  EmptyNote,
  FieldBox,
  FieldInput,
  PageHeader,
  Pill,
  StatCard,
  StatusPill,
  TableCard,
  tableStyles,
} from "./ui";
import { BusinessDocuments } from "./BusinessDocuments";
import { METHOD_LABEL, ws } from "./theme";

/* -------------------------------- finance ------------------------------- */

export function FinancePanel({ session }: { session: WorkspaceSession }) {
  const { token, profile } = session;
  const { width } = useWindowDimensions();
  const phone = width < 640;
  const data = useDashboardData(token, profile?.id ?? null);
  const payments = data.payments;
  const paid = payments.filter((p) => p.status === "succeeded");
  const ticketSales = paid.filter((p) => p.paymentType === "ticket-purchase");
  const fees = paid.filter((p) => p.paymentType === "publishing-fee");
  const currency = payments.find((p) => p.currency)?.currency ?? "MWK";
  const sum = (rows: typeof payments) => rows.reduce((n, p) => n + Number(p.amount || 0), 0);

  if (!profile) {
    return (
      <View style={{ gap: 14 }}>
        <PageHeader title="Finance & settlements" description="Payments, fees and settlements for your business." />
        <EmptyNote>{"Complete your business profile to see your payments."}</EmptyNote>
      </View>
    );
  }

  return (
    <View style={{ gap: 14 }}>
      <PageHeader title="Finance & settlements" description="Payments, fees and settlements for your business." />

      <View style={styles.statRow}>
        <StatCard label="Ticket sales" value={formatPrice(sum(ticketSales), currency)} />
        <StatCard label="Publishing fees" value={formatPrice(sum(fees), currency)} />
        <StatCard label="Pending" value={String(payments.filter((p) => p.status !== "succeeded").length)} />
      </View>

      {data.loading ? <Text style={styles.muted}>Loading payments…</Text> : null}
      {data.errors.payments ? <Text style={styles.error}>{data.errors.payments}</Text> : null}

      {!data.loading && payments.length === 0 ? (
        <EmptyNote>{"No payments yet."}</EmptyNote>
      ) : (
        payments.length > 0 && (
          <TableCard>
            {!phone && (
              <View style={tableStyles.headRow}>
                <Text style={[tableStyles.th, { flex: 0.9 }]}>Date</Text>
                <Text style={[tableStyles.th, { flex: 1.8 }]}>Payment</Text>
                <Text style={[tableStyles.th, { flex: 1.1 }]}>Method</Text>
                <Text style={[tableStyles.th, { flex: 1 }]}>Amount</Text>
                <Text style={[tableStyles.th, { flex: 0.9 }]}>Status</Text>
              </View>
            )}
            {payments.slice(0, 40).map((payment) => {
              const method = METHOD_LABEL[payment.method ?? ""] ?? payment.method ?? "—";
              const type =
                payment.paymentType === "publishing-fee"
                  ? "Publishing fee"
                  : payment.paymentType === "ticket-purchase"
                    ? "Ticket purchase"
                    : "Payment";
              return (
                <View key={String(payment.id)} style={tableStyles.row}>
                  {!phone && (
                    <Text style={[tableStyles.td, tableStyles.cell, { flex: 0.9 }]}>
                      {formatShortDate(payment.paidAt)}
                    </Text>
                  )}
                  <View style={[tableStyles.cell, { flex: 1.8 }]}>
                    <Text style={tableStyles.tdStrong}>{type}</Text>
                    {phone ? <Text style={tableStyles.tdHint}>{`${method} · ${formatShortDate(payment.paidAt)}`}</Text> : null}
                  </View>
                  {!phone && (
                    <Text style={[tableStyles.td, tableStyles.cell, { flex: 1.1 }]}>{method}</Text>
                  )}
                  <Text style={[tableStyles.tdStrong, tableStyles.cell, { flex: 1 }]}>
                    {formatPrice(Number(payment.amount || 0), payment.currency ?? currency)}
                  </Text>
                  <View style={[tableStyles.cell, { flex: 0.9, alignItems: "flex-start" }]}>
                    <StatusPill status={payment.status ?? "pending"} />
                  </View>
                </View>
              );
            })}
          </TableCard>
        )
      )}
    </View>
  );
}

/* --------------------------------- team --------------------------------- */

export function TeamPanel({ session }: { session: WorkspaceSession }) {
  const { token, profile, role: workspaceRole } = session;
  const { width } = useWindowDimensions();
  const phone = width < 640;
  const [roles, setRoles] = useState<TeamRole[]>([]);
  const [invitations, setInvitations] = useState<TeamInvitation[]>([]);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [roleNameInput, setRoleNameInput] = useState("");
  const [selectedRoleId, setSelectedRoleId] = useState<string | undefined>(undefined);
  const [selectedTabs, setSelectedTabs] = useState<string[]>([]);
  const [permissionLevel, setPermissionLevel] = useState("viewer");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [showInvite, setShowInvite] = useState(false);

  const navItems = (WORKSPACE_NAV[workspaceRole] ?? []).flatMap((group) => group.items)
    .filter((item) => !OWNER_ONLY_TABS.includes(item.slug));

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
      if (!selectedRoleId && nextRoles[0]) {
        setSelectedRoleId(String(nextRoles[0].id));
        setRoleNameInput(nextRoles[0].name);
        setSelectedTabs(Array.isArray(nextRoles[0].permissions) ? nextRoles[0].permissions : []);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load your team.");
    }
  }

  const [removing, setRemoving] = useState("");

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile?.id]);

  function toggleTab(slug: string) {
    setSelectedTabs((current) =>
      current.includes(slug) ? current.filter((item) => item !== slug) : [...current, slug],
    );
  }

  function pickRole(role: TeamRole) {
    setSelectedRoleId(String(role.id));
    setRoleNameInput(role.name);
    setSelectedTabs(Array.isArray(role.permissions) ? role.permissions : []);
  }

  async function invite() {
    if (!profile) return;
    setError("");
    setNotice("");
    if (!name.trim() || !email.trim()) {
      setError("Add the person's name and email.");
      return;
    }
    if (!roleNameInput.trim()) {
      setError("Add a role for this person.");
      return;
    }
    setBusy(true);
    try {
      // Reuse an existing role when the name matches; otherwise create a new
      // role that stores the chosen dashboard tabs as its permissions.
      let roleIdToUse = selectedRoleId;
      const matching = roles.find(
        (role) => role.name.toLowerCase() === roleNameInput.trim().toLowerCase(),
      );
      if (matching) {
        roleIdToUse = String(matching.id);
      } else {
        const created = await createTeamRole(token, {
          businessProfileId: profile.id,
          name: roleNameInput.trim(),
          permissions: selectedTabs,
        });
        if (created?.id) {
          roleIdToUse = String(created.id);
          setRoles((current) => [...current, created]);
        }
      }
      const sent = await createTeamInvitation(token, {
        tabs: selectedTabs,
        businessProfileId: profile.id,
        email: email.trim().toLowerCase(),
        name: name.trim(),
        ...(roleIdToUse ? { roleId: roleIdToUse } : {}),
        role: permissionLevel,
      });
      if (sent?.emailSent === false) setError(`Invitation saved, but the email to ${email.trim()} failed. Use Resend.`);
      else setNotice(`Invitation sent to ${email.trim()}.`);
      setName("");
      setEmail("");
      setRoleNameInput("");
      setSelectedRoleId(undefined);
      setSelectedTabs([]);
      setPermissionLevel("viewer");
      setShowInvite(false);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send the invitation.");
    } finally {
      setBusy(false);
    }
  }

  async function manage(task: () => Promise<string>) {
    setError("");
    setNotice("");
    try {
      const message = await task();
      await load();
      setNotice(message);
    } catch (err) {
      setError(err instanceof Error ? err.message : "The action did not complete.");
    }
  }

  function roleName(id?: string | number) {
    if (id === undefined || id === null || id === "") return "Default role";
    return roles.find((role) => String(role.id) === String(id))?.name ?? "Team member";
  }

  if (!profile) {
    return (
      <View style={{ gap: 14 }}>
        <PageHeader title="Team management" description="Invite staff and set what they can do." />
        <EmptyNote>{"Complete your business profile before inviting team members."}</EmptyNote>
      </View>
    );
  }

  return (
    <View style={{ gap: 14 }}>
      <PageHeader title="Team management" description="Invite staff and set what they can do." />

      <View style={styles.actionRow}>
        <Btn label="Invite team member" variant="gold" onPress={() => setShowInvite((open) => !open)} />
      </View>

      {notice ? <Text style={styles.notice}>{notice}</Text> : null}
      {error && !showInvite ? <Text style={styles.error}>{error}</Text> : null}

      {showInvite ? (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Invite and set permissions</Text>
          <View style={styles.fieldGrid}>
            <FieldBox label="Full name" style={{ width: phone ? "100%" : "48.9%" }}>
              <FieldInput value={name} onChangeText={setName} placeholder="Full name" />
            </FieldBox>
            <FieldBox label="Email" style={{ width: phone ? "100%" : "48.9%" }}>
              <FieldInput
                value={email}
                onChangeText={setEmail}
                placeholder="name@business.com"
                autoCapitalize="none"
                keyboardType="email-address"
              />
            </FieldBox>
          </View>

          <FieldBox label="Role">
            <FieldInput
              value={roleNameInput}
              onChangeText={(value) => {
                setRoleNameInput(value);
                setSelectedRoleId(undefined);
              }}
              placeholder="e.g. Booking manager"
            />
          </FieldBox>

          {roles.length > 0 ? (
            <View style={{ gap: 8 }}>
              <Text style={styles.sectionLabel}>Existing roles</Text>
              <View style={styles.chipRow}>
                {roles.map((role) => (
                  <Chip
                    key={String(role.id)}
                    label={role.name}
                    active={selectedRoleId === String(role.id)}
                    onPress={() => pickRole(role)}
                  />
                ))}
              </View>
            </View>
          ) : null}

          <View style={{ gap: 8, marginTop: 4 }}>
            <Text style={styles.sectionLabel}>Dashboard tabs they can view</Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              {navItems.map((item) => {
                const active = selectedTabs.includes(item.slug);
                return (
                  <Pressable
                    key={item.slug || "home"}
                    onPress={() => toggleTab(item.slug)}
                    style={[
                      styles.tabChip,
                      active && styles.tabChipActive,
                    ]}
                  >
                    <Text style={[styles.tabChipText, active && styles.tabChipTextActive]}>
                      {active ? "✓ " : ""}
                      {item.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View style={{ gap: 8, marginTop: 4 }}>
            <Text style={styles.sectionLabel}>Permission level</Text>
            <View style={styles.chipRow}>
              {["viewer", "operator", "admin"].map((level) => (
                <Chip
                  key={level}
                  label={LEVEL_LABEL[level]}
                  active={permissionLevel === level}
                  onPress={() => setPermissionLevel(level)}
                />
              ))}
            </View>
          </View>

          {error ? <Text style={styles.error}>{error}</Text> : null}

          <View style={styles.actionRow}>
            <Btn label="Send invite" variant="navy" onPress={invite} busy={busy} />
            <Btn label="Cancel" variant="outline" onPress={() => setShowInvite(false)} disabled={busy} />
          </View>
        </View>
      ) : null}

      {invitations.length === 0 ? (
        <EmptyNote>{"No invitations yet."}</EmptyNote>
      ) : (
        <TableCard>
          {!phone && (
            <View style={tableStyles.headRow}>
              <Text style={[tableStyles.th, { flex: 1.4 }]}>Name</Text>
              <Text style={[tableStyles.th, { flex: 1.2 }]}>Role</Text>
              <Text style={[tableStyles.th, { flex: 0.8 }]}>Status</Text>
            </View>
          )}
          {invitations.map((invitation) => (
            <View key={String(invitation.id)} style={tableStyles.row}>
              <View style={[tableStyles.cell, { flex: 1.4 }]}>
                <Text style={tableStyles.tdStrong}>{invitation.name || invitation.email}</Text>
                <Text style={tableStyles.tdHint}>{invitation.email}</Text>
              </View>
              {!phone && (
                <Text style={[tableStyles.td, tableStyles.cell, { flex: 1.2 }]}>
                  {roleName(invitation.roleId)} · {LEVEL_LABEL[invitation.role ?? "viewer"] ?? invitation.role}
                </Text>
              )}
              <View style={[tableStyles.cell, { flex: 0.8, alignItems: "flex-start" }]}>
                <Pill
                  label={
                    invitation.status === "accepted"
                      ? "Active"
                      : invitation.status === "expired"
                        ? "Expired"
                        : "Invited"
                  }
                  tone={
                    invitation.status === "accepted"
                      ? "success"
                      : invitation.status === "expired"
                        ? "error"
                        : "gold"
                  }
                />
              </View>
              <View style={{ flexDirection: "row", gap: 8, paddingHorizontal: 8 }}>
                {invitation.status !== "accepted" ? (
                  <Btn
                    label="Resend"
                    variant="outline"
                    onPress={() =>
                      manage(async () => {
                        const result = await resendInvitation(invitation.id);
                        if (!result.emailSent) throw new Error("The email could not be sent. Check the email settings.");
                        return `Invitation sent to ${invitation.email}.`;
                      })
                    }
                  />
                ) : null}
                <Btn
                  label={removing === String(invitation.id) ? "Confirm removal" : "Remove"}
                  variant="outline"
                  onPress={() => {
                    if (removing !== String(invitation.id)) return setRemoving(String(invitation.id));
                    void manage(async () => {
                      await removeInvitation(invitation.id);
                      return `${invitation.email} was removed.`;
                    });
                  }}
                />
              </View>
            </View>
          ))}
        </TableCard>
      )}

      {roles.length > 0 ? (
        <TableCard>
          {!phone && (
            <View style={tableStyles.headRow}>
              <Text style={[tableStyles.th, { flex: 1 }]}>Role</Text>
              <Text style={[tableStyles.th, { flex: 2 }]}>Dashboard tabs</Text>
            </View>
          )}
          {roles.map((role) => (
            <View key={String(role.id)} style={tableStyles.row}>
              <View style={[tableStyles.cell, { flex: 1 }]}>
                <Text style={tableStyles.tdStrong}>{role.name}</Text>
              </View>
              <View style={[tableStyles.cell, { flex: 2 }]}>
                <Text style={tableStyles.td}>{(role.permissions ?? []).join(", ") || "None"}</Text>
              </View>
            </View>
          ))}
        </TableCard>
      ) : null}
    </View>
  );
}

/* --------------------------------- audit --------------------------------- */

export function AuditPanel({ session }: { session: WorkspaceSession }) {
  const { width } = useWindowDimensions();
  const phone = width < 640;
  const data = useDashboardData(session.token, session.profile?.id ?? null);

  return (
    <View style={{ gap: 14 }}>
      <PageHeader title="Audit log" description="Every recorded action for your business." />
      {data.loading ? <Text style={styles.muted}>Loading activity…</Text> : null}
      {data.errors.audit ? <Text style={styles.error}>{data.errors.audit}</Text> : null}
      {!data.loading && data.audit.length === 0 ? (
        <EmptyNote>{"No recorded activity yet."}</EmptyNote>
      ) : (
        data.audit.length > 0 && (
          <TableCard>
            {!phone && (
              <View style={tableStyles.headRow}>
                <Text style={[tableStyles.th, { flex: 2 }]}>Action</Text>
                <Text style={[tableStyles.th, { flex: 1 }]}>Date</Text>
              </View>
            )}
            {data.audit.map((entry) => (
              <View key={String(entry.id)} style={tableStyles.row}>
                <View style={[tableStyles.cell, { flex: 2 }]}>
                  <Text style={tableStyles.tdStrong}>{entry.action}</Text>
                </View>
                <Text style={[tableStyles.td, tableStyles.cell, { flex: 1 }]}>
                  {formatShortDate(entry.createdAt as string | undefined)}
                </Text>
              </View>
            ))}
          </TableCard>
        )
      )}
    </View>
  );
}

/* -------------------------------- profile -------------------------------- */

const COUNTRIES = ["MW", "ZM", "TZ", "ZA", "KE"];

export function ProfilePanel({ session }: { session: WorkspaceSession }) {
  const { token, profile, reloadProfile } = session;
  const { width } = useWindowDimensions();
  const desktop = width >= 720;
  const half = desktop ? "48.9%" : "100%";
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
    <View style={{ gap: 14 }}>
      <PageHeader
        title="Business profile"
        description="This is the business the API checks before you can sell."
      />

      <View style={styles.card}>
        <View style={styles.fieldGrid}>
          <FieldBox label="Registered name" style={{ width: half }}>
            <FieldInput value={businessName} onChangeText={setBusinessName} placeholder="Registered name" />
          </FieldBox>
          <FieldBox label="Trading name" style={{ width: half }}>
            <FieldInput value={tradingName} onChangeText={setTradingName} placeholder="Name customers see" />
          </FieldBox>
        </View>

        <View style={{ gap: 8 }}>
          <Text style={styles.sectionLabel}>Account type</Text>
          <View style={styles.chipRow}>
            {(["company", "individual"] as const).map((option) => (
              <Chip
                key={option}
                label={option === "company" ? "Company" : "Individual"}
                active={type === option}
                onPress={() => setType(option)}
              />
            ))}
          </View>
        </View>

        <View style={styles.fieldGrid}>
          <FieldBox label="Email" style={{ width: half }}>
            <FieldInput
              value={email}
              onChangeText={setEmail}
              autoCapitalize="none"
              keyboardType="email-address"
              placeholder="business@example.com"
            />
          </FieldBox>
          <FieldBox label="Phone" style={{ width: half }}>
            <FieldInput value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="+265…" />
          </FieldBox>
          <FieldBox label="Address" style={{ width: half }}>
            <FieldInput value={address} onChangeText={setAddress} placeholder="Street address" />
          </FieldBox>
          <FieldBox label="City" style={{ width: half }}>
            <FieldInput value={city} onChangeText={setCity} placeholder="Lilongwe" />
          </FieldBox>
        </View>

        <View style={{ gap: 8 }}>
          <Text style={styles.sectionLabel}>Country</Text>
          <View style={styles.chipRow}>
            {COUNTRIES.map((code) => (
              <Chip key={code} label={code} active={country === code} onPress={() => setCountry(code)} />
            ))}
          </View>
        </View>

        <View style={styles.fieldGrid}>
          <FieldBox label="Website (optional)" style={{ width: half }}>
            <FieldInput value={website} onChangeText={setWebsite} autoCapitalize="none" placeholder="https://…" />
          </FieldBox>
          <FieldBox label="About (optional)" style={{ width: half }}>
            <FieldInput
              value={description}
              onChangeText={setDescription}
              multiline
              placeholder="What your business does"
              style={{ minHeight: 40 }}
            />
          </FieldBox>
        </View>

        <View style={styles.logoBox}>
          <Text style={styles.logoBoxText}>Business logo used on tickets</Text>
        </View>

        <Pill
          label={profile ? (profile.isVerified ? "Approved" : "In review") : "Not set up"}
          tone={profile ? (profile.isVerified ? "success" : "gold") : "neutral"}
        />

        {error ? <Text style={styles.error}>{error}</Text> : null}
        {notice ? <Text style={styles.notice}>{notice}</Text> : null}

        <View style={styles.actionRow}>
          <Btn
            label={profile ? "Save changes" : "Create profile"}
            variant="navy"
            onPress={save}
            busy={busy}
          />
        </View>
      </View>

      {profile ? (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Upload documents</Text>
          <Text style={styles.muted}>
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
    <View style={{ gap: 14 }}>
      <PageHeader title={title} description={description} />
      <View style={styles.card}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <Pill label="Not connected" tone="gold" />
        </View>
        <Text style={styles.cardText}>{note}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: "#ffffff",
    borderRadius: 16,
    padding: 18,
    gap: 10,
  },
  cardTitle: { color: ws.ink, fontSize: 16, fontWeight: "600" },
  cardText: { color: ws.inkMuted, fontSize: 13, lineHeight: 19 },
  muted: { color: ws.inkMuted, fontSize: 13, lineHeight: 19 },
  sectionLabel: { color: ws.inkMuted, fontSize: 11 },
  error: {
    color: ws.error,
    backgroundColor: ws.errorSurface,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 13,
    lineHeight: 18,
  },
  notice: {
    color: ws.success,
    backgroundColor: ws.successSurface,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 13,
    lineHeight: 18,
  },
  input: {
    fontFamily: "Poppins_400Regular",},
  statRow: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  fieldGrid: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  tabChip: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#d5dbe6",
    backgroundColor: "#ffffff",
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  tabChipActive: { backgroundColor: "#002868", borderColor: "#002868" },
  tabChipText: { color: "#14213d", fontSize: 12, fontWeight: "600" },
  tabChipTextActive: { color: "#ffffff" },
  actionRow: { flexDirection: "row", flexWrap: "wrap", gap: 12, alignItems: "center" },
  logoBox: {
    height: 70,
    borderRadius: 12,
    backgroundColor: "#e6ebf5",
    alignItems: "center",
    justifyContent: "center",
  },
  logoBoxText: { fontSize: 11, color: ws.inkMuted },
});
