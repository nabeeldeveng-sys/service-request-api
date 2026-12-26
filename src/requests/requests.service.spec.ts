import { ConflictException, NotFoundException } from '@nestjs/common';
import { AuthUser } from '../common/types/auth-user';
import { User } from '../users/entities/user.entity';
import { ProviderAvailability, Role } from '../users/user-role.enum';
import { UsersRepository } from '../users/users.repository';
import { ServiceRequest } from './entities/service-request.entity';
import { RequestStatus } from './request-status';
import { AcceptOutcome, RequestsRepository } from './requests.repository';
import { RequestsService } from './requests.service';

const customer: AuthUser = { id: 'customer-1', email: 'c@example.com', role: Role.CUSTOMER };
const otherCustomer: AuthUser = { id: 'customer-2', email: 'c2@example.com', role: Role.CUSTOMER };
const provider: AuthUser = { id: 'provider-1', email: 'p@example.com', role: Role.PROVIDER };
const otherProvider: AuthUser = { id: 'provider-2', email: 'p2@example.com', role: Role.PROVIDER };

function makeRequest(overrides: Partial<ServiceRequest> = {}): ServiceRequest {
  const now = new Date();
  return Object.assign(new ServiceRequest(), {
    id: 'request-1',
    customerId: customer.id,
    providerId: null,
    status: RequestStatus.PENDING,
    pickupLat: 1,
    pickupLng: 2,
    destinationLat: 3,
    destinationLng: 4,
    acceptedAt: null,
    completedAt: null,
    cancelledAt: null,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  });
}

describe('RequestsService', () => {
  let repo: jest.Mocked<RequestsRepository>;
  let users: jest.Mocked<UsersRepository>;
  let service: RequestsService;

  function providerIs(availability: ProviderAvailability): void {
    users.findProviderById.mockResolvedValue({ availability } as User);
  }

  beforeEach(() => {
    repo = {
      create: jest.fn(),
      findById: jest.fn(),
      findVisible: jest.fn(),
      accept: jest.fn(),
      complete: jest.fn(),
      cancel: jest.fn(),
    } as unknown as jest.Mocked<RequestsRepository>;
    users = { findProviderById: jest.fn() } as unknown as jest.Mocked<UsersRepository>;
    providerIs(ProviderAvailability.AVAILABLE);
    service = new RequestsService(repo, users);
  });

  describe('accept', () => {
    it.each<[AcceptOutcome['kind'], new (...args: never[]) => Error]>([
      ['not-found', NotFoundException],
      ['not-pending', ConflictException],
      ['provider-unavailable', ConflictException],
      ['provider-busy', ConflictException],
    ])('maps %s to %p', async (kind, expected) => {
      repo.accept.mockResolvedValue({ kind } as AcceptOutcome);

      await expect(service.accept(provider, 'request-1')).rejects.toBeInstanceOf(expected);
    });

    it.each(['accepted', 'already-held'] as const)(
      'treats %s as success and returns the full request',
      async (kind) => {
        repo.accept.mockResolvedValue({
          kind,
          request: makeRequest({ status: RequestStatus.ACCEPTED, providerId: provider.id }),
        });

        await expect(service.accept(provider, 'request-1')).resolves.toMatchObject({
          view: 'full',
          status: RequestStatus.ACCEPTED,
          providerId: provider.id,
          customerId: customer.id,
        });
      },
    );
  });

  describe('complete', () => {
    it('reports an invalid transition when the request is still pending', async () => {
      repo.complete.mockResolvedValue(null);
      repo.findById.mockResolvedValue(makeRequest());

      await expect(service.complete(provider, 'request-1')).rejects.toThrow(
        'Cannot change status from PENDING to COMPLETED',
      );
    });

    it('hides a request assigned to another provider', async () => {
      repo.complete.mockResolvedValue(null);
      repo.findById.mockResolvedValue(
        makeRequest({ status: RequestStatus.ACCEPTED, providerId: otherProvider.id }),
      );

      await expect(service.complete(provider, 'request-1')).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  describe('cancel', () => {
    it('hides another customer’s request', async () => {
      repo.cancel.mockResolvedValue(null);
      repo.findById.mockResolvedValue(makeRequest());

      await expect(service.cancel(otherCustomer, 'request-1')).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it('reports an invalid transition for an accepted request', async () => {
      repo.cancel.mockResolvedValue(null);
      repo.findById.mockResolvedValue(
        makeRequest({ status: RequestStatus.ACCEPTED, providerId: provider.id }),
      );

      await expect(service.cancel(customer, 'request-1')).rejects.toThrow(
        'Cannot change status from ACCEPTED to CANCELLED',
      );
    });
  });

  describe('list', () => {
    it.each([
      [ProviderAvailability.AVAILABLE, true],
      [ProviderAvailability.UNAVAILABLE, false],
    ])('includes the pending pool for a %s provider: %s', async (availability, included) => {
      providerIs(availability);
      repo.findVisible.mockResolvedValue([[], 0]);

      await service.list(provider, { limit: 20, offset: 0 });

      expect(repo.findVisible).toHaveBeenCalledWith(
        expect.objectContaining({ includePendingPool: included }),
      );
    });

    it('never asks for the pending pool on behalf of a customer', async () => {
      repo.findVisible.mockResolvedValue([[], 0]);

      await service.list(customer, { limit: 20, offset: 0 });

      expect(users.findProviderById).not.toHaveBeenCalled();
      expect(repo.findVisible).toHaveBeenCalledWith(
        expect.objectContaining({ includePendingPool: false }),
      );
    });
  });

  describe('findOne', () => {
    it('gives an available, unassigned provider a redacted summary of a pending request', async () => {
      repo.findById.mockResolvedValue(
        makeRequest({
          pickupLat: 31.52041,
          pickupLng: 74.35871,
          destinationLat: 31.4697,
          destinationLng: 74.2728,
        }),
      );

      const view = await service.findOne(otherProvider, 'request-1');

      expect(view).toEqual({
        view: 'summary',
        id: 'request-1',
        status: RequestStatus.PENDING,
        approximatePickup: { latitude: 31.52, longitude: 74.36 },
        approximateDestination: { latitude: 31.47, longitude: 74.27 },
        tripDistanceKm: 9.9,
        createdAt: expect.any(Date),
      });
      expect(view).not.toHaveProperty('customerId');
    });

    it('hides pending requests from an unavailable provider', async () => {
      providerIs(ProviderAvailability.UNAVAILABLE);
      repo.findById.mockResolvedValue(makeRequest());

      await expect(service.findOne(provider, 'request-1')).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it('gives the assigned provider full details even while unavailable', async () => {
      providerIs(ProviderAvailability.UNAVAILABLE);
      repo.findById.mockResolvedValue(
        makeRequest({ status: RequestStatus.ACCEPTED, providerId: provider.id }),
      );

      await expect(service.findOne(provider, 'request-1')).resolves.toMatchObject({
        view: 'full',
        customerId: customer.id,
      });
    });

    it('maps coordinates into nested pickup and destination objects', async () => {
      repo.findById.mockResolvedValue(makeRequest());

      await expect(service.findOne(customer, 'request-1')).resolves.toMatchObject({
        pickup: { latitude: 1, longitude: 2 },
        destination: { latitude: 3, longitude: 4 },
      });
    });
  });
});
