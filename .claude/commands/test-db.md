---
description: Start Postgres, apply migrations to the test database and run the e2e suite
argument-hint: [jest name filter]
---

1. Run `npm run db:up` and wait until `docker compose ps` shows the database as healthy.
2. Run `npm run test:e2e -- $ARGUMENTS`.
3. If anything fails, show the failing test names and the assertion output, read the code under test, and explain the cause before proposing a fix. Do not change a test to make it pass unless the test itself is wrong, and say so if it is.
