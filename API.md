# Lumina API

The canonical API implementation lives in [`backend/`](backend/). It is a
Next.js Route Handler application backed by PostgreSQL and Prisma.

## Local base URL

```text
http://localhost:3000/api/v1
```

The Expo app reads this value from `EXPO_PUBLIC_API_URL` in the repository
root `.env`. Server-only configuration belongs in `backend/.env`; see
[`backend/.env.example`](backend/.env.example).

## Contract groups

- `/auth/register`, `/auth/login`, `/auth/me`, and `/auth/logout`
- `/events`, `/events/:eventId`, and `/organizer/events`
- `/venues` and `/venues/:venueId`
- `/posts`, post reactions, post reports, and post moderation
- `/courier-listings`, organizer courier inventory, parcels, and tracking
- `/admin/moderation/events` and `/admin/moderation/posts`

Success responses use `{ "data": ... }`; paginated lists may also include
`meta.nextCursor`. Errors use
`{ "error": { "code": "...", "message": "..." } }`.

Refer to [`backend/README.md`](backend/README.md) for setup, authentication,
workflow details, validation commands, and the complete endpoint inventory.

Business verification, team management, ticket-order payment, and refresh-token
routes are not part of the current backend contract. Client work for those
domains must not assume `/api/kyb`, `/api/team`, `/api/payments`, or
`/api/auth/refresh` exist until their backend slices are implemented.
