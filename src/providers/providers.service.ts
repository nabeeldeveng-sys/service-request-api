import { Injectable, NotFoundException } from '@nestjs/common';
import { ProviderAvailability } from '../users/user-role.enum';
import { UsersRepository } from '../users/users.repository';
import { ProviderAvailabilityResponseDto } from './dto/update-availability.dto';

@Injectable()
export class ProvidersService {
  constructor(private readonly users: UsersRepository) {}

  async setAvailability(
    providerId: string,
    availability: ProviderAvailability,
  ): Promise<ProviderAvailabilityResponseDto> {
    const provider = await this.users.setProviderAvailability(providerId, availability);
    if (!provider?.availability) throw new NotFoundException('Provider not found');
    return { id: provider.id, availability: provider.availability, updatedAt: provider.updatedAt };
  }
}
