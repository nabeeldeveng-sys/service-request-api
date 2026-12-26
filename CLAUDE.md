# Service Request API

NestJS backend where customers create service requests and available providers accept and complete them.
The core requirement is race-safe assignment enforced by PostgreSQL, not by application code alone.

## Stack

NestJS 11 · TypeScript (strict) · TypeORM 0.3 · PostgreSQL 16 (Docker) · JWT + bcrypt · class-validator · Swagger · Jest + Supertest

## Commands

```bash
npm run db:up            # start postgres in docker (port 5433, dev + test databases)
npm run migration:run    # apply migrations to the dev database
npm run seed             # insert test customers and providers
npm run start:dev        # http://localhost:3000, swagger at /docs
npm run lint             # eslint
npm run typecheck        # tsc --noEmit
npm test                 # unit tests (co-located *.spec.ts)
npm run test:e2e         # e2e tests against the real test database
npm run verify           # everything CI runs
```

Run `npm run verify` (lint, typecheck, build, unit + e2e) before calling any task done.

## Layout

Feature modules live directly under `src/`, one folder per feature:

```
src/<feature>/
  <feature>.module.ts
  <feature>.controller.ts      HTTP only: routes, DTOs, status codes, swagger decorators
  <feature>.service.ts         business rules, transitions, authorization decisions
  <feature>.service.spec.ts    unit tests, repository mocked
  <feature>.repository.ts      the only layer that touches TypeORM / SQL
  dto/  entities/
src/common/                    guards, decorators, filters, shared types
src/config/                    env validation, typeorm config shared with the migration CLI
src/database/                  migrations and seed script
test/                          e2e specs that hit the real database
```

Dependency direction: controller → service → repository → TypeORM. Never skip a layer, never import a repository into a controller.

## Invariants (do not weaken)

1. A request has at most one provider. Accept is a single conditional `UPDATE ... WHERE status = 'PENDING'`; zero affected rows means someone else won.
2. A provider has at most one `ACCEPTED` request. Enforced by the partial unique index `uq_active_request_per_provider` on `provider_id WHERE status = 'ACCEPTED'`.
3. Status and provider stay consistent. Enforced by a CHECK constraint: `PENDING`/`CANCELLED` have no provider, `ACCEPTED`/`COMPLETED` have one.
4. Accept runs in a transaction that locks the provider row (`FOR UPDATE`) so availability cannot flip mid-accept.
5. Re-accepting a request you already hold returns it unchanged (idempotent), never a second assignment.
6. Allowed transitions live only in `src/requests/request-status.ts`: `PENDING → ACCEPTED | CANCELLED`, `ACCEPTED → COMPLETED`.
7. Users get `404` for requests they are not allowed to see, so existence is not leaked.
8. Only the customer and the assigned provider get the full request. Available, unassigned providers get `PendingRequestSummaryDto` (no customer id, rounded coordinates); unavailable providers see no pending requests.
9. `customer_id` / `provider_id` can only reference users with the matching role, via composite foreign keys onto `users (id, role)`.
10. Anything that deletes or overwrites data (tests, seed, migration revert) calls `assertSafeToMutate` first. Tests need `NODE_ENV=test` and a database name ending in `_test`; seed and revert need `NODE_ENV` of development/test and the database listed in `DESTRUCTIVE_OPS_ALLOWED_DATABASES`.

Any change to assignment logic must keep `test/concurrency.e2e-spec.ts` green and should be reviewed with the `concurrency-reviewer` agent.

## Conventions

- Guards are global and deny by default; mark open routes with `@Public()`, restrict roles with `@Roles()`.
- Validate every input with class-validator DTOs; the global `ValidationPipe` uses `whitelist` and `forbidNonWhitelisted`.
- Return response DTOs, never entities, so private fields cannot leak.
- Throw Nest HTTP exceptions from services; the global exception filter owns the error shape `{ statusCode, error, message, path, timestamp }`.
- Schema changes go through a new migration; never edit an applied migration and never use `synchronize`.
- Configuration comes from env vars validated at startup; no secrets in the repo, only `.env.example`.
- Comments only for a non-obvious _why_. No banners, no restating code, no JSDoc on ordinary functions.

## Out of scope (deliberate)

Registration, password recovery, Redis, queues, WebSockets, multi-tenancy, frontend, deployment. See the README "Decisions" section before adding any of these.
