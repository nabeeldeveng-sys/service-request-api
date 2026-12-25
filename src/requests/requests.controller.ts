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
  ApiBearerAuth,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { AuthUser } from '../common/types/auth-user';
import { Role } from '../users/user-role.enum';
import { CreateRequestDto } from './dto/create-request.dto';
import { ListRequestsQueryDto } from './dto/list-requests-query.dto';
import { RequestListResponseDto, RequestResponseDto } from './dto/request-response.dto';
import { RequestsService } from './requests.service';

@ApiTags('requests')
@ApiBearerAuth()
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
  list(
    @CurrentUser() user: AuthUser,
    @Query() query: ListRequestsQueryDto,
  ): Promise<RequestListResponseDto> {
    return this.requestsService.list(user, query);
  }

  @Get(':id')
  @ApiNotFoundResponse({ description: 'Request does not exist or is not visible to the caller' })
  findOne(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<RequestResponseDto> {
    return this.requestsService.findOne(user, id);
  }

  @Post(':id/accept')
  @HttpCode(HttpStatus.OK)
  @Roles(Role.PROVIDER)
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
  @ApiConflictResponse({ description: 'Invalid status transition' })
  cancel(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<RequestResponseDto> {
    return this.requestsService.cancel(user, id);
  }
}
