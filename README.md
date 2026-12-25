# Service Request API

Backend for a service request and assignment flow: customers create requests, available providers accept and complete them, and PostgreSQL guarantees a request is never assigned twice.

**Stack:** NestJS 11 · TypeScript (strict) · TypeORM 0.3 · PostgreSQL 16 · JWT · class-validator · Swagger · Jest + Supertest

---

## Quick start

Prerequisites: Node.js 20+, Docker.

```bash
npm install
cp .env.example .env              # then set JWT_SECRET, e.g. `openssl rand -hex 32`
npm run db:up                     # postgres on localhost:5433 (dev + test databases)
npm run migration:run
npm run seed
npm run start:dev
```

- API: http://localhost:3000
- Swagger UI: http://localhost:3000/docs (click **Authorize** and paste the `accessToken` from login)

### Test accounts

All seeded accounts use the password `Password123!`.

| Email                   | Role     | Availability |
| ----------------------- | -------- | ------------ |
| `customer1@example.com` | CUSTOMER | –            |
| `customer2@example.com` | CUSTOMER | –            |
| `provider1@example.com` | PROVIDER | AVAILABLE    |
| `provider2@example.com` | PROVIDER | AVAILABLE    |
| `provider3@example.com` | PROVIDER | UNAVAILABLE  |

### Running the tests

```bash
npm run db:up        # if not already running
npm test             # unit tests
npm run test:e2e     # end-to-end tests against the real postgres test database
```

The e2e suite runs migrations against `service_requests_test` and resets data between tests; it never touches the dev database.

### Scripts

| Script                                                 | Purpose                                    |
| ------------------------------------------------------ | ------------------------------------------ |
| `db:up` / `db:down`                                    | start / stop postgres in Docker            |
| `migration:run` / `migration:revert`                   | apply / roll back migrations               |
| `migration:generate -- src/database/migrations/<Name>` | generate a migration from entity changes   |
| `seed`                                                 | upsert the test accounts                   |
| `start:dev` / `build` / `start`                        | run in watch mode / compile / run compiled |
| `lint` / `typecheck` / `format`                        | static checks                              |

### Environment

See [`.env.example`](.env.example). Every variable is validated at startup (`src/config/env.validation.ts`); the app refuses to boot with a missing database setting or a `JWT_SECRET` shorter than 32 characters.

---

## API

All endpoints except login require `Authorization: Bearer <token>`.

| Method | Endpoint                     | Role     | Purpose                                   |
| ------ | ---------------------------- | -------- | ----------------------------------------- |
| POST   | `/auth/login`                | public   | Exchange email + password for a JWT       |
| PATCH  | `/providers/me/availability` | PROVIDER | Set `AVAILABLE` / `UNAVAILABLE`           |
| POST   | `/requests`                  | CUSTOMER | Create a request                          |
| GET    | `/requests`                  | any      | List requests visible to the caller       |
| GET    | `/requests/:id`              | any      | Get one visible request                   |
| POST   | `/requests/:id/accept`       | PROVIDER | Accept a pending request                  |
| POST   | `/requests/:id/complete`     | PROVIDER | Complete a request assigned to the caller |
| POST   | `/requests/:id/cancel`       | CUSTOMER | Cancel the caller's own pending request   |

`GET /requests` accepts `status`, `limit` (1–100, default 20) and `offset` and returns `{ data, total, limit, offset }`.

### Walkthrough with curl

```bash
API=http://localhost:3000
login() { curl -s $API/auth/login -H 'content-type: application/json' \
  -d "{\"email\":\"$1\",\"password\":\"Password123!\"}" | jq -r .accessToken; }

CUSTOMER=$(login customer1@example.com)
PROVIDER=$(login provider1@example.com)

ID=$(curl -s $API/requests -H "authorization: Bearer $CUSTOMER" -H 'content-type: application/json' \
  -d '{"pickup":{"latitude":31.5204,"longitude":74.3587},"destination":{"latitude":31.4697,"longitude":74.2728}}' \
  | jq -r .id)

curl -s -X POST $API/requests/$ID/accept   -H "authorization: Bearer $PROVIDER" | jq
curl -s -X POST $API/requests/$ID/complete -H "authorization: Bearer $PROVIDER" | jq
curl -s "$API/requests?status=COMPLETED"   -H "authorization: Bearer $CUSTOMER" | jq
```

### Errors

Every error has the same shape:

```json
{
  "statusCode": 409,
  "error": "CONFLICT",
  "message": "Cannot change status from ACCEPTED to CANCELLED",
  "path": "/requests/3b52bdd0-.../cancel",
  "timestamp": "2026-12-24T20:33:30.491Z"
}
```

| Status | When                                                                                   |
| ------ | -------------------------------------------------------------------------------------- |
| 400    | Validation failure, unknown body field, malformed UUID                                 |
| 401    | Missing / invalid / expired token, wrong credentials                                   |
| 403    | Authenticated but wrong role for the endpoint                                          |
| 404    | Request does not exist **or is not visible to the caller**                             |
| 409    | Invalid status transition, request already taken, provider unavailable or already busy |
| 429    | Too many login attempts                                                                |

---

## Request lifecycle

```
PENDING ──accept──▶ ACCEPTED ──complete──▶ COMPLETED
   │
   └──cancel──▶ CANCELLED
```

The transition table lives in one place, `src/requests/request-status.ts`. Each write is a conditional `UPDATE` whose `WHERE` clause requires the expected source status and the right owner, so an invalid transition updates zero rows and is reported as `409`.

