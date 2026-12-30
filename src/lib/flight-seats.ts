import type { FlightCabinClass, FlightSeatRecord } from "./api";

/** Cabin classes a seat can be assigned to, in the order the layout grid cycles them. */
export const FLIGHT_CABINS: { value: FlightCabinClass; label: string; short: string }[] = [
  { value: "economy", label: "Economy", short: "Y" },
  { value: "premium_economy", label: "Premium Economy", short: "W" },
  { value: "business", label: "Business", short: "J" },
  { value: "first", label: "First", short: "F" },
];

export const FLIGHT_CABIN_LABEL: Record<FlightCabinClass, string> = {
  economy: "Economy",
  premium_economy: "Premium Economy",
  business: "Business",
  first: "First",
};

const NEXT_CABIN: Record<FlightCabinClass, FlightCabinClass> = {
  economy: "premium_economy",
  premium_economy: "business",
  business: "first",
  first: "economy",
};

/** Column letters: 1 → A, 26 → Z, 27 → AA. */
export function seatColumnLetter(column: number) {
  let rest = Math.max(1, Math.trunc(column));
  let label = "";
  while (rest > 0) {
    const letter = (rest - 1) % 26;
    label = String.fromCharCode(65 + letter) + label;
    rest = Math.floor((rest - 1) / 26);
  }
  return label;
}

/** Window, aisle or middle seat for a column. `aisleAfter` is the number of seats before the aisle. */
export function flightSeatPosition(index: number, columns: number, aisleAfter: number): FlightSeatRecord["position"] {
  if (index === 0 || index === columns - 1) return "window";
  if (aisleAfter > 0 && (index === aisleAfter - 1 || index === aisleAfter)) return "aisle";
  return "middle";
}

export function buildFlightSeatMap(
  rows: number,
  columns: number,
  aisleAfter: number,
  cabinClass: FlightCabinClass = "economy",
): FlightSeatRecord[] {
  const safeRows = Math.max(1, Math.min(Math.trunc(rows) || 1, 100));
  const safeColumns = Math.max(1, Math.min(Math.trunc(columns) || 1, 8));
  const safeAisle = Math.max(0, Math.min(Math.trunc(aisleAfter) || 0, safeColumns - 1));
  const seats: FlightSeatRecord[] = [];
  for (let row = 1; row <= safeRows; row += 1) {
    for (let index = 0; index < safeColumns; index += 1) {
      const column = seatColumnLetter(index + 1);
      seats.push({
        seatNumber: `${row}${column}`,
        row,
        column,
        cabinClass,
        position: flightSeatPosition(index, safeColumns, safeAisle),
      });
    }
  }
  return seats;
}

export function flightSeatState(seat: FlightSeatRecord) {
  return seat.cabinClass;
}

/** Tap cycle on the layout grid, like the bus seat editor: Economy → Premium → Business → First → Economy. */
export function cycleFlightSeat(seat: FlightSeatRecord): FlightSeatRecord {
  return { ...seat, cabinClass: NEXT_CABIN[seat.cabinClass] ?? "economy" };
}

export function summarizeFlightSeats(seats: FlightSeatRecord[]) {
  const summary: Record<FlightCabinClass, number> & { total: number } = {
    total: seats.length,
    economy: 0,
    premium_economy: 0,
    business: 0,
    first: 0,
  };
  for (const seat of seats) {
    summary[seat.cabinClass] = (summary[seat.cabinClass] ?? 0) + 1;
  }
  return summary;
}

/** Reads rows, columns and the aisle position from a saved aircraft seat map. */
export function inferFlightLayout(seats: FlightSeatRecord[]) {
  if (!seats.length) return { rows: 10, columns: 4, aisleAfter: 2 };
  const rows = Math.max(...seats.map((seat) => Number(seat.row) || 1));
  const columns = new Set(seats.map((seat) => String(seat.column).toUpperCase())).size;
  const firstRow = seats.filter((seat) => Number(seat.row) === 1).sort((a, b) => a.column.localeCompare(b.column));
  const aisleSeat = firstRow.find((seat) => seat.position === "aisle");
  const aisleIndex = aisleSeat ? firstRow.indexOf(aisleSeat) : -1;
  const aisleAfter = aisleIndex >= 0 ? aisleIndex + 1 : Math.ceil(columns / 2);
  return { rows, columns, aisleAfter };
}

/** Keeps exit-row and extra-legroom flags when a saved layout is edited. */
export function rebuildFlightSeatMap(
  rows: number,
  columns: number,
  aisleAfter: number,
  previous: FlightSeatRecord[] = [],
  fallbackCabin: FlightCabinClass = "economy",
) {
  const oldByNumber = new Map(previous.map((seat) => [seat.seatNumber, seat]));
  return buildFlightSeatMap(rows, columns, aisleAfter, fallbackCabin).map((seat) => {
    const old = oldByNumber.get(seat.seatNumber);
    if (!old) return seat;
    return {
      ...seat,
      cabinClass: old.cabinClass,
      ...(old.exitRow ? { exitRow: true } : {}),
      ...(old.extraLegroom ? { extraLegroom: true } : {}),
    };
  });
}
