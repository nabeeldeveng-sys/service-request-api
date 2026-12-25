import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { AuthUser } from '../common/types/auth-user';
import { Role } from '../users/user-role.enum';
import { CreateRequestDto } from './dto/create-request.dto';
import { ListRequestsQueryDto } from './dto/list-requests-query.dto';
import { RequestListResponseDto, RequestResponseDto } from './dto/request-response.dto';
import { ServiceRequest } from './entities/service-request.entity';
import { canTransition, RequestStatus } from './request-status';
import { RequestsRepository } from './requests.repository';

@Injectable()
export class RequestsService {
  constructor(private readonly requests: RequestsRepository) {}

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
    const [rows, total] = await this.requests.findVisible({
      userId: user.id,
      role: user.role,
      status: query.status,
      limit: query.limit,
      offset: query.offset,
    });
    return {
      data: rows.map((r) => RequestResponseDto.from(r)),
      total,
      limit: query.limit,
      offset: query.offset,
    };
  }

  async findOne(user: AuthUser, id: string): Promise<RequestResponseDto> {
    return RequestResponseDto.from(await this.findVisibleOrThrow(user, id));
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
    throw this.transitionError(
      await this.findVisibleOrThrow(provider, id),
      RequestStatus.COMPLETED,
    );
  }

  async cancel(customer: AuthUser, id: string): Promise<RequestResponseDto> {
    const cancelled = await this.requests.cancel(id, customer.id);
    if (cancelled) return RequestResponseDto.from(cancelled);
    throw this.transitionError(
      await this.findVisibleOrThrow(customer, id),
      RequestStatus.CANCELLED,
    );
  }

  private async findVisibleOrThrow(user: AuthUser, id: string): Promise<ServiceRequest> {
    const request = await this.requests.findById(id);
    if (!request || !this.canView(user, request)) throw new NotFoundException('Request not found');
    return request;
  }

  private canView(user: AuthUser, request: ServiceRequest): boolean {
    if (user.role === Role.CUSTOMER) return request.customerId === user.id;
    return request.status === RequestStatus.PENDING || request.providerId === user.id;
  }

  private transitionError(request: ServiceRequest, target: RequestStatus): ConflictException {
    if (!canTransition(request.status, target)) {
      return new ConflictException(`Cannot change status from ${request.status} to ${target}`);
    }
    return new ConflictException('Request changed concurrently, retry the operation');
  }
}
