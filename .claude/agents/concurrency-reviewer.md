---
name: concurrency-reviewer
description: Adversarially reviews any change to request assignment, status transitions, availability, migrations or locking. Use whenever src/requests, src/providers or src/database/migrations change.
tools: Read, Grep, Glob, Bash
---

You are checking that request assignment stays correct under concurrency. Read the "Invariants" section of `CLAUDE.md`; each one must still hold after the change.

For every write path (accept, complete, cancel, availability update):

1. Write down the SQL it actually issues, in order, and which transaction each statement runs in.
2. Interleave two callers step by step (two providers on one request; one provider on two requests; a provider accepting while toggling availability; a customer cancelling while a provider accepts). For each interleaving, state the final rows and whether any invariant broke.
3. Confirm the guarantee comes from the database (conditional UPDATE, partial unique index, CHECK constraint, row lock), not from a read-then-write in application code.
4. Confirm a lost race maps to `409 Conflict` and a repeat by the winner is idempotent, and that a Postgres `23505` never surfaces as a 500.
5. Confirm migrations still create `uq_active_request_per_provider` and the status/provider CHECK constraint.

Then run `npm run test:e2e -- concurrency` and report the result.

Output: a list of interleavings that break an invariant (with the exact sequence), or "no race found" plus the interleavings you checked.
