import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { IsOptional, IsString, MinLength } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { JwtAuthGuard } from '@/common/guards';
import { AdminOnly, CurrentUser, Public, SellerOnly } from '@/common/decorators';
import { User } from '@prisma/client';
import { SellersService, CreateSellerDto, UpdateSellerDto } from './sellers.service';
import { PaginationDto } from '@/common/dto/pagination.dto';
import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module';

class ApplyAsSellerDto implements CreateSellerDto {
  @ApiProperty({ example: 'My Awesome Store' })
  @IsString()
  @MinLength(3)
  storeName: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  contactEmail?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  contactPhone?: string;
}

@ApiTags('Sellers')
@UseGuards(JwtAuthGuard)
@Controller('sellers')
export class SellersController {
  constructor(private readonly sellersService: SellersService) {}

  // ── Public ──────────────────────────────────────────────────────────────

  @Get('store/:slug')
  @Public()
  @ApiOperation({ summary: 'Get public seller storefront' })
  getStorefront(@Param('slug') slug: string) {
    return this.sellersService.getPublicStorefront(slug);
  }

  // ── Authenticated user applies to become a seller ──────────────────────

  @Post('apply')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Apply to become a seller' })
  apply(@CurrentUser() user: User, @Body() dto: ApplyAsSellerDto) {
    return this.sellersService.applyAsSeller(user.id, dto);
  }

  // ── Seller dashboard endpoints ─────────────────────────────────────────

  @Get('me')
  @SellerOnly()
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get own seller profile' })
  getMyStore(@CurrentUser() user: User) {
    return this.sellersService.getMyStore(user.id);
  }

  @Patch('me')
  @SellerOnly()
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Update store details' })
  updateMyStore(@CurrentUser() user: User, @Body() dto: UpdateSellerDto) {
    return this.sellersService.updateMyStore(user.id, dto);
  }

  @Get('me/orders')
  @SellerOnly()
  @ApiBearerAuth()
  @ApiOperation({ summary: 'List orders containing seller products' })
  getOrders(@CurrentUser() user: User, @Query() pagination: PaginationDto) {
    return this.sellersService.getSellerOrders(user.id, pagination);
  }

  @Get('me/analytics/revenue')
  @SellerOnly()
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Revenue chart data (last N days)' })
  getRevenue(
    @CurrentUser() user: User,
    @Query('days') days?: number,
  ) {
    return this.sellersService.getRevenueAnalytics(user.id, days ? Number(days) : 30);
  }

  @Get('me/analytics/top-products')
  @SellerOnly()
  @ApiBearerAuth()
  getTopProducts(@CurrentUser() user: User) {
    return this.sellersService.getTopProducts(user.id);
  }

  @Get('me/inventory')
  @SellerOnly()
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Inventory overview with low-stock alerts' })
  getInventory(@CurrentUser() user: User) {
    return this.sellersService.getInventoryOverview(user.id);
  }

  // ── Admin ──────────────────────────────────────────────────────────────

  @Get()
  @AdminOnly()
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Admin: list all sellers' })
  adminList(@Query() pagination: PaginationDto, @Query('status') status?: string) {
    return this.sellersService.adminListSellers(pagination, status as any);
  }

  @Patch(':id/approve')
  @AdminOnly()
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Admin: approve seller' })
  approve(@CurrentUser() user: User, @Param('id') id: string) {
    return this.sellersService.approveSeller(id, user.id);
  }

  @Patch(':id/suspend')
  @AdminOnly()
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Admin: suspend seller' })
  suspend(@Param('id') id: string, @Body() body: { reason: string }) {
    return this.sellersService.suspendSeller(id, body.reason);
  }
}

@Module({
  imports: [NotificationsModule],
  controllers: [SellersController],
  providers: [SellersService],
  exports: [SellersService],
})
export class SellersModule {}
