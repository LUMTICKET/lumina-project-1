import { useLocalSearchParams, useRouter, type Href } from "expo-router";
import { ActivityIndicator, View } from "react-native";
import { Text } from "./AppText";
import { WorkspaceAuth } from "./WorkspaceAuth";
import { WorkspaceShell } from "./WorkspaceShell";
import { WorkspaceOverview } from "./WorkspaceOverview";
import { CreateEventPanel, EventsPanel } from "./EventsPanels";
import { EventAttendancePanel, EventOrdersPanel, EventScanPanel } from "./EventOpsPanels";
import { FleetPanel, SeatLayoutsPanel } from "./TransportPanels";
import { RoutesPanel, SchedulesPanel } from "./TransportOpsPanels";
import { BookingsPanel, StaffPanel, TerminalsPanel } from "./OperationsPanels";
import { BusScanPanel, DeparturesPanel } from "./DeparturePanel";
import { RevenueOperationsPanel } from "./RevenuePanel";
import {
  AnalyticsPanel,
  MaintenancePanel,
  NotificationsPanel,
} from "./IntelligencePanels";
import {
  AuditPanel,
  FinancePanel,
  ProfilePanel,
  TeamPanel,
} from "./BusinessPanels";
import { PaymentSettingsPanel } from "./PaymentSettingsPanel";
import { WorkspaceOnboarding } from "./WorkspaceOnboarding";
import { ApiPanel } from "./ApiPanel";
import { PageHeader } from "./ui";
import { CourierOverview, CourierPapersPanel, DeliveryScanPanel, ParcelsPanel, RidersPanel } from "./CourierPanels";
import { ParcelServicesPanel } from "./ParcelServicePanels";
import { FlightsPanel } from "./FlightsPanel";
import {
  FlightAircraftPanel,
  FlightAirportsPanel,
  FlightBookingsPanel,
  FlightDeparturesPanel,
  FlightRoutesPanel,
  FlightSeatLayoutsPanel,
} from "./FlightAdminPanels";
import { listingWords } from "../../lib/listing-words";
import { canOpen } from "../../lib/invitations";
import { workspaceSources } from "../../lib/endpoints";
import { ws } from "./theme";
import { useWorkspaceSessionContext } from "../../hooks/WorkspaceSessionContext";

function pathFor(slug: string) {
  return slug ? "/" + slug : "/";
}

