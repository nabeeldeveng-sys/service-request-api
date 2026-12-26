import { Injectable } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { Brackets, DataSource, EntityManager, Repository } from 'typeorm';
import { isUniqueViolation } from '../common/pg-errors';
import { User } from '../users/entities/user.entity';
import { ProviderAvailability, Role } from '../users/user-role.enum';
import {
  ACTIVE_REQUEST_PER_PROVIDER_INDEX,
  ServiceRequest,
} from './entities/service-request.entity';
import { RequestStatus } from './request-status';

export interface NewServiceRequest {
  customerId: string;
  pickupLat: number;
  pickupLng: number;
  destinationLat: number;
  destinationLng: number;
}

export interface VisibleRequestsQuery {
  userId: string;
  role: Role;
  includePendingPool: boolean;
  status?: RequestStatus;
  limit: number;
  offset: number;
}

export type AcceptOutcome =
  | { kind: 'accepted'; request: ServiceRequest }
  | { kind: 'already-held'; request: ServiceRequest }
  | { kind: 'not-found' }
  | { kind: 'not-pending' }
  | { kind: 'provider-unavailable' }
  | { kind: 'provider-busy' };

@Injectable()
export class RequestsRepository {
  constructor(
    @InjectRepository(ServiceRequest) private readonly requests: Repository<ServiceRequest>,
    @InjectDataSource() private readonly dataSource: DataSource,
  ) {}

  create(data: NewServiceRequest): Promise<ServiceRequest> {
    return this.requests.save(this.requests.create({ ...data, status: RequestStatus.PENDING }));
  }

  findById(id: string): Promise<ServiceRequest | null> {
    return this.requests.findOneBy({ id });
  }

  findVisible(query: VisibleRequestsQuery): Promise<[ServiceRequest[], number]> {
    const qb = this.requests.createQueryBuilder('r');

    if (query.role === Role.CUSTOMER) {
      qb.where('r.customerId = :userId', { userId: query.userId });
    } else {
      qb.where(
        new Brackets((w) => {
          w.where('r.providerId = :userId', { userId: query.userId });
          if (query.includePendingPool) {
            w.orWhere('r.status = :pending', { pending: RequestStatus.PENDING });
          }
        }),
      );
    }

    if (query.status) qb.andWhere('r.status = :status', { status: query.status });

    return qb
      .orderBy('r.createdAt', 'DESC')
      .addOrderBy('r.id', 'ASC')
      .take(query.limit)
      .skip(query.offset)
      .getManyAndCount();
  }

  async accept(requestId: string, providerId: string): Promise<AcceptOutcome> {
    try {
      return await this.dataSource.transaction((em) =>
        this.acceptInTransaction(em, requestId, providerId),
      );
    } catch (error) {
      if (isUniqueViolation(error, ACTIVE_REQUEST_PER_PROVIDER_INDEX))
        return { kind: 'provider-busy' };
      throw error;
    }
  }

  private async acceptInTransaction(
    em: EntityManager,
    requestId: string,
    providerId: string,
  ): Promise<AcceptOutcome> {
    // serializes this provider's accepts and availability changes for the rest of the transaction
    const provider = await em
      .createQueryBuilder(User, 'u')
      .setLock('pessimistic_write')
      .where('u.id = :providerId AND u.role = :role', { providerId, role: Role.PROVIDER })
      .getOne();

    const current = await em.findOneBy(ServiceRequest, { id: requestId });
    if (current?.status === RequestStatus.ACCEPTED && current.providerId === providerId) {
      return { kind: 'already-held', request: current };
    }
    // checked before existence so an unavailable provider learns nothing about which ids exist
    if (provider?.availability !== ProviderAvailability.AVAILABLE) {
      return { kind: 'provider-unavailable' };
    }
    if (!current) return { kind: 'not-found' };

    const result = await em
      .createQueryBuilder()
      .update(ServiceRequest)
      .set({ status: RequestStatus.ACCEPTED, providerId, acceptedAt: () => 'now()' })
      .where('id = :requestId AND status = :pending', {
        requestId,
        pending: RequestStatus.PENDING,
      })
      .execute();

    if (result.affected !== 1) return { kind: 'not-pending' };

    const accepted = await em.findOneByOrFail(ServiceRequest, { id: requestId });
    return { kind: 'accepted', request: accepted };
  }

  async complete(requestId: string, providerId: string): Promise<ServiceRequest | null> {
    const result = await this.requests
      .createQueryBuilder()
      .update()
      .set({ status: RequestStatus.COMPLETED, completedAt: () => 'now()' })
      .where('id = :requestId AND status = :accepted AND provider_id = :providerId', {
        requestId,
        providerId,
        accepted: RequestStatus.ACCEPTED,
      })
      .execute();
    return result.affected === 1 ? this.findById(requestId) : null;
  }

  async cancel(requestId: string, customerId: string): Promise<ServiceRequest | null> {
    const result = await this.requests
      .createQueryBuilder()
      .update()
      .set({ status: RequestStatus.CANCELLED, cancelledAt: () => 'now()' })
      .where('id = :requestId AND status = :pending AND customer_id = :customerId', {
        requestId,
        customerId,
        pending: RequestStatus.PENDING,
      })
      .execute();
    return result.affected === 1 ? this.findById(requestId) : null;
  }
}
