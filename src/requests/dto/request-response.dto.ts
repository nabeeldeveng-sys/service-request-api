import { ApiProperty, getSchemaPath } from '@nestjs/swagger';
import { ServiceRequest } from '../entities/service-request.entity';
import { RequestStatus } from '../request-status';
import { CoordinatesDto } from './create-request.dto';

// two decimal places is roughly 1.1 km: enough to judge a job, too coarse to locate an address
const APPROXIMATE_DECIMALS = 2;
const EARTH_RADIUS_KM = 6371;

export class RequestResponseDto {
  @ApiProperty({ enum: ['full'] })
  view: 'full';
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
      view: 'full',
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

export class PendingRequestSummaryDto {
  @ApiProperty({ enum: ['summary'] })
  view: 'summary';
  id: string;
  status: RequestStatus;
  approximatePickup: CoordinatesDto;
  approximateDestination: CoordinatesDto;
  tripDistanceKm: number;
  createdAt: Date;

  static from(entity: ServiceRequest): PendingRequestSummaryDto {
    return {
      view: 'summary',
      id: entity.id,
      status: entity.status,
      approximatePickup: approximate(entity.pickupLat, entity.pickupLng),
      approximateDestination: approximate(entity.destinationLat, entity.destinationLng),
      tripDistanceKm: round(
        haversineKm(
          entity.pickupLat,
          entity.pickupLng,
          entity.destinationLat,
          entity.destinationLng,
        ),
        1,
      ),
      createdAt: entity.createdAt,
    };
  }
}

export type RequestView = RequestResponseDto | PendingRequestSummaryDto;

export const REQUEST_VIEW_SCHEMA = {
  oneOf: [
    { $ref: getSchemaPath(RequestResponseDto) },
    { $ref: getSchemaPath(PendingRequestSummaryDto) },
  ],
  discriminator: {
    propertyName: 'view',
    mapping: {
      full: getSchemaPath(RequestResponseDto),
      summary: getSchemaPath(PendingRequestSummaryDto),
    },
  },
};

export class RequestListResponseDto {
  @ApiProperty({ type: 'array', items: REQUEST_VIEW_SCHEMA })
  data: RequestView[];
  total: number;
  limit: number;
  offset: number;
}

function approximate(latitude: number, longitude: number): CoordinatesDto {
  return {
    latitude: round(latitude, APPROXIMATE_DECIMALS),
    longitude: round(longitude, APPROXIMATE_DECIMALS),
  };
}

function round(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(a));
}
