import { useState } from "react";
import { ActivityIndicator, Text, View } from "react-native";
import { WorkspaceAuth } from "../components/workspace/WorkspaceAuth";
import { WorkspaceShell } from "../components/workspace/WorkspaceShell";
import { WorkspaceOverview } from "../components/workspace/WorkspaceOverview";
import { BusinessTypePicker } from "../components/workspace/BusinessTypePicker";
import { CreateEventPanel, EventsPanel } from "../components/workspace/EventsPanels";
import { EventAttendancePanel, EventOrdersPanel, EventScanPanel } from "../components/workspace/EventOpsPanels";
import { FleetPanel, SeatLayoutsPanel } from "../components/workspace/TransportPanels";
import { RoutesPanel, SchedulesPanel } from "../components/workspace/TransportOpsPanels";
import { BookingsPanel, StaffPanel, TerminalsPanel } from "../components/workspace/OperationsPanels";
import { DeparturesPanel } from "../components/workspace/DeparturePanel";
import { RevenueOperationsPanel } from "../components/workspace/RevenuePanel";
import {
  AccessPanel,
  AnalyticsPanel,
  MaintenancePanel,
  NotificationsPanel,
} from "../components/workspace/IntelligencePanels";
import {
  AuditPanel,
  FinancePanel,
  ProfilePanel,
  TeamPanel,
} from "../components/workspace/BusinessPanels";
import { PaymentSettingsPanel } from "../components/workspace/PaymentSettingsPanel";
import { WorkspaceOnboarding } from "../components/workspace/WorkspaceOnboarding";
import { ApiPanel } from "../components/workspace/ApiPanel";
import { workspaceSources } from "../lib/endpoints";
import { ws } from "../components/workspace/theme";
import { useWorkspaceSession } from "../hooks/useWorkspaceSession";

/**
 * The workspace dashboard. The shell, navigation and data wiring follow the
 * web dashboard; the page below the shell changes with the selected section.
 * Every section reads its own live API endpoint.
 */
