import { IsEnum } from 'class-validator';
import { ProviderAvailability } from '../../users/user-role.enum';

export class UpdateAvailabilityDto {
  @IsEnum(ProviderAvailability)
  availability: ProviderAvailability;
}

export class ProviderAvailabilityResponseDto {
  id: string;
  availability: ProviderAvailability;
  updatedAt: Date;
}
