import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsInt,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Min,
  MinLength,
} from 'class-validator';

export class CreateVariantDto {
  @ApiProperty({ example: 'TSHIRT-L-RED-COTTON' })
  @IsString()
  @MinLength(3)
  sku: string;

  @ApiProperty({ example: { size: 'L', color: 'Red', material: 'Cotton' } })
  @IsObject()
  attributes: Record<string, string>;

  @ApiPropertyOptional({ example: 5.00 })
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  priceDelta?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  imageUrl?: string;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Type(() => Number)
  position?: number;

  @ApiPropertyOptional({ description: 'Initial stock quantity', default: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Type(() => Number)
  initialStock?: number;

  @ApiPropertyOptional({ description: 'Alert threshold', default: 5 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Type(() => Number)
  lowStockThreshold?: number;
}