export function WorkspaceScreen({ slug: slugProp }: { slug?: string } = {}) {
  const params = useLocalSearchParams<{ slug?: string | string[] }>();
  const router = useRouter();
  const session = useWorkspaceSessionContext();
  const paramSlug = Array.isArray(params.slug) ? params.slug.join("/") : (params.slug ?? "");
  const slug = slugProp ?? paramSlug;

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
        initialError={session.authError}
      />
    );
  }

  // Business accounts without a profile first complete the Lumticket onboarding.
  if (session.role !== "staff" && !session.profile) {
    return <WorkspaceOnboarding session={session} />;
  }

  function navigate(next: string) {
    router.push(pathFor(next) as Href);
  }

  function goBack() {
    if (router.canGoBack()) router.back();
    else router.replace("/");
  }

  function renderPage() {
    const { role, profile } = session;
    const words = listingWords(role);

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

    // A member's own start page and a clear refusal, as in the design's "No permission" screen.
    if (session.user?.isTeamMember && (slug === "" || !canOpen(session.user, slug))) {
      return (
        <View style={{ gap: 14 }}>
          <PageHeader
            title={slug ? "No permission" : "Overview"}
            description={
              slug
                ? "You don't have access to this page. Ask the business owner for access."
                : `You work for ${profile?.businessName ?? "this business"}. Open a page from the menu.`
            }
          />
        </View>
      );
    }

    switch (slug) {
      case "":
        if (role === "courier") return <CourierOverview session={session} onNavigate={navigate} />;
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
      case "access": // old "Roles & permissions" links
        return <TeamPanel session={session} />;
      case "audit":
        return role === "staff" ? (
          apiPage("Platform audit log", "Every action across the platform, newest first.")
        ) : (
          <AuditPanel session={session} />
        );
      case "events":
        if (role === "flight-operator") {
          return <FlightsPanel key="flight-events" session={session} initialView="list" publishedOnly />;
        }
        return (
          <EventsPanel
            session={session}
            title={words.myTab}
            description={words.listDescription}
            createSlug="events/new"
            createLabel={words.createTab}
            emptyLabel={words.emptyList}
            onCreate={() => navigate("events/new")}
          />
        );
      case "events/new":
        if (role === "flight-operator") {
          return <FlightsPanel key="flight-events-new" session={session} initialView="form" createNew />;
        }
        return (
          <CreateEventPanel
            session={session}
            key={role}
            title={words.createTab}
            description={words.createDescription}
            categories={[words.category]}
            submitLabel={words.submit}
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
        if (role === "bus-operator") return <BusScanPanel session={session} />;
        if (role === "courier") return <DeliveryScanPanel />;
        if (role === "flight-operator") return <FlightsPanel session={session} initialView="scan" />;
        return <EventScanPanel session={session} />;
      case "orders":
        if (role === "flight-operator") return <FlightBookingsPanel session={session} />;
        return <EventOrdersPanel session={session} />;
      case "transport":
      case "fleet":
        if (role === "flight-operator") return <FlightAircraftPanel session={session} />;
        return <FleetPanel session={session} />;
      case "routes":
        if (role === "flight-operator") return <FlightRoutesPanel session={session} />;
        return <RoutesPanel session={session} />;
      case "seats":
        if (role === "flight-operator") return <FlightSeatLayoutsPanel session={session} />;
        return <SeatLayoutsPanel session={session} />;
      case "schedules":
        if (role === "flight-operator") return <FlightsPanel key="flight-schedules" session={session} initialView="list" />;
        return <SchedulesPanel session={session} />;
      case "bookings":
        if (role === "flight-operator") return <FlightBookingsPanel session={session} />;
        return <BookingsPanel session={session} />;
      case "departures":
        if (role === "flight-operator") return <FlightDeparturesPanel session={session} />;
        return <DeparturesPanel session={session} />;
      case "staff":
        return <StaffPanel session={session} />;
      case "terminals":
        if (role === "flight-operator") return <FlightAirportsPanel session={session} />;
        return <TerminalsPanel session={session} />;
      case "maintenance":
        return <MaintenancePanel session={session} />;
      case "analytics":
        return <AnalyticsPanel session={session} />;
      case "notifications":
        return <NotificationsPanel session={session} />;
      case "dispatch":
        if (role === "bus-operator") return <DeparturesPanel session={session} />;
        if (role === "courier") return <RidersPanel />;
        return apiPage("Dispatch & drivers", "See who is available and assign work.");
      case "compliance":
        if (role === "courier") return <CourierPapersPanel />;
        return apiPage("Compliance", "Licences, registrations and insurance on file.");
      case "reports":
      case "attendance":
        if (role === "flight-operator") return <FlightBookingsPanel session={session} />;
        if (role === "organizer" || role === "tour-operator") return <EventAttendancePanel session={session} />;
        return apiPage(
          "Sales & attendance",
          "Tickets sold, payments received and check-ins.",
          "Complete your business profile to see reports.",
        );
      case "flights":
        return <FlightsPanel key="flights" session={session} initialView="list" publishedOnly />;
      case "flights/new":
        return <FlightsPanel key="flights-new" session={session} initialView="form" createNew />;
      case "parcel-services":
        return <ParcelServicesPanel session={session} />;
      case "parcels":
        return <ParcelsPanel onNavigate={navigate} />;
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
      case "flights-admin":
        return apiPage("Flights & schedules", "All operator flights, seats sold, check-ins and boarding status.");
      case "roles":
        return apiPage("Roles & permissions", "Platform roles and what they unlock.");
      case "support":
        return apiPage("Support console", "Customer cases and their status.");
      default:
        return <WorkspaceOverview session={session} onNavigate={navigate} />;
    }
  }

  const shellSession = {
    ...session,
    signOut: async () => {
      await session.signOut();
      router.replace("/");
    },
  };

  return (
    <WorkspaceShell session={shellSession} slug={slug} onNavigate={navigate} onBack={goBack}>
      {renderPage()}
    </WorkspaceShell>
  );
}