export default function WorkspaceScreen() {
  const session = useWorkspaceSession();
  const [slug, setSlug] = useState("");

  if (session.state === "checking") {
    return (
      <View style={{ flex: 1, backgroundColor: ws.canvas, alignItems: "center", justifyContent: "center", gap: 14 }}>
        <ActivityIndicator color={ws.gold400} />
        <Text style={{ color: ws.inkMuted, fontSize: 13 }}>Opening your workspace…</Text>
      </View>
    );
  }

  if (session.state === "signed-out") {
    return (
      <WorkspaceAuth
        busy={session.busy}
        onSignIn={session.signIn}
        onVerifyCode={session.verifyTwoFactor}
        onResendCode={session.resendCode}
        onSignUp={session.signUp}
        onGoogle={session.signInWithGoogle}
      />
    );
  }

  // Signed in, but no business type yet (for example a new Google account).
  if (session.needsBusinessType) {
    return (
      <BusinessTypePicker
        busy={session.busy}
        onChoose={session.chooseBusinessType}
        onSignOut={() => void session.signOut()}
      />
    );
  }

  // Business accounts without a profile first complete the Lumticket onboarding:
  // Services -> Account -> Business -> Documents -> verification status.
  if (session.role !== "staff" && !session.profile) {
    return <WorkspaceOnboarding session={session} />;
  }

  function renderPage() {
    const { role, profile } = session;
    const navigate = (next: string) => setSlug(next);

    function apiPage(title: string, description: string, emptyLabel?: string) {
      return (
        <ApiPanel
          title={title}
          description={description}
          sources={workspaceSources(role, slug, profile?.id ?? null)}
          {...(emptyLabel ? { emptyLabel } : {})}
        />
      );
    }

    switch (slug) {
      case "":
        return <WorkspaceOverview session={session} onNavigate={navigate} />;
      case "profile":
        return <ProfilePanel session={session} />;
      case "finance":
        return <FinancePanel session={session} />;
      case "revenue":
        return <RevenueOperationsPanel session={session} />;
      case "payments":
        return <PaymentSettingsPanel session={session} focus="payments" onNavigate={navigate} />;
      case "commission":
        if (role === "staff") {
          return apiPage("Commission & settlement", "What the platform earns and owes.");
        }
        return <PaymentSettingsPanel session={session} focus="commission" onNavigate={navigate} />;
      case "team":
        return <TeamPanel session={session} />;
      case "audit":
        return role === "staff" ? (
          apiPage("Platform audit log", "Every action across the platform, newest first.")
        ) : (
          <AuditPanel session={session} />
        );
      case "events":
        return (
          <EventsPanel
            session={session}
            title="My events"
            description="Events you've published for customers to buy tickets to."
            createSlug="events/new"
            createLabel="Create event"
            emptyLabel="You haven't published any events yet."
            onCreate={() => navigate("events/new")}
          />
        );
      case "events/new":
        return (
          <CreateEventPanel
            session={session}
            title="Create an event"
            description="Set ticket types, capacity and pricing. Pay the publishing fee to make the event live."
            categories={["event"]}
            submitLabel="Pay fee & publish event"
            onCreated={() => navigate("events")}
          />
        );
      case "trips":
        return (
          <EventsPanel
            session={session}
            title="My trips"
            description="Departures you've published for customers to book."
            category="bus"
            createSlug="trips/new"
            createLabel="Publish a trip"
            emptyLabel="You haven't published any trips yet."
            onCreate={() => navigate("trips/new")}
          />
        );
      case "trips/new":
        return (
          <CreateEventPanel
            session={session}
            title="Publish a trip"
            description="List a departure with its seat classes and pricing."
            categories={["bus"]}
            submitLabel="Pay fee & publish trip"
            onCreated={() => navigate("trips")}
          />
        );
      case "scanning":
        if (role === "bus-operator") return <DeparturesPanel session={session} />;
        if (role === "courier") {
          return apiPage("Delivery scanning", "Scan a code to confirm a parcel handover or delivery.");
        }
        return <EventScanPanel session={session} />;
      case "orders":
        return <EventOrdersPanel session={session} />;
      case "transport":
      case "fleet":
        return <FleetPanel session={session} />;
      case "routes":
        return <RoutesPanel session={session} />;
      case "seats":
        return <SeatLayoutsPanel session={session} />;
      case "schedules":
        return <SchedulesPanel session={session} />;
      case "bookings":
        return <BookingsPanel session={session} />;
      case "departures":
        return <DeparturesPanel session={session} />;
      case "staff":
        return <StaffPanel session={session} />;
      case "terminals":
        return <TerminalsPanel session={session} />;
      case "maintenance":
        return <MaintenancePanel session={session} />;
      case "analytics":
        return <AnalyticsPanel session={session} />;
      case "notifications":
        return <NotificationsPanel session={session} />;
      case "access":
        return <AccessPanel session={session} />;
      case "dispatch":
        if (role === "bus-operator") return <DeparturesPanel session={session} />;
        return apiPage(
          role === "courier" ? "Couriers & dispatch" : "Dispatch & drivers",
          "See who is available and assign work.",
        );
      case "compliance":
        return apiPage("Compliance", "Licences, registrations and insurance on file.");
      case "reports":
      case "attendance":
        if (role === "organizer") return <EventAttendancePanel session={session} />;
        return apiPage(
          "Sales & attendance",
          "Tickets sold, payments received and check-ins.",
          "Complete your business profile to see reports.",
        );
      case "parcels":
        return apiPage("Parcel queue", "Move parcels through each handling stage.");
      case "sell":
        return apiPage("Sell & register", "Your tills and the latest point-of-sale sales.");
      case "transactions":
        return apiPage("Transactions", "Sales by payment method.");
      case "reconciliation":
        return apiPage(
          role === "staff" ? "Payment reconciliation" : "Reconciliation",
          role === "staff"
            ? "Payments, payouts and mismatches across the platform."
            : "Settlements owed to your business.",
        );
      case "kyc":
        return apiPage("KYC review", "Approve, reject or request re-verification.");
      case "operators":
        return apiPage("Operators & agents", "Accounts, status and commission controls.");
      case "roles":
        return apiPage("Roles & permissions", "Platform roles and what they unlock.");
      case "support":
        return apiPage("Support console", "Customer cases and their status.");
      default:
        return <WorkspaceOverview session={session} onNavigate={navigate} />;
    }
  }

  return (
    <WorkspaceShell session={session} slug={slug} onNavigate={setSlug}>
      {renderPage()}
    </WorkspaceShell>
  );
}
