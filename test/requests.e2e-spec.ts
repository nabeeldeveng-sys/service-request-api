import {
  auth,
  createRequest,
  createTestContext,
  resetDatabase,
  SAMPLE_REQUEST,
  TestContext,
} from './utils/test-app';

describe('Request lifecycle (e2e)', () => {
  let ctx: TestContext;
  let customer: string;
  let provider: string;

  beforeAll(async () => {
    ctx = await createTestContext();
    customer = ctx.tokens['customer1@example.com'];
    provider = ctx.tokens['provider1@example.com'];
  });

  afterEach(() => resetDatabase(ctx.dataSource));
  afterAll(() => ctx.app.close());

  it('creates a pending request with no provider', async () => {
    const res = await ctx
      .http()
      .post('/requests')
      .set(auth(customer))
      .send(SAMPLE_REQUEST)
      .expect(201);

    expect(res.body).toMatchObject({
      customerId: ctx.ids['customer1@example.com'],
      providerId: null,
      status: 'PENDING',
      pickup: SAMPLE_REQUEST.pickup,
      destination: SAMPLE_REQUEST.destination,
    });
    expect(res.body.id).toEqual(expect.any(String));
    expect(res.body.createdAt).toEqual(expect.any(String));
    expect(res.body.updatedAt).toEqual(expect.any(String));
  });

  it('runs the full happy path: create → accept → complete', async () => {
    const id = await createRequest(ctx, customer);

    const accepted = await ctx
      .http()
      .post(`/requests/${id}/accept`)
      .set(auth(provider))
      .expect(200);
    expect(accepted.body).toMatchObject({
      status: 'ACCEPTED',
      providerId: ctx.ids['provider1@example.com'],
    });
    expect(accepted.body.acceptedAt).toEqual(expect.any(String));
    expect(Date.parse(accepted.body.updatedAt)).toBeGreaterThan(
      Date.parse(accepted.body.createdAt),
    );

    const completed = await ctx
      .http()
      .post(`/requests/${id}/complete`)
      .set(auth(provider))
      .expect(200);
    expect(completed.body).toMatchObject({ status: 'COMPLETED' });
    expect(completed.body.completedAt).toEqual(expect.any(String));
  });

  it('lets the owning customer cancel a pending request', async () => {
    const id = await createRequest(ctx, customer);

    const res = await ctx.http().post(`/requests/${id}/cancel`).set(auth(customer)).expect(200);

    expect(res.body).toMatchObject({ status: 'CANCELLED', providerId: null });
  });

  it('frees the provider for a new request after completion', async () => {
    const first = await createRequest(ctx, customer);
    const second = await createRequest(ctx, customer);
    await ctx.http().post(`/requests/${first}/accept`).set(auth(provider)).expect(200);
    await ctx.http().post(`/requests/${first}/complete`).set(auth(provider)).expect(200);

    await ctx.http().post(`/requests/${second}/accept`).set(auth(provider)).expect(200);
  });

  describe('availability', () => {
    it('gives an unavailable provider the same answer for existing and unknown ids', async () => {
      const unavailable = ctx.tokens['provider3@example.com'];
      const id = await createRequest(ctx, customer);

      const existing = await ctx
        .http()
        .post(`/requests/${id}/accept`)
        .set(auth(unavailable))
        .expect(409);
      const unknown = await ctx
        .http()
        .post('/requests/6f1d2c1e-6a51-4c55-9d5e-3f1f2b9a7c10/accept')
        .set(auth(unavailable))
        .expect(409);

      expect(existing.body.message).toBe(unknown.body.message);
    });

    it('rejects acceptance by an unavailable provider', async () => {
      const id = await createRequest(ctx, customer);

      const res = await ctx
        .http()
        .post(`/requests/${id}/accept`)
        .set(auth(ctx.tokens['provider3@example.com']))
        .expect(409);

      expect(res.body.message).toMatch(/AVAILABLE/);
    });

    it('allows acceptance once the provider becomes available', async () => {
      const unavailable = ctx.tokens['provider3@example.com'];
      const id = await createRequest(ctx, customer);

      const toggled = await ctx
        .http()
        .patch('/providers/me/availability')
        .set(auth(unavailable))
        .send({ availability: 'AVAILABLE' })
        .expect(200);
      expect(toggled.body.availability).toBe('AVAILABLE');

      await ctx.http().post(`/requests/${id}/accept`).set(auth(unavailable)).expect(200);
    });

    it('rejects an unknown availability value', async () => {
      await ctx
        .http()
        .patch('/providers/me/availability')
        .set(auth(provider))
        .send({ availability: 'BUSY' })
        .expect(400);
    });
  });

  describe('invalid status transitions', () => {
    async function acceptedRequest(): Promise<string> {
      const id = await createRequest(ctx, customer);
      await ctx.http().post(`/requests/${id}/accept`).set(auth(provider)).expect(200);
      return id;
    }

    it('cannot complete a pending request', async () => {
      const id = await createRequest(ctx, customer);

      const res = await ctx.http().post(`/requests/${id}/complete`).set(auth(provider)).expect(409);

      expect(res.body.message).toBe('Cannot change status from PENDING to COMPLETED');
    });

    it('cannot cancel an accepted request', async () => {
      const id = await acceptedRequest();

      const res = await ctx.http().post(`/requests/${id}/cancel`).set(auth(customer)).expect(409);

      expect(res.body.message).toBe('Cannot change status from ACCEPTED to CANCELLED');
    });

    it('cannot accept a cancelled request', async () => {
      const id = await createRequest(ctx, customer);
      await ctx.http().post(`/requests/${id}/cancel`).set(auth(customer)).expect(200);

      await ctx.http().post(`/requests/${id}/accept`).set(auth(provider)).expect(409);
    });

    it('cannot cancel a request twice', async () => {
      const id = await createRequest(ctx, customer);
      await ctx.http().post(`/requests/${id}/cancel`).set(auth(customer)).expect(200);

      await ctx.http().post(`/requests/${id}/cancel`).set(auth(customer)).expect(409);
    });

    it('cannot accept or complete a completed request again', async () => {
      const id = await acceptedRequest();
      await ctx.http().post(`/requests/${id}/complete`).set(auth(provider)).expect(200);

      await ctx.http().post(`/requests/${id}/complete`).set(auth(provider)).expect(409);
      await ctx
        .http()
        .post(`/requests/${id}/accept`)
        .set(auth(ctx.tokens['provider2@example.com']))
        .expect(409);
    });
  });

  describe('validation', () => {
    it.each([
      ['out-of-range latitude', { ...SAMPLE_REQUEST, pickup: { latitude: 91, longitude: 0 } }],
      [
        'out-of-range longitude',
        { ...SAMPLE_REQUEST, destination: { latitude: 0, longitude: 181 } },
      ],
      ['missing destination', { pickup: SAMPLE_REQUEST.pickup }],
      [
        'non-numeric coordinate',
        { ...SAMPLE_REQUEST, pickup: { latitude: 'north', longitude: 0 } },
      ],
      [
        'numeric string coordinate',
        { ...SAMPLE_REQUEST, pickup: { latitude: '31.5', longitude: '74.3' } },
      ],
      ['unknown field', { ...SAMPLE_REQUEST, providerId: '00000000-0000-0000-0000-000000000000' }],
    ])('rejects %s with 400 and the standard error shape', async (_label, body) => {
      const res = await ctx.http().post('/requests').set(auth(customer)).send(body).expect(400);

      expect(res.body).toEqual({
        statusCode: 400,
        error: 'BAD_REQUEST',
        message: expect.anything(),
        path: '/requests',
        timestamp: expect.any(String),
      });
    });

    it('rejects a malformed request id', async () => {
      await ctx.http().post('/requests/not-a-uuid/accept').set(auth(provider)).expect(400);
    });

    it('returns 404 for a request that does not exist', async () => {
      await ctx
        .http()
        .post('/requests/6f1d2c1e-6a51-4c55-9d5e-3f1f2b9a7c10/accept')
        .set(auth(provider))
        .expect(404);
    });

    it('rejects invalid pagination', async () => {
      await ctx.http().get('/requests?limit=1000').set(auth(customer)).expect(400);
      await ctx.http().get('/requests?status=DONE').set(auth(customer)).expect(400);
    });
  });
});
