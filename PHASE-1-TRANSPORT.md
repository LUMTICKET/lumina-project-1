# Bus operator workspace — Phase 1: Transport core

This phase turns the bus-operator workspace into a transport management system.
A trip is no longer a free-text listing. It comes from a bus, a route, a seat
layout and a schedule.

## The three phases

| Phase | Goal | State |
| --- | --- | --- |
| **1. Foundation** | Fleet, routes, schedules and seat layouts. Publish trips with real seats. | Built |
| 2. Connected operations | Bookings, payments, crews, boarding, terminals and reconciliation. | Built — see `PHASE-2-OPERATIONS.md` |
| 3. Intelligence | Maintenance, analytics, demand planning, notifications and permissions. | Planned |

## Phase 1 pages (UI)

| Page | Route slug | What the owner does |
| --- | --- | --- |
| Transport setup | `transport` | Sees the four setup steps, progress and what is missing. |
| Fleet | `fleet` | Registers buses, documents, terminal, status and seat layout. |
| Routes | `routes` | Sets terminals, departure time, duration, fare, stops and operating days. |
| Seat layouts | `seats` | Builds reusable seat maps, sets categories and blocks seats. |
| Schedules | `schedules` | Assigns a route, bus and driver, checks clashes, publishes the trip. |
| My trips | `trips` | Lists the published trips customers can book. |

The setup page links every step, so the owner always knows what to do next.

## Schema

The TypeScript source of truth is `src/lib/transport.ts`. The API uses the same
names in camelCase.

### Bus (`/api/fleet`)

| Field | Type | Rule |
| --- | --- | --- |
| `id` | string \| number | Server id |
| `businessProfileId` | string \| number | Owner |
| `registrationNumber` | string | Required, unique per business |
| `make`, `model` | string | Required |
| `year` | number \| null | 1980 to next year |
| `capacity` | number | > 0, equals the seat count when a layout is linked |
| `status` | `active` \| `inactive` \| `maintenance` | Required |
| `terminal` | string | Terminal or branch |
| `seatTemplateId` | id \| null | Link to a seat layout |
| `photoUrl` | string \| null | Public photo |
| `insuranceExpiry`, `roadworthyExpiry`, `registrationExpiry` | `YYYY-MM-DD` \| null | Expiry dates |
| `notes` | string \| null | Free text |

### Seat template (`/api/seat-templates`)

| Field | Type | Rule |
| --- | --- | --- |
| `name` | string | Required |
| `rows`, `columns` | number | 1–30 rows, 1–8 seats per row |
| `aisleAfter` | number | 0 = no aisle |
| `seats` | `Seat[]` | One entry per seat |

`Seat` = `{ id, number, row, column, category, available }`.
`category` is `standard`, `premium` or `vip`. `available: false` blocks the seat
from sale. Seat numbers are row + column letter (`12C`).

### Route (`/api/routes`)

| Field | Type | Rule |
| --- | --- | --- |
| `name` | string | Required |
| `origin`, `destination` | string | Required terminals |
| `departureTime` | `HH:mm` | Required |
| `durationMinutes` | number | > 0 |
| `baseFare`, `currency` | number, string | Base fare for a standard seat |
| `operatingDays` | `Weekday[]` | At least one day |
| `stops` | `RouteStop[]` | Optional intermediate stops |
| `status` | `active` \| `inactive` | Required |

`RouteStop` = `{ name, arrivalOffsetMinutes, fareFromOrigin, pickup, dropOff }`.
The arrival estimate is `departureTime + durationMinutes`; each stop must be
reached before the destination.

### Schedule (`/api/schedules`)

| Field | Type | Rule |
| --- | --- | --- |
| `routeId`, `busId` | id | Required |
| `driverId`, `conductorId` | id \| null | Optional |
| `recurrence` | `once` \| `daily` \| `weekly` | Required |
| `departAt` | ISO 8601 | First departure |
| `operatingDays` | `Weekday[]` | Required unless `once` |
| `durationMinutes` | number | Copied from the route |
| `price`, `currency` | number, string | Base seat price |
| `seatTemplateId` | id \| null | Copied from the bus |
| `status` | `draft` \| `scheduled` \| `published` \| `cancelled` | Server managed |
| `tripEventId` | id \| null | Set when published |

## Endpoints

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/fleet?businessProfileId=` | List buses |
| POST | `/api/fleet` | Register a bus |
| PUT/DELETE | `/api/fleet?id=` | Change or remove a bus |
| GET | `/api/seat-templates?businessProfileId=` | List layouts |
| POST | `/api/seat-templates` | Create a layout |
| PUT/DELETE | `/api/seat-templates?id=` | Change or remove a layout |
| DELETE | `/api/seat-templates/:id` | Delete a layout (404 = already gone) |
| GET | `/api/routes?businessProfileId=` | List routes |
| POST | `/api/routes` | Create a route |
| PUT/DELETE | `/api/routes?id=` | Change or remove a route |
| GET | `/api/schedules?businessProfileId=` | List schedules |
| POST | `/api/schedules` | Create a schedule |
| PUT/DELETE | `/api/schedules?id=` | Change or remove a schedule |
| GET | `/api/schedules/availability` | Server-side clash check |
| POST | `/api/schedules/:id/publish` | Publish the trip and its seat tiers |
| GET | `/api/drivers?businessProfileId=` | Drivers for assignment |

`GET /api/schedules/availability` takes
`businessProfileId`, `busId`, optional `driverId`, `departAt` and
`durationMinutes`. It returns `{ available: boolean, conflicts?: string[] }`.

`POST /api/schedules/:id/publish` takes
`{ businessProfileId, paymentId? }`. The API creates the customer-facing trip
from the schedule and its seat template. Seat categories become ticket tiers:
standard at the schedule price, premium at 1.5× and VIP at 2×. It returns
`{ schedule, trip }`.

## Conflict rules

Two schedules clash when they share a bus or a driver, run on the same day, and
their time windows overlap, including a 30-minute turnaround buffer.

- One-time schedules compare the calendar date.
- Daily and weekly schedules compare the days they operate.
- Cancelled schedules are ignored.
- The UI checks while the owner types. The API checks again before it saves.

## Publishing a trip

1. The schedule must have a route, a bus, a date and a price.
2. The bus should have a seat layout. Without one, the trip has no seat map.
3. The availability check must pass.
4. `publish` creates the trip in `/api/events` with category `bus` and one
   ticket tier per seat category.
5. The schedule moves to `published` and keeps `tripEventId`.

## Gaps to close in Phase 2

- Bus documents still need file upload; Phase 1 stores photo URLs and dates.
- `/api/drivers` is read-only here; driver records are made in Dispatch.
- The publishing fee flow stays on the existing Publish-a-trip page.
