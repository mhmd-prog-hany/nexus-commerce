import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { SellerStatus, UserRole } from '@nexus/shared-types';
import { PrismaService } from '@/database/prisma.service';
import { slugify, uniqueSlug, buildPaginatedResponse, getPaginationParams } from '@/common/utils';
import { PaginationDto } from '@/common/dto/pagination.dto';
import { NotificationsService } from '../notifications/notifications.service';
import { NotificationType } from '@nexus/shared-types';
import { ConfigService } from '@nestjs/config';

export interface CreateSellerDto {
  storeName: string;
  description?: string;
  contactEmail?: string;
  contactPhone?: string;
}

export interface UpdateSellerDto {
  storeName?: string;
  description?: string;
  contactEmail?: string;
  contactPhone?: string;
}

@Injectable()
export class SellersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly config: ConfigService,
  ) {}

  async applyAsSeller(userId: string, dto: CreateSellerDto) {
    const existing = await this.prisma.seller.findUnique({ where: { userId } });
    if (existing) throw new ConflictException('You already have a seller account');

    let slug = slugify(dto.storeName);
    const exists = await this.prisma.seller.findUnique({ where: { storeSlug: slug } });
    if (exists) slug = uniqueSlug(dto.storeName);

    const seller = await this.prisma.seller.create({
      data: {
        userId,
        storeName: dto.storeName,
        storeSlug: slug,
        description: dto.description,
        contactEmail: dto.contactEmail,
        contactPhone: dto.contactPhone,
      },
    });

    // Upgrade user role to SELLER
    await this.prisma.user.update({
      where: { id: userId },
      data: { role: UserRole.SELLER },
    });

    return seller;
  }

  async getMyStore(userId: string) {
    const seller = await this.prisma.seller.findUnique({
      where: { userId },
      include: {
        _count: { select: { products: true } },
      },
    });
    if (!seller) throw new NotFoundException('Seller account not found');
    return seller;
  }

  async updateMyStore(userId: string, dto: UpdateSellerDto) {
    const seller = await this.prisma.seller.findUnique({ where: { userId } });
    if (!seller) throw new NotFoundException('Seller account not found');

    return this.prisma.seller.update({
      where: { id: seller.id },
      data: dto,
    });
  }

  async getPublicStorefront(storeSlug: string) {
    const seller = await this.prisma.seller.findUnique({
      where: { storeSlug },
      include: {
        products: {
          where: { status: 'ACTIVE' },
          take: 20,
          orderBy: { createdAt: 'desc' },
          select: {
            id: true, name: true, slug: true, basePrice: true,
            compareAtPrice: true, avgRating: true, reviewCount: true,
            images: { where: { isPrimary: true }, take: 1 },
          },
        },
        _count: { select: { products: true } },
      },
    });
    if (!seller || seller.status !== SellerStatus.APPROVED) {
      throw new NotFoundException('Store not found');
    }
    return seller;
  }

  // ── Seller Analytics ─────────────────────────────────────────────────────

  async getRevenueAnalytics(userId: string, days = 30) {
    const seller = await this.prisma.seller.findUnique({ where: { userId } });
    if (!seller) throw new NotFoundException('Seller account not found');

    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

    const orders = await this.prisma.orderItem.findMany({
      where: {
        sellerId: seller.id,
        order: {
          status: 'DELIVERED',
          createdAt: { gte: since },
        },
      },
      select: {
        totalPrice: true,
        order: { select: { createdAt: true } },
      },
    });

    // Group by day
    const dailyRevenue = new Map<string, number>();
    orders.forEach((item) => {
      const day = item.order.createdAt.toISOString().split('T')[0];
      dailyRevenue.set(day, (dailyRevenue.get(day) ?? 0) + Number(item.totalPrice));
    });

    const totalRevenue = orders.reduce((s, i) => s + Number(i.totalPrice), 0);

    return {
      totalRevenue: Math.round(totalRevenue * 100) / 100,
      totalOrders: seller.totalOrders,
      dailyRevenue: [...dailyRevenue.entries()].map(([date, revenue]) => ({
        date,
        revenue: Math.round(revenue * 100) / 100,
      })).sort((a, b) => a.date.localeCompare(b.date)),
    };
  }

  async getTopProducts(userId: string) {
    const seller = await this.prisma.seller.findUnique({ where: { userId } });
    if (!seller) throw new NotFoundException('Seller account not found');

    return this.prisma.product.findMany({
      where: { sellerId: seller.id, status: 'ACTIVE' },
      orderBy: { soldCount: 'desc' },
      take: 10,
      select: {
        id: true, name: true, slug: true, soldCount: true,
        avgRating: true, reviewCount: true, basePrice: true,
        images: { where: { isPrimary: true }, take: 1 },
      },
    });
  }

  async getInventoryOverview(userId: string) {
    const seller = await this.prisma.seller.findUnique({ where: { userId } });
    if (!seller) throw new NotFoundException('Seller account not found');

    const variants = await this.prisma.productVariant.findMany({
      where: { product: { sellerId: seller.id } },
      include: {
        inventory: true,
        product: { select: { name: true, slug: true } },
      },
    });

    const outOfStock = variants.filter(
      (v) => (v.inventory?.quantity ?? 0) <= 0,
    );
    const lowStock = variants.filter(
      (v) =>
        (v.inventory?.quantity ?? 0) > 0 &&
        (v.inventory?.quantity ?? 0) <=
          (v.inventory?.lowStockThreshold ?? 5),
    );

    return { variants, outOfStock, lowStock };
  }

  async getSellerOrders(userId: string, pagination: PaginationDto) {
    const seller = await this.prisma.seller.findUnique({ where: { userId } });
    if (!seller) throw new NotFoundException('Seller account not found');

    const { skip, take } = getPaginationParams(pagination);

    const orderIds = await this.prisma.orderItem.findMany({
      where: { sellerId: seller.id },
      select: { orderId: true },
      distinct: ['orderId'],
    });

    const ids = orderIds.map((o) => o.orderId);

    const [items, total] = await this.prisma.$transaction([
      this.prisma.order.findMany({
        where: { id: { in: ids } },
        skip,
        take,
        orderBy: { createdAt: 'desc' },
        include: {
          items: {
            where: { sellerId: seller.id },
          },
          user: { select: { firstName: true, lastName: true, email: true } },
        },
      }),
      this.prisma.order.count({ where: { id: { in: ids } } }),
    ]);

    return buildPaginatedResponse(items, total, pagination);
  }

  // ── Admin: Seller Management ──────────────────────────────────────────────

  async approveSeller(sellerId: string, adminId: string) {
    const seller = await this.prisma.seller.findUnique({
      where: { id: sellerId },
      include: { user: true },
    });
    if (!seller) throw new NotFoundException('Seller not found');

    const updated = await this.prisma.seller.update({
      where: { id: sellerId },
      data: {
        status: SellerStatus.APPROVED,
        approvedAt: new Date(),
        approvedById: adminId,
      },
    });

    await this.notifications.sendEmail({
      to: seller.user.email,
      type: NotificationType.SELLER_APPROVED,
      data: {
        firstName: seller.user.firstName,
        storeName: seller.storeName,
        dashboardUrl: `${this.config.get('app.webUrl')}/seller/dashboard`,
      },
    });

    return updated;
  }

  async suspendSeller(sellerId: string, reason: string) {
    const seller = await this.prisma.seller.findUnique({ where: { id: sellerId } });
    if (!seller) throw new NotFoundException('Seller not found');

    return this.prisma.seller.update({
      where: { id: sellerId },
      data: {
        status: SellerStatus.SUSPENDED,
        suspendedAt: new Date(),
        suspendedReason: reason,
      },
    });
  }

  async adminListSellers(pagination: PaginationDto, status?: SellerStatus) {
    const { skip, take } = getPaginationParams(pagination);
    const where = status ? { status } : {};

    const [items, total] = await this.prisma.$transaction([
      this.prisma.seller.findMany({
        where,
        skip,
        take,
        orderBy: { createdAt: 'desc' },
        include: {
          user: { select: { email: true, firstName: true, lastName: true } },
          _count: { select: { products: true } },
        },
      }),
      this.prisma.seller.count({ where }),
    ]);

    return buildPaginatedResponse(items, total, pagination);
  }
}
