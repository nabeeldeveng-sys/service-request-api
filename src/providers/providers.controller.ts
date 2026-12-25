import { Body, Controller, Patch } from '@nestjs/common';
import { ApiBearerAuth, ApiForbiddenResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { AuthUser } from '../common/types/auth-user';
import { Role } from '../users/user-role.enum';
import {
  ProviderAvailabilityResponseDto,
  UpdateAvailabilityDto,
} from './dto/update-availability.dto';
import { ProvidersService } from './providers.service';

@ApiTags('providers')
@ApiBearerAuth()
@Controller('providers')
export class ProvidersController {
  constructor(private readonly providersService: ProvidersService) {}

  @Patch('me/availability')
  @Roles(Role.PROVIDER)
  @ApiForbiddenResponse({ description: 'Caller is not a provider' })
  updateAvailability(
    @CurrentUser() user: AuthUser,
    @Body() dto: UpdateAvailabilityDto,
  ): Promise<ProviderAvailabilityResponseDto> {
    return this.providersService.setAvailability(user.id, dto.availability);
  }
}
