import { createRequest, createTestContext, resetDatabase, TestContext } from './utils/test-app';

describe('Database role constraints (e2e, bypassing the application)', () => {
  let ctx: TestContext;
  let customerId: string;
  let providerId: string;

  beforeAll(async () => {
    ctx = await createTestContext();
    customerId = ctx.ids['customer1@example.com'];
    providerId = ctx.ids['provider1@example.com'];
  });

  afterEach(() => resetDatabase(ctx.dataSource));
  afterAll(() => ctx.app.close());

  const insertRequest = (customer: string) =>
    ctx.dataSource.query(
      `INSERT INTO service_requests (customer_id, pickup_lat, pickup_lng, destination_lat, destination_lng)
       VALUES ($1, 0, 0, 1, 1)`,
      [customer],
    );

  it('accepts a request owned by a CUSTOMER', async () => {
    await expect(insertRequest(customerId)).resolves.toBeDefined();
  });

  it('rejects a request whose customer_id points at a PROVIDER', async () => {
    await expect(insertRequest(providerId)).rejects.toMatchObject({
      driverError: { code: '23503', constraint: 'fk_service_requests_customer' },
    });
  });

  it('rejects assigning a request to a CUSTOMER', async () => {
    const id = await createRequest(ctx, ctx.tokens['customer1@example.com']);

    await expect(
      ctx.dataSource.query(
        `UPDATE service_requests SET status = 'ACCEPTED', provider_id = $2 WHERE id = $1`,
        [id, ctx.ids['customer2@example.com']],
      ),
    ).rejects.toMatchObject({
      driverError: { code: '23503', constraint: 'fk_service_requests_provider' },
    });
  });

  it('rejects overriding the role columns to sneak past the foreign key', async () => {
    await expect(
      ctx.dataSource.query(
        `INSERT INTO service_requests (customer_id, customer_role, pickup_lat, pickup_lng, destination_lat, destination_lng)
         VALUES ($1, 'PROVIDER', 0, 0, 1, 1)`,
        [providerId],
      ),
    ).rejects.toMatchObject({
      driverError: { code: '23514', constraint: 'chk_service_requests_customer_role' },
    });
  });

  it('blocks changing the role of a user who is referenced by requests', async () => {
    await createRequest(ctx, ctx.tokens['customer1@example.com']);

    await expect(
      ctx.dataSource.query(
        `UPDATE users SET role = 'PROVIDER', availability = 'AVAILABLE' WHERE id = $1`,
        [customerId],
      ),
    ).rejects.toMatchObject({
      driverError: { code: '23503', constraint: 'fk_service_requests_customer' },
    });
  });

  it('keeps availability exclusive to providers', async () => {
    await expect(
      ctx.dataSource.query(`UPDATE users SET availability = 'AVAILABLE' WHERE id = $1`, [
        customerId,
      ]),
    ).rejects.toMatchObject({
      driverError: { code: '23514', constraint: 'chk_users_availability_only_for_providers' },
    });
  });
});
