import { ServiceRequest } from '../entities/service-request.entity';
import { RequestStatus } from '../request-status';
import { CoordinatesDto } from './create-request.dto';

export class RequestResponseDto {
  id: string;
  customerId: string;
  providerId: string | null;
  status: RequestStatus;
  pickup: CoordinatesDto;
  destination: CoordinatesDto;
  acceptedAt: Date | null;
  completedAt: Date | null;
  cancelledAt: Date | null;
  createdAt: Date;
  updatedAt: Date;

  static from(entity: ServiceRequest): RequestResponseDto {
    return {
      id: entity.id,
      customerId: entity.customerId,
      providerId: entity.providerId,
      status: entity.status,
      pickup: { latitude: entity.pickupLat, longitude: entity.pickupLng },
      destination: { latitude: entity.destinationLat, longitude: entity.destinationLng },
      acceptedAt: entity.acceptedAt,
      completedAt: entity.completedAt,
      cancelledAt: entity.cancelledAt,
      createdAt: entity.createdAt,
      updatedAt: entity.updatedAt,
    };
  }
}

export class RequestListResponseDto {
  data: RequestResponseDto[];
  total: number;
  limit: number;
  offset: number;
}
