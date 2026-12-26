import {
  auth,
  createAvailableProviders,
  createRequest,
  createTestContext,
  resetDatabase,
  TestContext,
} from './utils/test-app';

describe('Assignment concurrency against the real database (e2e)', () => {
  let ctx: TestContext;
  let customer: string;

  beforeAll(async () => {
    ctx = await createTestContext();
    customer = ctx.tokens['customer1@example.com'];
  });

  afterEach(() => resetDatabase(ctx.dataSource));
  afterAll(() => ctx.app.close());

  async function dbRow(id: string): Promise<{ status: string; provider_id: string | null }> {
    const [row] = await ctx.dataSource.query<{ status: string; provider_id: string | null }[]>(
      'SELECT status, provider_id FROM service_requests WHERE id = $1',
      [id],
    );
    return row;
  }

  it('lets exactly one of many providers win a simultaneous accept', async () => {
    const id = await createRequest(ctx, customer);
    const providers = await createAvailableProviders(ctx, 10);

    const responses = await Promise.all(
      providers.map((p) => ctx.http().post(`/requests/${id}/accept`).set(auth(p.token))),
    );

    const winners = responses.filter((r) => r.status === 200);
    const losers = responses.filter((r) => r.status === 409);
    expect(winners).toHaveLength(1);
    expect(losers).toHaveLength(providers.length - 1);

    const winnerId = (winners[0].body as { providerId: string }).providerId;
    expect(await dbRow(id)).toEqual({ status: 'ACCEPTED', provider_id: winnerId });
  });

  it('lets a provider hold only one active request when accepting many at once', async () => {
    const provider = ctx.tokens['provider1@example.com'];
    const ids = await Promise.all(Array.from({ length: 5 }, () => createRequest(ctx, customer)));

    const responses = await Promise.all(
      ids.map((id) => ctx.http().post(`/requests/${id}/accept`).set(auth(provider))),
    );

    expect(responses.filter((r) => r.status === 200)).toHaveLength(1);
    expect(responses.filter((r) => r.status === 409)).toHaveLength(4);

    const [{ count }] = await ctx.dataSource.query<{ count: number }[]>(
      `SELECT count(*)::int AS count FROM service_requests WHERE provider_id = $1 AND status = 'ACCEPTED'`,
      [ctx.ids['provider1@example.com']],
    );
    expect(count).toBe(1);
  });

  it('rejects a second accept while the provider already has an active request', async () => {
    const provider = ctx.tokens['provider1@example.com'];
    const first = await createRequest(ctx, customer);
    const second = await createRequest(ctx, customer);
    await ctx.http().post(`/requests/${first}/accept`).set(auth(provider)).expect(200);

    const res = await ctx.http().post(`/requests/${second}/accept`).set(auth(provider)).expect(409);

    expect(res.body.message).toBe('Provider already has an active request');
    expect(await dbRow(second)).toEqual({ status: 'PENDING', provider_id: null });
  });

  it('treats repeated accepts by the same provider as idempotent', async () => {
    const provider = ctx.tokens['provider1@example.com'];
    const id = await createRequest(ctx, customer);

    const responses = await Promise.all(
      Array.from({ length: 5 }, () =>
        ctx.http().post(`/requests/${id}/accept`).set(auth(provider)),
      ),
    );
    const again = await ctx.http().post(`/requests/${id}/accept`).set(auth(provider)).expect(200);

    expect(responses.map((r) => r.status)).toEqual([200, 200, 200, 200, 200]);
    const acceptedAt = new Set(
      [...responses, again].map((r) => (r.body as { acceptedAt: string }).acceptedAt),
    );
    expect(acceptedAt.size).toBe(1);
    expect(await dbRow(id)).toEqual({
      status: 'ACCEPTED',
      provider_id: ctx.ids['provider1@example.com'],
    });
  });

  it('never lets a cancel and an accept both succeed', async () => {
    for (let i = 0; i < 10; i++) {
      const id = await createRequest(ctx, customer);
      const provider = ctx.tokens[i % 2 ? 'provider1@example.com' : 'provider2@example.com'];

      const [cancel, accept] = await Promise.all([
        ctx.http().post(`/requests/${id}/cancel`).set(auth(customer)),
        ctx.http().post(`/requests/${id}/accept`).set(auth(provider)),
      ]);

      expect([cancel.status, accept.status].sort()).toEqual([200, 409]);
      const row = await dbRow(id);
      expect(row.status).toBe(cancel.status === 200 ? 'CANCELLED' : 'ACCEPTED');

      await ctx.dataSource.query(
        `UPDATE service_requests SET status = 'COMPLETED' WHERE status = 'ACCEPTED'`,
      );
    }
  });

  it('re-reads availability after waiting for the provider lock, so a concurrent change wins', async () => {
    const providerId = ctx.ids['provider1@example.com'];
    const id = await createRequest(ctx, customer);
    const runner = ctx.dataSource.createQueryRunner();
    await runner.connect();
    await runner.startTransaction();
    try {
      await runner.query(`UPDATE users SET availability = 'UNAVAILABLE' WHERE id = $1`, [
        providerId,
      ]);

      const accept = ctx
        .http()
        .post(`/requests/${id}/accept`)
        .set(auth(ctx.tokens['provider1@example.com']))
        .then((r) => r);
      await waitForLockWaiters(1);
      await runner.commitTransaction();

      const res = await accept;
      expect(res.status).toBe(409);
      expect(res.body.message).toBe('Provider must be AVAILABLE to accept requests');
      expect(await dbRow(id)).toEqual({ status: 'PENDING', provider_id: null });
    } finally {
      if (runner.isTransactionActive) await runner.rollbackTransaction();
      await runner.release();
    }
  });

  async function waitForLockWaiters(count: number): Promise<void> {
    for (let attempt = 0; attempt < 100; attempt++) {
      const [{ waiting }] = await ctx.dataSource.query<{ waiting: number }[]>(
        `SELECT count(*)::int AS waiting FROM pg_stat_activity
          WHERE datname = current_database() AND wait_event_type = 'Lock'`,
      );
      if (waiting >= count) return;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    throw new Error('accept never blocked on the provider row lock');
  }

  describe('database-level guarantees (bypassing the application)', () => {
    it('refuses a second ACCEPTED row for the same provider', async () => {
      const providerId = ctx.ids['provider1@example.com'];
      const first = await createRequest(ctx, customer);
      const second = await createRequest(ctx, customer);
      const assign = `UPDATE service_requests SET status = 'ACCEPTED', provider_id = $2 WHERE id = $1`;
      await ctx.dataSource.query(assign, [first, providerId]);

      await expect(ctx.dataSource.query(assign, [second, providerId])).rejects.toMatchObject({
        driverError: { code: '23505', constraint: 'uq_active_request_per_provider' },
      });
    });

    it('refuses an ACCEPTED request without a provider, or a PENDING one with a provider', async () => {
      const id = await createRequest(ctx, customer);

      await expect(
        ctx.dataSource.query(`UPDATE service_requests SET status = 'ACCEPTED' WHERE id = $1`, [id]),
      ).rejects.toMatchObject({ driverError: { code: '23514' } });
      await expect(
        ctx.dataSource.query(`UPDATE service_requests SET provider_id = $2 WHERE id = $1`, [
          id,
          ctx.ids['provider1@example.com'],
        ]),
      ).rejects.toMatchObject({ driverError: { code: '23514' } });
    });
  });
});
