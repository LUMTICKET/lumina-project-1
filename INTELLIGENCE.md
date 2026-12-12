# Bus operator workspace — Intelligence and optimisation

These pages use the transport core and operations records to help the owner
make decisions: maintenance, business analytics, demand-based scheduling,
notifications and advanced roles.

The API lives in `api/` and the app in the repository root. Both are wired to the
same contract. The server is the source of truth; the app reads these shapes.

## What the workspace covers

| Part | Goal | Doc |
| --- | --- | --- |
| Transport core | Fleet, routes, schedules, seat layouts. | `TRANSPORT-CORE.md` |
| Connected operations | Bookings, crews, boarding, terminals, money. | `OPERATIONS.md` |
| **Intelligence** | Maintenance, analytics, demand, notifications, permissions. | this page |

## Intelligence pages (UI)

| Page | Route slug | What the owner does |
| --- | --- | --- |
| Maintenance & fuel | `maintenance` | Record mileage, services, repairs and fuel. See bus health, spend and service-due warnings. |
| Business analytics | `analytics` | Revenue and occupancy per route and bus, revenue per passenger, period comparison, cancellations, demand by day and hour, driver performance, scheduling recommendations. |
| Notifications | `notifications` | Live alerts for unassigned trips, expiring licences, maintenance due, delays and payment problems. Mark read or delete. |
| Roles & access | `access` | The eight operating roles, who holds each role, and the permissions for each person. |

## Schema additions (`api/drizzle/schema.ts`)

### Maintenance record (`/api/maintenance`)

| Field | Type | Rule |
| --- | --- | --- |
| `vehicleId` | id | Required, owned bus |
| `kind` | `service` \| `repair` \| `fuel` | Required |
| `odometer` | number \| null | Higher reads replace earlier ones in the summary |
| `cost`, `currency` | number, string | Expense |
| `performedAt` | `YYYY-MM-DD` | Required |
| `nextServiceAt` | `YYYY-MM-DD` \| null | Due when the date is today or earlier |
| `note` | string \| null | Free text |

### Notification (`/api/notifications`)

`{ kind, title, body, severity, link, readAt, createdAt }`.
Severity is `info`, `warning` or `critical`. Alerts are generated from live
data when the list is read, and stored so read state survives.

Rules that create an alert:
- A trip in the next 48 hours has no bus or no driver.
- A driver licence expires in 30 days or less.
- The latest service date for a bus has passed.
- A trip has a delay or an incident open.
- An unpaid reservation passed its hold time.
- A bus is in maintenance or a driver is suspended.

### Business role assignment (`/api/business/access`)

`{ name, email, role, permissions, status }`.
Roles: `owner`, `operations-manager`, `fleet-manager`, `accountant`,
`dispatcher`, `driver`, `conductor`, `ticketing-agent`.
Permissions are a list from `BUSINESS_PERMISSIONS`, for example `fleet.manage`,
`bookings.view`, `boarding.scan`, `finance.manage`, `analytics.view`.
Each role has a default set (`DEFAULT_ROLE_PERMISSIONS`); the owner can change
the permissions of each person.

## Endpoints

| Method | Path | Purpose |
| --- | --- | --- |
| GET/POST | `/api/maintenance` | List and add records |
| PUT/DELETE | `/api/maintenance?id=` | Change or remove a record |
| GET | `/api/analytics?from=&to=` | Analytics payload |
| GET | `/api/notifications` | Alerts, generated then stored |
| PUT | `/api/notifications?id=` | Mark one read |
| POST | `/api/notifications` | Mark all read |
| DELETE | `/api/notifications?id=` | Remove one |
| GET | `/api/business/access` | Role templates, permissions and people |
| POST | `/api/business/access` | Assign a person |
| PUT/DELETE | `/api/business/access?id=` | Change or remove an assignment |

## Wiring rules

- The app and the API use camelCase. The API maps database rows to the app
  shapes in `api/lib/transport-api.ts`, so both sides agree on every field.
- Update and delete calls use an `?id=` query parameter, matching the existing
  API routes (`/api/fleet`, `/api/routes`, `/api/schedules`, `/api/staff`,
  `/api/terminals`, `/api/seat-templates`, `/api/maintenance`,
  `/api/business/access`).
- Booking actions stay on their own paths: `cancel`, `confirm-payment`, `board`,
  and `release-expired`.
- The database changes are applied by `api/lib/ensure-transport.ts`. It adds the
  new columns and tables safely on first use; run `npm run drizzle-kit:push` if
  you prefer to migrate with Drizzle.
- The app `tsconfig.json` excludes `api/`, because the API has its own
  TypeScript setup.

## Analytics response

`totals` (revenue, passengers, bookings, occupancy, revenue per passenger,
trips, cancelled trips, cancelled bookings, expenses), `comparison` (previous
revenue and percent change), `perRoute`, `perBus`, `departureTimes`,
`dailyDemand`, `driverPerformance`, `recommendations`, `unassignedTrips` and
`currency`.

Recommendations:
- Occupancy 85% or more: add a trip on that route.
- Occupancy 1–40%: reduce a departure or use a smaller bus.
- Trips without a bus or driver are counted for the notifications page.

## Gaps

- Permissions are stored and shown. Enforcing every permission on every route
  is the next step; today the owner account holds all permissions.
- Camera QR scanning still needs a scanner library; boarding accepts a typed or
  externally scanned code.
- Maintenance alerts read the newest service date; a mileage-based service rule
  can be added when the odometer history is longer.
