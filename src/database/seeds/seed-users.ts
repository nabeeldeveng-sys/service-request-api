import * as bcrypt from 'bcryptjs';
import { DataSource } from 'typeorm';
import { User } from '../../users/entities/user.entity';
import { ProviderAvailability, Role } from '../../users/user-role.enum';

export const SEED_PASSWORD = 'Password123!';

export const SEED_USERS = [
  {
    email: 'customer1@example.com',
    name: 'Alice Customer',
    role: Role.CUSTOMER,
    availability: null,
  },
  { email: 'customer2@example.com', name: 'Bob Customer', role: Role.CUSTOMER, availability: null },
  {
    email: 'provider1@example.com',
    name: 'Carol Provider',
    role: Role.PROVIDER,
    availability: ProviderAvailability.AVAILABLE,
  },
  {
    email: 'provider2@example.com',
    name: 'Dave Provider',
    role: Role.PROVIDER,
    availability: ProviderAvailability.AVAILABLE,
  },
  {
    email: 'provider3@example.com',
    name: 'Erin Provider',
    role: Role.PROVIDER,
    availability: ProviderAvailability.UNAVAILABLE,
  },
] as const;

export async function seedUsers(dataSource: DataSource): Promise<void> {
  const passwordHash = await bcrypt.hash(SEED_PASSWORD, 10);
  await dataSource.getRepository(User).upsert(
    SEED_USERS.map((u) => ({ ...u, passwordHash })),
    { conflictPaths: ['email'] },
  );
}
