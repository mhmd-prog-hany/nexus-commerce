import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import {
  IsBoolean,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

export class CreateAddressDto {
  @ApiPropertyOptional({ example: 'Home' })
  @IsOptional()
  @IsString()
  label?: string;

  @ApiProperty({ example: '123 Main Street' })
  @IsString()
  @MinLength(3)
  @MaxLength(200)
  line1: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  line2?: string;

  @ApiProperty({ example: 'Cairo' })
  @IsString()
  @MaxLength(100)
  city: string;

  @ApiProperty({ example: 'Cairo Governorate' })
  @IsString()
  @MaxLength(100)
  state: string;

  @ApiProperty({ example: 'EG' })
  @IsString()
  @MaxLength(2)
  country: string;

  @ApiProperty({ example: '11511' })
  @IsString()
  @MaxLength(20)
  postalCode: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;
}

export class UpdateAddressDto extends PartialType(CreateAddressDto) {}
