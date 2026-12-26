import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiExtraModels,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { AuthUser } from '../common/types/auth-user';
import { Role } from '../users/user-role.enum';
import { CreateRequestDto } from './dto/create-request.dto';
import { ListRequestsQueryDto } from './dto/list-requests-query.dto';
import {
  PendingRequestSummaryDto,
  REQUEST_VIEW_SCHEMA,
  RequestListResponseDto,
  RequestResponseDto,
  RequestView,
} from './dto/request-response.dto';
import { RequestsService } from './requests.service';

@ApiTags('requests')
@ApiBearerAuth()
@ApiExtraModels(RequestResponseDto, PendingRequestSummaryDto)
@ApiUnauthorizedResponse({ description: 'Missing, invalid or expired bearer token' })
@ApiBadRequestResponse({ description: 'Validation failed or malformed request id' })
@Controller('requests')
export class RequestsController {
  constructor(private readonly requestsService: RequestsService) {}

  @Post()
  @Roles(Role.CUSTOMER)
  @ApiForbiddenResponse({ description: 'Caller is not a customer' })
  create(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateRequestDto,
  ): Promise<RequestResponseDto> {
    return this.requestsService.create(user, dto);
  }

  @Get()
  @ApiOkResponse({
    type: RequestListResponseDto,
    description:
      'Customers get their own requests. Providers get their assignments, plus a redacted summary of pending requests while AVAILABLE.',
  })
  list(
    @CurrentUser() user: AuthUser,
    @Query() query: ListRequestsQueryDto,
  ): Promise<RequestListResponseDto> {
    return this.requestsService.list(user, query);
  }

  @Get(':id')
  @ApiOkResponse({ schema: REQUEST_VIEW_SCHEMA })
  @ApiNotFoundResponse({ description: 'Request does not exist or is not visible to the caller' })
  findOne(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<RequestView> {
    return this.requestsService.findOne(user, id);
  }

  @Post(':id/accept')
  @HttpCode(HttpStatus.OK)
  @Roles(Role.PROVIDER)
  @ApiForbiddenResponse({ description: 'Caller is not a provider' })
  @ApiNotFoundResponse({ description: 'Request does not exist' })
  @ApiConflictResponse({ description: 'Already taken, provider unavailable, or provider busy' })
  accept(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<RequestResponseDto> {
    return this.requestsService.accept(user, id);
  }

  @Post(':id/complete')
  @HttpCode(HttpStatus.OK)
  @Roles(Role.PROVIDER)
  @ApiForbiddenResponse({ description: 'Caller is not a provider' })
  @ApiNotFoundResponse({ description: 'Request does not exist or is not assigned to the caller' })
  @ApiConflictResponse({ description: 'Invalid status transition' })
  complete(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<RequestResponseDto> {
    return this.requestsService.complete(user, id);
  }

  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  @Roles(Role.CUSTOMER)
  @ApiForbiddenResponse({ description: 'Caller is not a customer' })
  @ApiNotFoundResponse({ description: 'Request does not exist or belongs to another customer' })
  @ApiConflictResponse({ description: 'Invalid status transition' })
  cancel(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<RequestResponseDto> {
    return this.requestsService.cancel(user, id);
  }
}
