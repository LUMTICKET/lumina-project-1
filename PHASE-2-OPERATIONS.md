# Bus operator workspace — Phase 2: Connected operations

Phase 2 joins the Phase 1 records (buses, routes, schedules, seats) to real
passengers and money. It covers the full journey: booking, payment, boarding,
departure, arrival and reconciliation.

See `PHASE-1-TRANSPORT.md` for the foundation schema and endpoints.

## The three phases

| Phase | Goal | State |
| --- | --- | --- |
| 1. Foundation | Fleet, routes, schedules and seat layouts. Publish trips with real seats. | Built |
| **2. Connected operations** | Bookings, payments, crews, boarding, terminals and reconciliation. | Built in this change |
| 3. Intelligence | Maintenance, analytics, demand planning, notifications and permissions. | Planned |

## Phase 2 pages (UI)

| Page | Route slug | What the owner does |
| --- | --- | --- |
| Departures & boarding | `departures` | Passenger counts, scan tickets, mark boarded, close boarding, record departure, arrival, delay and incidents. |
| Bookings & manifests | `bookings` | Bookings per trip, passengers and seats, manual bookings, cancel, confirm payment, release expired holds, passenger manifest. |
| Drivers & conductors | `staff` | Crew profiles, licences, availability, trip assignments and completion. |
| Terminals & branches | `terminals` | Register terminals, place buses and staff, count departures per terminal. |
| Revenue & reconciliation | `revenue` | Revenue per trip, bus and route; provider transactions; refunds; payouts; platform fees and commission; booking vs payment matching. |

## Schema

The TypeScript source of truth is `src/lib/operations.ts`.

### Booking (`/api/bus-bookings`)

| Field | Type | Rule |
| --- | --- | --- |
| `businessProfileId`, `scheduleId` | id | Required |
| `reference` | string | Customer-facing code, unique per business |
| `status` | `pending` \| `confirmed` \| `cancelled` \| `expired` \| `completed` | Required |
| `paymentStatus` | `unpaid` \| `pending` \| `paid` \| `refunded` \| `failed` | Required |
| `amount`, `currency` | number, string | Booking total |
| `paymentMethod` | string \| null | cash, tnm, airtel, card |
| `channel` | `online` \| `counter` \| `agent` \| `phone` | Where the booking came from |
| `contactName`, `contactPhone` | string | Customer |
| `passengers` | `Passenger[]` | One record per seat |
| `holdExpiresAt` | ISO \| null | Unpaid holds expire and release their seats |
| `refundAmount` | number \| null | Money returned |
| `notes` | string \| null | Free text |

`Passenger` = `{ id, name, phone, seatNumber, ticketCode, boardedAt }`.

### Staff (`/api/staff`)

`{ id, businessProfileId, name, role: "driver" | "conductor", phone,
licenceNumber, licenceExpiry, terminal, status, notes }`.
`status` is `available`, `on-trip`, `off-duty` or `suspended`.

### Assignment (`/api/assignments`)

`{ id, businessProfileId, scheduleId, staffId, role, status, assignedAt,
completedAt }`. `status` is `assigned`, `completed` or `cancelled`.

### Terminal (`/api/terminals`)

`{ id, businessProfileId, name, city, address, phone, status }`.

### Trip operation (`/api/departures`)

| Field | Type |
| --- | --- |
| `scheduleId` | id |
| `status` | `scheduled` \| `boarding` \| `departed` \| `arrived` \| `cancelled` |
| `boardingOpenedAt`, `boardingClosedAt` | ISO \| null |
| `actualDepartureAt`, `actualArrivalAt` | ISO \| null |
| `delayMinutes` | number \| null |
| `incidents` | `{ kind, minutes, note, reportedAt }[]` |

`kind` is `delay`, `breakdown`, `accident`, `weather` or `other`.
The passenger table (route, bus, driver, passengers, checked in, remaining) is
built from the schedule, its bookings and this operation record.

### Refund (`/api/finance/refunds`)

`{ id, bookingId, reference, amount, currency, status, reason, requestedAt }`.

## Endpoints

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/bus-bookings?businessProfileId=` | List bookings |
| POST | `/api/bus-bookings` | Manual booking |
| POST | `/api/bus-bookings/:id/cancel` | Cancel and free the seats |
| POST | `/api/bus-bookings/:id/confirm-payment` | Record money received |
| POST | `/api/bus-bookings/release-expired` | Release stale unpaid holds |
| POST | `/api/bus-bookings/:id/board` | Mark one passenger boarded |
| GET | `/api/staff?businessProfileId=` | Crew list |
| POST | `/api/staff` | Create a crew profile |
| PUT | `/api/staff/:id` | Change a crew profile |
| GET | `/api/assignments?businessProfileId=` | Trip assignments |
| POST | `/api/assignments` | Assign crew to a trip |
| POST | `/api/assignments/:id/complete` | Record trip completion |
| GET | `/api/terminals?businessProfileId=` | Terminals |
| POST | `/api/terminals` | Create a terminal |
| PUT | `/api/terminals/:id` | Change a terminal |
| GET | `/api/departures?businessProfileId=` | Trip operations |
| POST | `/api/departures/:scheduleId/boarding` | Open or close boarding |
| POST | `/api/departures/:scheduleId/depart` | Actual departure time |
| POST | `/api/departures/:scheduleId/arrive` | Actual arrival time |
| POST | `/api/departures/:scheduleId/incident` | Delay or incident |
| GET | `/api/finance/refunds?businessProfileId=` | Refunds |
| GET | `/api/finance/reconciliation?businessProfileId=` | Server reconciliation rows |
| GET | `/api/payments/paychangu?businessProfileId=` | Provider transactions (existing) |
| GET | `/api/finance/payouts` | Company payouts (existing) |
| GET | `/api/finance/commission-invoices` | Platform commission (existing) |

## Rules

- A seat can be in one live booking only. Cancelled and expired bookings free
  their seats. The manual booking form blocks taken seats and the API checks
  again before it saves.
- A hold expires `holdExpiresAt`; the owner releases expired holds in one action
  and the seats return to sale.
- Boarding matches the passenger `ticketCode`. A second scan is refused.
- A trip is authorised for departure when boarding is closed. Departure and
  arrival times are recorded on the trip operation.
- Revenue counts paid live bookings only. Refunds are subtracted. Rows group by
  trip, bus and route.
- Reconciliation compares each live booking amount with the provider payments
  whose metadata carries that booking id.

## Gaps to close in Phase 3

- Camera QR scanning needs a scanner library; Phase 2 accepts a typed or scanned
  code in a text field.
- Refund approval and payout release stay with the platform finance team.
- Analytics, maintenance and role permissions are Phase 3.
