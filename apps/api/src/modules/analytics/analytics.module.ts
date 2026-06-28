import {
  Injectable, Controller, Get, Query,
  UseGuards, Module,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '@/common/guards';
import { AdminOnly } from '@/common/decorators';
import { PrismaService } from '@/database/prisma.service';

@Injectable()
export class AnalyticsService {
  constructor(private readonly prisma: PrismaService) {}

  async getPlatformOverview(days = 30) {
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
    const prevSince = new Date(Date.now() - days * 2 * 24 * 60 * 60 * 1000);

    const [
      totalUsers, newUsers, prevNewUsers,
      totalOrders, newOrders, prevNewOrders,
      revenueResult, prevRevenueResult,
      pendingSellers, pendingProducts,
    ] = await Promise.all([
      this.prisma.user.count(),
      this.prisma.user.count({ where: { createdAt: { gte: since } } }),
      this.prisma.user.count({ where: { createdAt: { gte: prevSince, lt: since } } }),
      this.prisma.order.count(),
      this.prisma.order.count({ where: { createdAt: { gte: since } } }),
      this.prisma.order.count({ where: { createdAt: { gte: prevSince, lt: since } } }),
      this.prisma.payment.aggregate({
        where: { status: 'SUCCEEDED', createdAt: { gte: since } },
        _sum: { amount: true },
      }),
      this.prisma.payment.aggregate({
        where: { status: 'SUCCEEDED', createdAt: { gte: prevSince, lt: since } },
        _sum: { amount: true },
      }),
      this.prisma.seller.count({ where: { status: 'PENDING' } }),
      this.prisma.product.count({ where: { status: 'PENDING_REVIEW' } }),
    ]);

    const revenue = Number(revenueResult._sum.amount ?? 0);
    const prevRevenue = Number(prevRevenueResult._sum.amount ?? 0);

    const pct = (current: number, prev: number) =>
      prev === 0 ? 100 : Math.round(((current - prev) / prev) * 100);

    return {
      totals: { totalUsers, totalOrders },
      period: {
        newUsers,
        newOrders,
        revenue: Math.round(revenue * 100) / 100,
      },
      growth: {
        users: pct(newUsers, prevNewUsers),
        orders: pct(newOrders, prevNewOrders),
        revenue: pct(revenue, prevRevenue),
      },
      pendingActions: { pendingSellers, pendingProducts },
    };
  }

  async getRevenueChart(days = 30) {
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

    const payments = await this.prisma.payment.findMany({
      where: { status: 'SUCCEEDED', createdAt: { gte: since } },
      select: { amount: true, createdAt: true },
      orderBy: { createdAt: 'asc' },
    });

    const daily = new Map<string, number>();
    payments.forEach((p) => {
      const day = p.createdAt.toISOString().split('T')[0];
      daily.set(day, (daily.get(day) ?? 0) + Number(p.amount));
    });

    return [...daily.entries()].map(([date, revenue]) => ({
      date,
      revenue: Math.round(revenue * 100) / 100,
    }));
  }

  async getOrderStatusBreakdown() {
    const groups = await this.prisma.order.groupBy({
      by: ['status'],
      _count: true,
    });
    return groups.map((g) => ({ status: g.status, count: g._count }));
  }

  async getTopSellers(limit = 10) {
    return this.prisma.seller.findMany({
      where: { status: 'APPROVED' },
      orderBy: { totalRevenue: 'desc' },
      take: limit,
      select: {
        id: true, storeName: true, storeSlug: true, logoUrl: true,
        totalRevenue: true, totalOrders: true,
        _count: { select: { products: true } },
      },
    });
  }

  async getUserGrowthChart(days = 30) {
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

    const users = await this.prisma.user.findMany({
      where: { createdAt: { gte: since } },
      select: { createdAt: true },
      orderBy: { createdAt: 'asc' },
    });

    const daily = new Map<string, number>();
    users.forEach((u) => {
      const day = u.createdAt.toISOString().split('T')[0];
      daily.set(day, (daily.get(day) ?? 0) + 1);
    });

    return [...daily.entries()].map(([date, count]) => ({ date, count }));
  }
}

@ApiTags('Analytics')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('admin/analytics')
export class AnalyticsController {
  constructor(private readonly analyticsService: AnalyticsService) {}

  @Get('overview')
  @AdminOnly()
  @ApiOperation({ summary: 'Platform overview metrics' })
  overview(@Query('days') days?: number) {
    return this.analyticsService.getPlatformOverview(days ? Number(days) : 30);
  }

  @Get('revenue')
  @AdminOnly()
  @ApiOperation({ summary: 'Revenue chart data' })
  revenue(@Query('days') days?: number) {
    return this.analyticsService.getRevenueChart(days ? Number(days) : 30);
  }

  @Get('orders/status')
  @AdminOnly()
  @ApiOperation({ summary: 'Order status breakdown' })
  orderStatus() {
    return this.analyticsService.getOrderStatusBreakdown();
  }

  @Get('sellers/top')
  @AdminOnly()
  @ApiOperation({ summary: 'Top sellers by revenue' })
  topSellers(@Query('limit') limit?: number) {
    return this.analyticsService.getTopSellers(limit ? Number(limit) : 10);
  }

  @Get('users/growth')
  @AdminOnly()
  @ApiOperation({ summary: 'User growth chart' })
  userGrowth(@Query('days') days?: number) {
    return this.analyticsService.getUserGrowthChart(days ? Number(days) : 30);
  }
}

@Module({
  controllers: [AnalyticsController],
  providers: [AnalyticsService],
  exports: [AnalyticsService],
})
export class AnalyticsModule {}
