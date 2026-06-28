import {
  Injectable, NotFoundException, BadRequestException,
  Controller, Get, Patch, Delete, Param, Body, Query,
  UseGuards, Module, HttpCode, HttpStatus, ParseUUIDPipe,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { IsEnum, IsOptional, IsString } from 'class-validator';
import { OrderStatus } from '@nexus/shared-types';
import { JwtAuthGuard } from '@/common/guards';
import { AdminOnly, CurrentUser } from '@/common/decorators';
import { User } from '@prisma/client';
import { PrismaService } from '@/database/prisma.service';
import { AuditService } from '../audit/audit.module';
import { OrdersService } from '../orders/orders.service';
import { AuditAction, AuditEntityType } from '@nexus/shared-types';
import { buildPaginatedResponse, getPaginationParams } from '@/common/utils';
import { PaginationDto } from '@/common/dto/pagination.dto';
import { AuditModule } from '../audit/audit.module';
import { OrdersModule } from '../orders/orders.module';

@Injectable()
export class AdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly ordersService: OrdersService,
  ) {}

  // ── User Management ───────────────────────────────────────────────────────

  async listUsers(pagination: PaginationDto, search?: string) {
    const { skip, take } = getPaginationParams(pagination);
    const where = search
      ? {
          OR: [
            { email: { contains: search, mode: 'insensitive' as const } },
            { firstName: { contains: search, mode: 'insensitive' as const } },
            { lastName: { contains: search, mode: 'insensitive' as const } },
          ],
        }
      : {};

    const [items, total] = await this.prisma.$transaction([
      this.prisma.user.findMany({
        where,
        skip,
        take,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true, email: true, firstName: true, lastName: true,
          role: true, isBanned: true, isEmailVerified: true,
          createdAt: true, lastLoginAt: true,
          _count: { select: { orders: true } },
        },
      }),
      this.prisma.user.count({ where }),
    ]);
    return buildPaginatedResponse(items, total, pagination);
  }

  async banUser(adminId: string, userId: string, reason: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('User not found');
    if (user.role === 'ADMIN') throw new BadRequestException('Cannot ban an admin');

    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: { isBanned: true, bannedAt: new Date(), bannedReason: reason },
    });

    await this.auditService.log({
      actorId: adminId,
      entityType: AuditEntityType.USER,
      entityId: userId,
      action: AuditAction.BANNED,
      beforeState: { isBanned: false },
      afterState: { isBanned: true, reason },
    });

    // Revoke all tokens
    await this.prisma.refreshToken.updateMany({
      where: { userId },
      data: { isRevoked: true },
    });

    return updated;
  }

  async unbanUser(adminId: string, userId: string) {
    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: { isBanned: false, bannedAt: null, bannedReason: null },
    });

    await this.auditService.log({
      actorId: adminId,
      entityType: AuditEntityType.USER,
      entityId: userId,
      action: AuditAction.UNBANNED,
      afterState: { isBanned: false },
    });

    return updated;
  }

  async deleteUser(adminId: string, userId: string): Promise<void> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('User not found');
    if (user.role === 'ADMIN') throw new BadRequestException('Cannot delete an admin');

    await this.auditService.log({
      actorId: adminId,
      entityType: AuditEntityType.USER,
      entityId: userId,
      action: AuditAction.DELETED,
      beforeState: { email: user.email, role: user.role },
    });

    await this.prisma.user.delete({ where: { id: userId } });
  }

  // ── Order Management ──────────────────────────────────────────────────────

  async listAllOrders(pagination: PaginationDto, status?: OrderStatus) {
    return this.ordersService.adminListOrders(pagination, status);
  }

  async updateOrderStatus(
    adminId: string,
    orderId: string,
    status: OrderStatus,
    comment?: string,
    trackingNumber?: string,
    trackingUrl?: string,
  ) {
    const order = await this.prisma.order.findUnique({ where: { id: orderId } });
    if (!order) throw new NotFoundException('Order not found');

    const updated = await this.ordersService.updateStatus(
      orderId, status, comment, adminId, trackingNumber, trackingUrl,
    );

    await this.auditService.log({
      actorId: adminId,
      entityType: AuditEntityType.ORDER,
      entityId: orderId,
      action: AuditAction.STATUS_CHANGED,
      beforeState: { status: order.status },
      afterState: { status },
    });

    return updated;
  }

  // ── Product Management ────────────────────────────────────────────────────

  async listPendingProducts(pagination: PaginationDto) {
    const { skip, take } = getPaginationParams(pagination);
    const where = { status: 'PENDING_REVIEW' as const };

    const [items, total] = await this.prisma.$transaction([
      this.prisma.product.findMany({
        where,
        skip,
        take,
        orderBy: { createdAt: 'asc' },
        include: {
          seller: { select: { storeName: true } },
          images: { take: 1, where: { isPrimary: true } },
          category: { select: { name: true } },
        },
      }),
      this.prisma.product.count({ where }),
    ]);
    return buildPaginatedResponse(items, total, pagination);
  }
}

@ApiTags('Admin')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('admin')
export class AdminController {
  constructor(private readonly adminService: AdminService) {}

  // Users
  @Get('users')
  @AdminOnly()
  @ApiOperation({ summary: 'Admin: list users with search' })
  listUsers(@Query() pagination: PaginationDto, @Query('search') search?: string) {
    return this.adminService.listUsers(pagination, search);
  }

  @Patch('users/:id/ban')
  @AdminOnly()
  @ApiOperation({ summary: 'Admin: ban user' })
  ban(
    @CurrentUser() admin: User,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: { reason: string },
  ) {
    return this.adminService.banUser(admin.id, id, body.reason);
  }

  @Patch('users/:id/unban')
  @AdminOnly()
  @ApiOperation({ summary: 'Admin: unban user' })
  unban(@CurrentUser() admin: User, @Param('id', ParseUUIDPipe) id: string) {
    return this.adminService.unbanUser(admin.id, id);
  }

  @Delete('users/:id')
  @AdminOnly()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Admin: delete user' })
  deleteUser(@CurrentUser() admin: User, @Param('id', ParseUUIDPipe) id: string) {
    return this.adminService.deleteUser(admin.id, id);
  }

  // Orders
  @Get('orders')
  @AdminOnly()
  @ApiOperation({ summary: 'Admin: list all orders' })
  listOrders(@Query() pagination: PaginationDto, @Query('status') status?: OrderStatus) {
    return this.adminService.listAllOrders(pagination, status);
  }

  @Patch('orders/:id/status')
  @AdminOnly()
  @ApiOperation({ summary: 'Admin: update order status' })
  updateOrderStatus(
    @CurrentUser() admin: User,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: {
      status: OrderStatus;
      comment?: string;
      trackingNumber?: string;
      trackingUrl?: string;
    },
  ) {
    return this.adminService.updateOrderStatus(
      admin.id, id, body.status, body.comment,
      body.trackingNumber, body.trackingUrl,
    );
  }

  // Products
  @Get('products/pending')
  @AdminOnly()
  @ApiOperation({ summary: 'Admin: list products pending review' })
  pendingProducts(@Query() pagination: PaginationDto) {
    return this.adminService.listPendingProducts(pagination);
  }
}

@Module({
  imports: [AuditModule, OrdersModule],
  controllers: [AdminController],
  providers: [AdminService],
})
export class AdminModule {}
