import {
  Injectable, NotFoundException, ConflictException,
  Controller, Get, Post, Patch, Param, Body, Query,
  UseGuards, Module, HttpCode, HttpStatus, ParseUUIDPipe,
} from '@nestjs/common';
import { ApiProperty, ApiPropertyOptional, ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  IsEnum, IsNumber, IsOptional, IsString, IsDateString, IsBoolean,
  Max, Min, MinLength, IsInt,
} from 'class-validator';
import { Type } from 'class-transformer';
import { CouponType } from '@nexus/shared-types';
import { PrismaService } from '@/database/prisma.service';
import { JwtAuthGuard } from '@/common/guards';
import { AdminOnly, CurrentUser } from '@/common/decorators';
import { buildPaginatedResponse, getPaginationParams } from '@/common/utils';
import { PaginationDto } from '@/common/dto/pagination.dto';
import { User } from '@prisma/client';

class CreateCouponDto {
  @ApiProperty({ example: 'SAVE20' })
  @IsString() @MinLength(3)
  code: string;

  @ApiProperty({ enum: CouponType })
  @IsEnum(CouponType)
  type: CouponType;

  @ApiProperty({ example: 20 })
  @IsNumber() @Min(0) @Type(() => Number)
  value: number;

  @ApiPropertyOptional({ example: 50 })
  @IsOptional() @IsNumber() @Min(0) @Type(() => Number)
  minimumOrderAmount?: number;

  @ApiPropertyOptional()
  @IsOptional() @IsInt() @Min(1) @Type(() => Number)
  maxUses?: number;

  @ApiPropertyOptional()
  @IsOptional() @IsInt() @Min(1) @Type(() => Number)
  maxUsesPerUser?: number;

  @ApiPropertyOptional()
  @IsOptional() @IsDateString()
  expiresAt?: string;
}

@Injectable()
export class CouponsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(dto: CreateCouponDto) {
    const existing = await this.prisma.coupon.findUnique({
      where: { code: dto.code.toUpperCase() },
    });
    if (existing) throw new ConflictException('Coupon code already exists');

    return this.prisma.coupon.create({
      data: {
        ...dto,
        code: dto.code.toUpperCase(),
        expiresAt: dto.expiresAt ? new Date(dto.expiresAt) : undefined,
      },
    });
  }

  async findAll(pagination: PaginationDto) {
    const { skip, take } = getPaginationParams(pagination);
    const [items, total] = await this.prisma.$transaction([
      this.prisma.coupon.findMany({
        skip, take,
        orderBy: { createdAt: 'desc' },
        include: { _count: { select: { usages: true } } },
      }),
      this.prisma.coupon.count(),
    ]);
    return buildPaginatedResponse(items, total, pagination);
  }

  async disable(id: string) {
    const coupon = await this.prisma.coupon.findUnique({ where: { id } });
    if (!coupon) throw new NotFoundException('Coupon not found');
    return this.prisma.coupon.update({ where: { id }, data: { isActive: false } });
  }

  async enable(id: string) {
    return this.prisma.coupon.update({ where: { id }, data: { isActive: true } });
  }
}

@ApiTags('Coupons')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('admin/coupons')
export class CouponsController {
  constructor(private readonly couponsService: CouponsService) {}

  @Get()
  @AdminOnly()
  @ApiOperation({ summary: 'Admin: list all coupons' })
  findAll(@Query() pagination: PaginationDto) {
    return this.couponsService.findAll(pagination);
  }

  @Post()
  @AdminOnly()
  @ApiOperation({ summary: 'Admin: create coupon' })
  create(@Body() dto: CreateCouponDto) {
    return this.couponsService.create(dto);
  }

  @Patch(':id/disable')
  @AdminOnly()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Admin: disable coupon' })
  disable(@Param('id', ParseUUIDPipe) id: string) {
    return this.couponsService.disable(id);
  }

  @Patch(':id/enable')
  @AdminOnly()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Admin: re-enable coupon' })
  enable(@Param('id', ParseUUIDPipe) id: string) {
    return this.couponsService.enable(id);
  }
}

@Module({
  controllers: [CouponsController],
  providers: [CouponsService],
  exports: [CouponsService],
})
export class CouponsModule {}