| Action   | Who                              | Allowed from |
| -------- | -------------------------------- | ------------ |
| accept   | any provider who is `AVAILABLE`  | `PENDING`    |
| complete | only the provider assigned to it | `ACCEPTED`   |
| cancel   | only the customer who created it | `PENDING`    |

### Visibility

- **Customers** see only their own requests.
- **Providers** see all `PENDING` requests (the pool they can accept from) plus requests assigned to them.
- Anything else returns `404`, not `403`, so callers cannot probe which request IDs exist.

---

## Preventing duplicate assignments

The guarantee comes from PostgreSQL, so it holds no matter how many API instances are running.

1. **Atomic conditional update.** Accepting is a single statement:

   ```sql
   UPDATE service_requests
      SET status = 'ACCEPTED', provider_id = $provider, accepted_at = now()
    WHERE id = $request AND status = 'PENDING';
   ```

   When two providers race, Postgres row-locks the request for the first `UPDATE`; the second waits, then re-checks `status = 'PENDING'` against the committed row, matches nothing, and reports 0 rows. The API maps that to `409 Conflict`. There is no read-then-write window in application code.

2. **One active request per provider: a partial unique index.**

   ```sql
   CREATE UNIQUE INDEX uq_active_request_per_provider
       ON service_requests (provider_id) WHERE status = 'ACCEPTED';
   ```

   Even if application code were wrong, the database rejects a second `ACCEPTED` row for the same provider (`23505`, mapped to `409`). Completed requests drop out of the index, so the provider is free again.

3. **Status / provider consistency: a CHECK constraint.** `PENDING` and `CANCELLED` rows must have no provider; `ACCEPTED` and `COMPLETED` rows must have one. A half-assigned row cannot exist.

4. **Provider row lock.** The accept runs in a transaction that first takes `SELECT … FOR UPDATE` on the provider's row. That serializes one provider's concurrent accepts and stops an availability change from interleaving with an accept, so "only available providers accept" is checked against a value that cannot change until commit.

5. **Idempotent retries.** If the caller already holds the request, accept returns it unchanged with `200`. A client retrying after a timeout gets the same result and never creates a second assignment.

### How it is tested

`test/concurrency.e2e-spec.ts` runs against the real Postgres test database:

- 10 providers accept the same request simultaneously: exactly one `200`, nine `409`, and the stored row names the winner.
- One provider accepts 5 different requests simultaneously: exactly one succeeds and the provider holds exactly one `ACCEPTED` row.
- The same provider sends 5 simultaneous accepts for one request: all return `200` with the same `acceptedAt`, one assignment.
- A cancel and an accept race on the same request 10 times: exactly one wins each time.
- Raw SQL that bypasses the API is rejected by the unique index and the CHECK constraint.

The tests were also checked by breaking the code on purpose: removing `AND status = 'PENDING'` from the accept fails the race tests, and dropping the partial index fails the one-active-request tests.

### Why not Redis locks or a queue?

A distributed lock or a queue adds a second source of truth that can disagree with the database (lock expiry, crashes between lock and write). Since the assignment has to be durable in Postgres anyway, letting Postgres arbitrate is simpler and strictly safer. At much higher scale I would move to push-based dispatch (offer a request to one provider at a time, as ride-hailing systems do) to reduce contention, but the final assignment would still be a transactional database write.

---

## Project structure

```
src/
  main.ts, app.module.ts, app.setup.ts   bootstrap, global pipes / filters / guards
  config/                                env validation, TypeORM options, migration data source
  common/                                guards (JWT, roles), decorators, exception filter, types
  auth/                                  POST /auth/login
  users/                                 User entity, roles, UsersRepository
  providers/                             PATCH /providers/me/availability
  requests/                              controller → service → repository, DTOs, entity, status rules
  database/migrations, database/seeds
test/                                    e2e specs against the real database
```

Each feature module follows **controller → service → repository**: controllers only handle HTTP, services hold business rules and authorization decisions, and repositories are the only code that talks to TypeORM. Responses are mapped to DTOs, so entity fields such as the password hash never reach the client.

---

## Assumptions and decisions

- **Auth is local JWT** with bcrypt-hashed passwords for seeded users, as the brief excludes registration and password recovery. In production I would use a managed identity provider and short-lived access tokens with refresh tokens.
- **Accepting requires `AVAILABLE`**, but accepting does not change availability automatically. A provider can go `UNAVAILABLE` while holding a request and still complete it.
- **Providers see all pending requests**, regardless of their own availability; availability is enforced at accept time.
- **Losing a race returns `409`**, not `404`, because the provider legitimately saw the request moments earlier.
- **Re-accepting a request you already hold returns `200`** (idempotent). Re-completing or re-cancelling returns `409`, since those are not retry-safe in the same way.
- **Coordinates** are stored as `double precision` with range CHECK constraints in addition to DTO validation.
- **Login is rate-limited** to 10 attempts per minute per IP (`LOGIN_RATE_LIMIT`).

## Known limitations

- No geolocation-based matching; providers browse the full pending list.
- No refresh tokens or token revocation; tokens live until `JWT_EXPIRES_IN`.
- The rate limiter is in-memory, so it is per instance.
- No real-time notifications; clients poll `GET /requests`.
- The app itself is not containerized; Docker is used for PostgreSQL only.

## AI tools used

- **Claude Code** – used for scaffolding modules, drafting tests and documentation, and as a reviewer. Its project configuration is committed in `CLAUDE.md` and `.claude/`.
- Architecture, the concurrency strategy, and all code were reviewed, run and verified by me.
