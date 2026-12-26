import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { DataSource } from 'typeorm';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { JwtPayload } from '../../src/common/types/auth-user';
import { assertSafeToMutate } from '../../src/database/safety';
import { SEED_PASSWORD, SEED_USERS, seedUsers } from '../../src/database/seeds/seed-users';
import { User } from '../../src/users/entities/user.entity';
import { ProviderAvailability, Role } from '../../src/users/user-role.enum';

export type SeedEmail = (typeof SEED_USERS)[number]['email'];

export interface TestContext {
  app: INestApplication<App>;
  dataSource: DataSource;
  http: () => ReturnType<typeof request>;
  tokens: Record<SeedEmail, string>;
  ids: Record<SeedEmail, string>;
}

export async function createTestContext(): Promise<TestContext> {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = moduleRef.createNestApplication<INestApplication<App>>();
  configureApp(app);
  await app.init();

  const dataSource = app.get(DataSource);
  await assertSafeToMutate(dataSource, 'test');
  await dataSource.runMigrations();
  await resetDatabase(dataSource);

  const http = () => request(app.getHttpServer());
  const tokens = {} as Record<SeedEmail, string>;
  const ids = {} as Record<SeedEmail, string>;
  for (const { email } of SEED_USERS) {
    const res = await http()
      .post('/auth/login')
      .send({ email, password: SEED_PASSWORD })
      .expect(200);
    const body = res.body as { accessToken: string; user: { id: string } };
    tokens[email] = body.accessToken;
    ids[email] = body.user.id;
  }

  return { app, dataSource, http, tokens, ids };
}

export async function resetDatabase(dataSource: DataSource): Promise<void> {
  await assertSafeToMutate(dataSource, 'test');
  await dataSource.query('TRUNCATE service_requests');
  await dataSource.query(
    `DELETE FROM users WHERE email NOT IN (${SEED_USERS.map((_, i) => `$${i + 1}`).join(', ')})`,
    [...SEED_USERS.map((u) => u.email)],
  );
  await seedUsers(dataSource);
}

export async function createAvailableProviders(
  ctx: TestContext,
  count: number,
): Promise<{ id: string; token: string }[]> {
  const repo = ctx.dataSource.getRepository(User);
  const jwt = ctx.app.get(JwtService);
  const providers = await repo.save(
    Array.from({ length: count }, (_, i) =>
      repo.create({
        email: `race-provider-${i}@example.com`,
        name: `Race Provider ${i}`,
        role: Role.PROVIDER,
        availability: ProviderAvailability.AVAILABLE,
        passwordHash: 'not-used',
      }),
    ),
  );
  return Promise.all(
    providers.map(async (p) => {
      const payload: JwtPayload = { sub: p.id, email: p.email, role: Role.PROVIDER };
      return { id: p.id, token: await jwt.signAsync(payload) };
    }),
  );
}

export const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

export const SAMPLE_REQUEST = {
  pickup: { latitude: 31.5204, longitude: 74.3587 },
  destination: { latitude: 31.4697, longitude: 74.2728 },
};

export async function createRequest(ctx: TestContext, customerToken: string): Promise<string> {
  const res = await ctx
    .http()
    .post('/requests')
    .set(auth(customerToken))
    .send(SAMPLE_REQUEST)
    .expect(201);
  return (res.body as { id: string }).id;
}
