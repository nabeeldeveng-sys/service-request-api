---
name: nestjs-module
description: How to add or extend a feature module in this repo (controller, service, repository, DTOs, entity, migration, tests). Use when creating a new endpoint or feature folder under src/.
---

# Adding a feature module

Follow the existing `src/requests` module as the reference implementation.

## Files

```
src/<feature>/
  <feature>.module.ts          imports TypeOrmModule.forFeature([Entity]); provides service + repository
  <feature>.controller.ts
  <feature>.service.ts
  <feature>.service.spec.ts
  <feature>.repository.ts
  dto/<action>-<feature>.dto.ts
  dto/<feature>-response.dto.ts
  entities/<feature>.entity.ts
```

Register the module in `src/app.module.ts`.

## Steps

1. **Entity** – columns in snake_case via `name:`, timestamps with `@CreateDateColumn` / `@UpdateDateColumn` (`timestamptz`). Express DB rules (`@Check`, `@Index({ unique, where })`) on the entity so they appear in generated migrations.
2. **Migration** – `npm run migration:generate -- src/database/migrations/<Name>`, read the generated SQL, then `npm run migration:run`. Never enable `synchronize`.
3. **Repository** – an `@Injectable()` class wrapping `Repository<Entity>` / `DataSource`. Every query, lock and transaction lives here. Methods return entities or `null`; they do not throw HTTP exceptions.
4. **Service** – business rules and authorization. Throws `NotFoundException`, `ForbiddenException`, `ConflictException`, `BadRequestException`. Maps entities to response DTOs.
5. **DTOs** – class-validator on every field; use `@Type(() => Number)` for numeric query params; add `@ApiProperty` only where the swagger CLI plugin cannot infer it.
6. **Controller** – thin. `@Roles(...)` for role checks, `@CurrentUser()` for the caller, `ParseUUIDPipe` on ids, `@HttpCode` when the default is wrong.
7. **Tests** – unit-test service rules with the repository mocked; add an e2e spec under `test/` for anything that depends on real SQL (constraints, locking, authorization across users).

## Checks before finishing

`npm run typecheck && npm run lint && npm test && npm run test:e2e`, then run the `code-reviewer` agent.
