# API

The local API base is `http://localhost:4000/api/v1`. Responses use JSON. Success responses have `success: true` and a `data` field. Error responses have `success: false` and an `error` object containing a stable `code` and a human-readable `message`. Clients should branch on the HTTP status or error code.

## Implemented endpoints

| Method and path | Result |
| --- | --- |
| `GET /api/v1/health` | 200 with `{"success":true,"data":{"status":"ok"}}` when the API is serving requests. |
| `GET /api/v1/ready` | 200 with `{"success":true,"data":{"status":"ready","database":"up"}}` after a successful PostgreSQL query. |
| `GET /api/v1/ready` | 503 with `{"success":false,"error":{"code":"DATABASE_UNAVAILABLE","message":"Database is unavailable."}}` when the database is missing or unreachable. |

## Account endpoints

All endpoints below are relative to `/api/v1/account`. Send `Authorization: Bearer <Neon JWT>`. A verified email and active local account are required. The API synchronizes the signed identity on access. Profiles contain display name, username, email, bio, image URL, location, interest memberships and onboarding state.

| Endpoint | Request and result |
| --- | --- |
| `POST /sync` | Synchronize the identity and return its profile. Repeated calls use the same account. |
| `GET /me` | Read the caller's profile. |
| `GET /locations` and `GET /interests` | List catalog choices sorted by name. |
| `GET /username?username=trail_walker` | Return `{available: true}` or false. The caller may retain their current username. |
| `PUT /onboarding` | Supply `displayName`, `username`, `locationId` and `interestIds`. Save all fields and complete onboarding atomically. |
| `PATCH /me` | Supply one or more editable fields. Also accepts nullable `bio` and HTTPS `profileImageUrl`. An interest list replaces the current selection. |

Usernames contain 3–30 lowercase letters, numbers or underscores. Display names have 1–80 characters. Select a valid location UUID and 1–12 distinct interest UUIDs. Bios have a 300-character limit. Unknown fields and invalid selections return 400. A username collision returns 409. Authentication failures return 401, unverified or inactive accounts receive 403, and unavailable authentication infrastructure returns 503. Identity, email, role, status and onboarding flags are server-owned.

Both probes send `Cache-Control: no-store`. Unmatched endpoints return 404 with `NOT_FOUND`. The central error handler returns 400 for malformed JSON, 413 when a JSON request exceeds 100 KB, and 415 for unsupported request body encodings. Unexpected errors return 500 with a generic message. Responses handled by Express include an `X-Request-Id` for log correlation.
