import { useEffect, useState } from "react";
import { View } from "react-native";
import { WorkspaceAuth } from "../components/workspace/WorkspaceAuth";
import { WorkspaceShell } from "../components/workspace/WorkspaceShell";
import { WorkspaceOverview } from "../components/workspace/WorkspaceOverview";
import { BusinessTypePicker } from "../components/workspace/BusinessTypePicker";
import { CreateEventPanel, EventsPanel } from "../components/workspace/EventsPanels";
import { EventAttendancePanel, EventOrdersPanel, EventScanPanel } from "../components/workspace/EventOpsPanels";
import {
  FleetPanel,
  SeatLayoutsPanel,
} from "../components/workspace/TransportPanels";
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
  TeamPanel,
} from "../components/workspace/BusinessPanels";
import { ApiPanel } from "../components/workspace/ApiPanel";
import { SettingsPanel } from "../components/workspace/SettingsPanel";
import { workspaceSources } from "../lib/endpoints";
import { ws } from "../components/workspace/theme";
import { claimSkeletonOnce, resetSkeletonOnce, SkeletonScreen } from "../components/workspace/Skeleton";
import { useWorkspaceSession } from "../hooks/useWorkspaceSession";

/**
 * The workspace dashboard. The shell, navigation and data wiring follow the
 * web dashboard; the page below the shell changes with the selected section.
 * Every section reads its own live API endpoint.
 */
export default function WorkspaceScreen() {
  const session = useWorkspaceSession();
  const [slug, setSlug] = useState("");

  // The skeleton is shown once when the workspace opens. Data that arrives
  // later updates the screen without showing it again.
  useEffect(() => {
    if (session.state === "checking") claimSkeletonOnce();
  }, [session.state]);
  useEffect(() => () => resetSkeletonOnce(), []);

  if (session.state === "checking") {
    return (
      <View style={{ flex: 1, backgroundColor: ws.canvas, padding: 20, paddingTop: 32 }}>
        <SkeletonScreen rows={3} />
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
        return <SettingsPanel session={session} initialTab="profile" />;
      case "payments":
        return <SettingsPanel session={session} initialTab="payments" />;
      case "finance":
        return <RevenueOperationsPanel session={session} />;
      case "team":
        return <TeamPanel session={session} />;
      case "audit":
        return role === "staff" ? (
          apiPage("Platform audit log", "Review all activity across the platform, newest first.")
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
        if (role === "bus-operator") return <SchedulesPanel session={session} />;
        return (
          <EventsPanel
            session={session}
            title="My events"
            description="Events you've published for customers to buy tickets to."
            createSlug="events/new"
            createLabel="Create event"
            emptyLabel="You haven't published any events yet."
            onCreate={() => navigate("trips/new")}
          />
        );
      case "trips/new":
        if (role === "bus-operator") return <SchedulesPanel session={session} />;
        return (
          <CreateEventPanel
            session={session}
            title="Create an event"
            description="Set ticket types, capacity and pricing. Pay the publishing fee to make the event live."
            categories={["event"]}
            submitLabel="Pay fee & publish event"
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
        return <FleetPanel session={session} />;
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
      case "revenue":
        return <RevenueOperationsPanel session={session} />;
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
          "See who is available and assign work to them.",
        );
      case "compliance":
        return apiPage("Compliance", "Keep licences, registrations and insurance up to date.");
      case "reports":
      case "attendance":
        if (role === "organizer") return <EventAttendancePanel session={session} />;
        return apiPage(
          "Attendance",
          "See tickets that were checked in.",
          "Complete your business profile to see attendance.",
        );
      case "parcels":
        return apiPage("Parcel queue", "Track each parcel through every handling stage.");
      case "sell":
        return apiPage("Sell & register", "Record walk-in sales and watch your tills.");
      case "transactions":
        return apiPage("Transactions", "See today's sales by payment method.");
      case "reconciliation":
        return apiPage(
          role === "staff" ? "Payment reconciliation" : "Reconciliation",
          role === "staff"
            ? "Match payments and payouts, and fix mismatches."
            : "See the settlements owed to your business.",
        );
      case "kyc":
        return apiPage("KYC review", "Review submissions and approve or reject them.");
      case "operators":
        return apiPage("Operators & agents", "Manage operator accounts and commission.");
      case "commission":
        return apiPage("Commission & settlement", "See what the platform earns and owes.");
      case "roles":
        return apiPage("Roles & permissions", "Set platform roles and what each one can do.");
      case "support":
        return apiPage("Support console", "Track customer cases and their status.");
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
