import {
  auth,
  createRequest,
  createTestContext,
  resetDatabase,
  SAMPLE_REQUEST,
  TestContext,
} from './utils/test-app';

describe('Authentication and authorization (e2e)', () => {
  let ctx: TestContext;
  let customer1: string;
  let customer2: string;
  let provider1: string;
  let provider2: string;

  beforeAll(async () => {
    ctx = await createTestContext();
    customer1 = ctx.tokens['customer1@example.com'];
    customer2 = ctx.tokens['customer2@example.com'];
    provider1 = ctx.tokens['provider1@example.com'];
    provider2 = ctx.tokens['provider2@example.com'];
  });

  afterEach(() => resetDatabase(ctx.dataSource));
  afterAll(() => ctx.app.close());

  describe('login', () => {
    it('returns a bearer token and the public user profile', async () => {
      const res = await ctx
        .http()
        .post('/auth/login')
        .send({ email: 'customer1@example.com', password: 'Password123!' })
        .expect(200);

      expect(res.body).toMatchObject({ tokenType: 'Bearer', user: { role: 'CUSTOMER' } });
      expect(res.body.accessToken).toEqual(expect.any(String));
      expect(JSON.stringify(res.body)).not.toMatch(/password/i);
    });

    it('rejects a wrong password and an unknown email with the same 401', async () => {
      const wrongPassword = await ctx
        .http()
        .post('/auth/login')
        .send({ email: 'customer1@example.com', password: 'WrongPass123' })
        .expect(401);
      const unknownEmail = await ctx
        .http()
        .post('/auth/login')
        .send({ email: 'nobody@example.com', password: 'Password123!' })
        .expect(401);

      expect(wrongPassword.body.message).toBe(unknownEmail.body.message);
    });
  });

  describe('authentication', () => {
    it('rejects requests without a token', async () => {
      await ctx.http().get('/requests').expect(401);
    });

    it('rejects a tampered token', async () => {
      await ctx
        .http()
        .get('/requests')
        .set(auth(`${customer1}x`))
        .expect(401);
    });
  });

  describe('role checks', () => {
    it('forbids providers from creating requests', async () => {
      await ctx.http().post('/requests').set(auth(provider1)).send(SAMPLE_REQUEST).expect(403);
    });

    it('forbids customers from accepting or completing requests', async () => {
      const id = await createRequest(ctx, customer1);

      await ctx.http().post(`/requests/${id}/accept`).set(auth(customer1)).expect(403);
      await ctx.http().post(`/requests/${id}/complete`).set(auth(customer1)).expect(403);
    });

    it('forbids providers from cancelling requests', async () => {
      const id = await createRequest(ctx, customer1);

      await ctx.http().post(`/requests/${id}/cancel`).set(auth(provider1)).expect(403);
    });

    it('forbids customers from changing availability', async () => {
      await ctx
        .http()
        .patch('/providers/me/availability')
        .set(auth(customer1))
        .send({ availability: 'AVAILABLE' })
        .expect(403);
    });
  });

  describe('ownership', () => {
    it('hides one customer’s request from another customer', async () => {
      const id = await createRequest(ctx, customer1);

      await ctx.http().get(`/requests/${id}`).set(auth(customer2)).expect(404);
      await ctx.http().post(`/requests/${id}/cancel`).set(auth(customer2)).expect(404);

      const list = await ctx.http().get('/requests').set(auth(customer2)).expect(200);
      expect(list.body).toMatchObject({ data: [], total: 0 });
    });

    it('hides a request accepted by one provider from other providers', async () => {
      const id = await createRequest(ctx, customer1);
      await ctx.http().post(`/requests/${id}/accept`).set(auth(provider1)).expect(200);

      await ctx.http().get(`/requests/${id}`).set(auth(provider2)).expect(404);
      await ctx.http().post(`/requests/${id}/complete`).set(auth(provider2)).expect(404);

      const list = await ctx.http().get('/requests').set(auth(provider2)).expect(200);
      expect(list.body.data).toHaveLength(0);
    });

    it('shows customers only their own requests', async () => {
      const own = await createRequest(ctx, customer1);
      await createRequest(ctx, customer2);

      const list = await ctx.http().get('/requests').set(auth(customer1)).expect(200);

      expect(list.body.total).toBe(1);
      expect(list.body.data.map((r: { id: string }) => r.id)).toEqual([own]);
    });

    it('shows providers pending requests plus their own assignments', async () => {
      const pending = await createRequest(ctx, customer1);
      const mine = await createRequest(ctx, customer2);
      const theirs = await createRequest(ctx, customer2);
      await ctx.http().post(`/requests/${mine}/accept`).set(auth(provider1)).expect(200);
      await ctx.http().post(`/requests/${theirs}/accept`).set(auth(provider2)).expect(200);

      const list = await ctx.http().get('/requests').set(auth(provider1)).expect(200);
      const ids = list.body.data.map((r: { id: string }) => r.id);

      expect(ids).toEqual(expect.arrayContaining([pending, mine]));
      expect(ids).not.toContain(theirs);

      const filtered = await ctx
        .http()
        .get('/requests?status=ACCEPTED')
        .set(auth(provider1))
        .expect(200);
      expect(filtered.body.data.map((r: { id: string }) => r.id)).toEqual([mine]);
    });
  });
});
