import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsLatitude,
  IsLongitude,
  IsNotEmptyObject,
  IsNumber,
  ValidateNested,
} from 'class-validator';

export class CoordinatesDto {
  @ApiProperty({ minimum: -90, maximum: 90, example: 31.5204 })
  @IsNumber({ allowNaN: false, allowInfinity: false })
  @IsLatitude()
  latitude: number;

  @ApiProperty({ minimum: -180, maximum: 180, example: 74.3587 })
  @IsNumber({ allowNaN: false, allowInfinity: false })
  @IsLongitude()
  longitude: number;
}

export class CreateRequestDto {
  @IsNotEmptyObject()
  @ValidateNested()
  @Type(() => CoordinatesDto)
  pickup: CoordinatesDto;

  @IsNotEmptyObject()
  @ValidateNested()
  @Type(() => CoordinatesDto)
  destination: CoordinatesDto;
}
