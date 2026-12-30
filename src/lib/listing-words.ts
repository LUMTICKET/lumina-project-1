import type { WorkspaceRole } from "./roles";

/**
 * The words each ticket-selling business reads on its own tabs and forms.
 * Event, flight and tour businesses share the same screens and API; only the
 * wording and the listing form differ.
 */
export interface ListingWords {
  category: "event" | "flight" | "tourism";
  /** One listing: "event", "flight", "tour". */
  noun: string;
  plural: string;
  myTab: string;
  createTab: string;
  listDescription: string;
  createDescription: string;
  submit: string;
  emptyList: string;
  /** Flights are entered as From and To; the others as a title and a place. */
  route: boolean;
  titleLabel: string;
  titlePlaceholder: string;
  placeLabel: string;
  placePlaceholder: string;
  /** Extra detail added to the title, for flight number or tour length. */
  extraLabel: string | null;
  extraPlaceholder: string;
  dateLabel: string;
  timeLabel: string;
  hostLabel: string;
  hostPlaceholder: string;
  detailsPlaceholder: string;
  imageLabel: string;
  tiersTitle: string;
  addTier: string;
  tierPlaceholder: string;
  capacityPlaceholder: string;
  perksPlaceholder: string;
  ordersTitle: string;
  ordersTab: string;
  scanTitle: string;
  scanPointPlaceholder: string;
  admit: string;
  attendanceTitle: string;
  soldLabel: string;
}

const EVENT: ListingWords = {
  category: "event",
  noun: "event",
  plural: "events",
  myTab: "My events",
  createTab: "Create event",
  listDescription: "Events you've published for customers to buy tickets to.",
  createDescription: "Set ticket types, capacity and pricing. Pay the publishing fee to make the event live.",
  submit: "Pay fee & publish event",
  emptyList: "You haven't published any events yet.",
  route: false,
  titleLabel: "Event name",
  titlePlaceholder: "e.g. Lilongwe Food Fest",
  placeLabel: "Venue",
  placePlaceholder: "e.g. Civo Stadium, Lilongwe",
  extraLabel: null,
  extraPlaceholder: "",
  dateLabel: "Event date",
  timeLabel: "Start time",
  hostLabel: "Organizer",
  hostPlaceholder: "Business or host name",
  detailsPlaceholder: "Line-up, gate times, age limits",
  imageLabel: "Event poster image",
  tiersTitle: "Ticket types",
  addTier: "+ Add type",
  tierPlaceholder: "Ticket name (e.g. General Admission)",
  capacityPlaceholder: "Capacity",
  perksPlaceholder: "Perks, comma separated",
  ordersTitle: "Orders",
  ordersTab: "Orders",
  scanTitle: "Entry scanning",
  scanPointPlaceholder: "Entrance (e.g. Main gate) — optional",
  admit: "Admit customer",
  attendanceTitle: "Attendance",
  soldLabel: "Tickets sold",
};

const FLIGHT: ListingWords = {
  category: "flight",
  noun: "flight",
  plural: "flights",
  myTab: "My flights",
  createTab: "Add flight",
  listDescription: "Flights on sale to passengers.",
  createDescription: "Set the route, departure and fare classes. Pay the publishing fee to open sales.",
  submit: "Pay fee & publish flight",
  emptyList: "You haven't published any flights yet.",
  route: true,
  titleLabel: "Flying from",
  titlePlaceholder: "e.g. Blantyre (BLZ)",
  placeLabel: "Flying to",
  placePlaceholder: "e.g. Lilongwe (LLW)",
  extraLabel: "Flight number",
  extraPlaceholder: "e.g. 3W 101",
  dateLabel: "Departure date",
  timeLabel: "Departure time",
  hostLabel: "Airline",
  hostPlaceholder: "Airline name",
  detailsPlaceholder: "Check-in closing time, baggage allowance, ID required",
  imageLabel: "Flight or aircraft image",
  tiersTitle: "Fare classes",
  addTier: "+ Add fare",
  tierPlaceholder: "Fare name (e.g. Economy)",
  capacityPlaceholder: "Seats",
  perksPlaceholder: "Included: baggage, meal, seat choice",
  ordersTitle: "Passenger bookings",
  ordersTab: "Bookings",
  scanTitle: "Boarding check-in",
  scanPointPlaceholder: "Boarding gate (e.g. Gate 2) — optional",
  admit: "Board passenger",
  attendanceTitle: "Boarded passengers",
  soldLabel: "Seats sold",
};

const TOUR: ListingWords = {
  category: "tourism",
  noun: "tour",
  plural: "tours",
  myTab: "My tours",
  createTab: "Add tour",
  listDescription: "Tours and experiences open for booking.",
  createDescription: "Set the meeting point, date and packages. Pay the publishing fee to open bookings.",
  submit: "Pay fee & publish tour",
  emptyList: "You haven't published any tours yet.",
  route: false,
  titleLabel: "Tour name",
  titlePlaceholder: "e.g. Mount Mulanje hike",
  placeLabel: "Meeting point",
  placePlaceholder: "e.g. Likhubula Forest Lodge",
  extraLabel: "Length",
  extraPlaceholder: "e.g. 2 days",
  dateLabel: "Tour date",
  timeLabel: "Meeting time",
  hostLabel: "Tour company or guide",
  hostPlaceholder: "Company or guide name",
  detailsPlaceholder: "What is included, what to bring, fitness level",
  imageLabel: "Tour photo",
  tiersTitle: "Packages",
  addTier: "+ Add package",
  tierPlaceholder: "Package name (e.g. Adult, Child)",
  capacityPlaceholder: "Places",
  perksPlaceholder: "Included: transport, lunch, guide",
  ordersTitle: "Guest bookings",
  ordersTab: "Bookings",
  scanTitle: "Guest check-in",
  scanPointPlaceholder: "Meeting point — optional",
  admit: "Check in guest",
  attendanceTitle: "Guests checked in",
  soldLabel: "Places booked",
};

export function listingWords(role: WorkspaceRole): ListingWords {
  if (role === "flight-operator") return FLIGHT;
  if (role === "tour-operator") return TOUR;
  return EVENT;
}
