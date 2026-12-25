import { ConflictException, NotFoundException } from '@nestjs/common';
import { AuthUser } from '../common/types/auth-user';
import { Role } from '../users/user-role.enum';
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
  let service: RequestsService;

  beforeEach(() => {
    repo = {
      create: jest.fn(),
      findById: jest.fn(),
      findVisible: jest.fn(),
      accept: jest.fn(),
      complete: jest.fn(),
      cancel: jest.fn(),
    } as unknown as jest.Mocked<RequestsRepository>;
    service = new RequestsService(repo);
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

    it('returns the request for both a fresh and a repeated accept', async () => {
      const accepted = makeRequest({ status: RequestStatus.ACCEPTED, providerId: provider.id });
      repo.accept.mockResolvedValueOnce({ kind: 'accepted', request: accepted });
      repo.accept.mockResolvedValueOnce({ kind: 'already-held', request: accepted });

      const first = await service.accept(provider, 'request-1');
      const second = await service.accept(provider, 'request-1');

      expect(first).toEqual(second);
      expect(first).toMatchObject({ status: RequestStatus.ACCEPTED, providerId: provider.id });
    });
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

  describe('findOne', () => {
    it('lets any provider see a pending request', async () => {
      repo.findById.mockResolvedValue(makeRequest());

      await expect(service.findOne(otherProvider, 'request-1')).resolves.toMatchObject({
        id: 'request-1',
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
