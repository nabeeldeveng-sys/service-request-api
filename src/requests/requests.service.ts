import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { AuthUser } from '../common/types/auth-user';
import { ProviderAvailability, Role } from '../users/user-role.enum';
import { UsersRepository } from '../users/users.repository';
import { CreateRequestDto } from './dto/create-request.dto';
import { ListRequestsQueryDto } from './dto/list-requests-query.dto';
import {
  PendingRequestSummaryDto,
  RequestListResponseDto,
  RequestResponseDto,
  RequestView,
} from './dto/request-response.dto';
import { ServiceRequest } from './entities/service-request.entity';
import { canTransition, RequestStatus } from './request-status';
import { RequestsRepository } from './requests.repository';

interface Viewer extends AuthUser {
  canBrowsePending: boolean;
}

@Injectable()
export class RequestsService {
  constructor(
    private readonly requests: RequestsRepository,
    private readonly users: UsersRepository,
  ) {}

  async create(customer: AuthUser, dto: CreateRequestDto): Promise<RequestResponseDto> {
    const created = await this.requests.create({
      customerId: customer.id,
      pickupLat: dto.pickup.latitude,
      pickupLng: dto.pickup.longitude,
      destinationLat: dto.destination.latitude,
      destinationLng: dto.destination.longitude,
    });
    return RequestResponseDto.from(created);
  }

  async list(user: AuthUser, query: ListRequestsQueryDto): Promise<RequestListResponseDto> {
    const viewer = await this.toViewer(user);
    const [rows, total] = await this.requests.findVisible({
      userId: viewer.id,
      role: viewer.role,
      includePendingPool: viewer.canBrowsePending,
      status: query.status,
      limit: query.limit,
      offset: query.offset,
    });
    return {
      data: rows.map((r) => this.present(viewer, r)),
      total,
      limit: query.limit,
      offset: query.offset,
    };
  }

  async findOne(user: AuthUser, id: string): Promise<RequestView> {
    const viewer = await this.toViewer(user);
    return this.present(viewer, await this.findVisibleOrThrow(viewer, id));
  }

  async accept(provider: AuthUser, id: string): Promise<RequestResponseDto> {
    const outcome = await this.requests.accept(id, provider.id);
    switch (outcome.kind) {
      case 'accepted':
      case 'already-held':
        return RequestResponseDto.from(outcome.request);
      case 'not-found':
        throw new NotFoundException('Request not found');
      case 'not-pending':
        throw new ConflictException('Request is no longer available for acceptance');
      case 'provider-unavailable':
        throw new ConflictException('Provider must be AVAILABLE to accept requests');
      case 'provider-busy':
        throw new ConflictException('Provider already has an active request');
    }
  }

  async complete(provider: AuthUser, id: string): Promise<RequestResponseDto> {
    const completed = await this.requests.complete(id, provider.id);
    if (completed) return RequestResponseDto.from(completed);
    const viewer = await this.toViewer(provider);
    throw this.transitionError(await this.findVisibleOrThrow(viewer, id), RequestStatus.COMPLETED);
  }

  async cancel(customer: AuthUser, id: string): Promise<RequestResponseDto> {
    const cancelled = await this.requests.cancel(id, customer.id);
    if (cancelled) return RequestResponseDto.from(cancelled);
    const viewer = await this.toViewer(customer);
    throw this.transitionError(await this.findVisibleOrThrow(viewer, id), RequestStatus.CANCELLED);
  }

  private async toViewer(user: AuthUser): Promise<Viewer> {
    if (user.role !== Role.PROVIDER) return { ...user, canBrowsePending: false };
    const provider = await this.users.findProviderById(user.id);
    return { ...user, canBrowsePending: provider?.availability === ProviderAvailability.AVAILABLE };
  }

  private async findVisibleOrThrow(viewer: Viewer, id: string): Promise<ServiceRequest> {
    const request = await this.requests.findById(id);
    if (!request || !this.canView(viewer, request)) {
      throw new NotFoundException('Request not found');
    }
    return request;
  }

  private canView(viewer: Viewer, request: ServiceRequest): boolean {
    if (viewer.role === Role.CUSTOMER) return request.customerId === viewer.id;
    if (request.providerId === viewer.id) return true;
    return viewer.canBrowsePending && request.status === RequestStatus.PENDING;
  }

  private present(viewer: Viewer, request: ServiceRequest): RequestView {
    const isParty = request.customerId === viewer.id || request.providerId === viewer.id;
    return isParty ? RequestResponseDto.from(request) : PendingRequestSummaryDto.from(request);
  }

  private transitionError(request: ServiceRequest, target: RequestStatus): ConflictException {
    if (!canTransition(request.status, target)) {
      return new ConflictException(`Cannot change status from ${request.status} to ${target}`);
    }
    return new ConflictException('Request changed concurrently, retry the operation');
  }
}
