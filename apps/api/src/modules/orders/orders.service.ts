import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { OrderStatus } from '@nexus/shared-types';
import { PrismaService } from '@/database/prisma.service';
import {
  buildPaginatedResponse,
  generateOrderNumber,
  getPaginationParams,
} from '@/common/utils';
import { PaginationDto } from '@/common/dto/pagination.dto';

// Valid transitions for the order state machine
const VALID_TRANSITIONS: Partial<Record<OrderStatus, OrderStatus[]>> = {
  [OrderStatus.PENDING]: [OrderStatus.PAID, OrderStatus.CANCELLED],
  [OrderStatus.PAID]: [OrderStatus.PROCESSING, OrderStatus.REFUNDED],
  [OrderStatus.PROCESSING]: [OrderStatus.SHIPPED, OrderStatus.CANCELLED],
  [OrderStatus.SHIPPED]: [OrderStatus.DELIVERED],
  [OrderStatus.DELIVERED]: [OrderStatus.REFUNDED, OrderStatus.PARTIALLY_REFUNDED],
};

@Injectable()
export class OrdersService {
  constructor(private readonly prisma: PrismaService) {}

  // ── Create Order ──────────────────────────────────────────────────────────

  async createFromCheckout(params: {
    userId: string;
    addressId: string;
    couponId?: string;
    items: Array<{
      productId: string;
      variantId?: string;
      sellerId: string;
      productName: string;
      variantLabel?: string;
      imageUrl?: string;
      unitPrice: number;
      quantity: number;
    }>;
    subtotal: number;
    discountAmount: number;
    taxAmount: number;
    shippingCost: number;
    total: number;
  }) {
    const orderNumber = generateOrderNumber();

    const order = await this.prisma.$transaction(async (tx) => {
      // Reserve inventory
      for (const item of params.items) {
        if (item.variantId) {
          const inventory = await tx.inventory.findUnique({
            where: { variantId: item.variantId },
          });
          if (!inventory) throw new BadRequestException(`Inventory not found for variant ${item.variantId}`);

          const available = inventory.quantity - inventory.reservedQuantity;
          if (available < item.quantity) {
            throw new BadRequestException(
              `Insufficient stock for ${item.productName}. Only ${available} available.`,
            );
          }

          await tx.inventory.update({
            where: { variantId: item.variantId },
            data: { reservedQuantity: { increment: item.quantity } },
          });
        }
      }

      // Create order
      const created = await tx.order.create({
        data: {
          orderNumber,
          userId: params.userId,
          couponId: params.couponId,
          shippingAddressId: params.addressId,
          subtotal: params.subtotal,
          discountAmount: params.discountAmount,
          taxAmount: params.taxAmount,
          shippingCost: params.shippingCost,
          total: params.total,
          items: {
            create: params.items.map((item) => ({
              productId: item.productId,
              variantId: item.variantId,
              sellerId: item.sellerId,
              productName: item.productName,
              variantLabel: item.variantLabel,
              imageUrl: item.imageUrl,
              unitPrice: item.unitPrice,
              quantity: item.quantity,
              totalPrice: item.unitPrice * item.quantity,
            })),
          },
          statusHistory: {
            create: {
              toStatus: OrderStatus.PENDING,
              comment: 'Order created',
            },
          },
        },
        include: {
          items: true,
          shippingAddress: true,
        },
      });

      // Mark coupon as used
      if (params.couponId) {
        await tx.coupon.update({
          where: { id: params.couponId },
          data: { usedCount: { increment: 1 } },
        });
        await tx.couponUsage.create({
          data: {
            couponId: params.couponId,
            userId: params.userId,
            orderId: created.id,
          },
        });
      }

      return created;
    });

    return order;
  }

  // ── Get User Orders ───────────────────────────────────────────────────────

  async getUserOrders(userId: string, pagination: PaginationDto) {
    const { skip, take } = getPaginationParams(pagination);

    const [items, total] = await this.prisma.$transaction([
      this.prisma.order.findMany({
        where: { userId },
        skip,
        take,
        orderBy: { createdAt: 'desc' },
        include: {
          items: {
            include: {
              product: {
                select: {
                  name: true,
                  images: { where: { isPrimary: true }, take: 1 },
                },
              },
            },
          },
          payment: { select: { status: true, paidAt: true } },
        },
      }),
      this.prisma.order.count({ where: { userId } }),
    ]);

    return buildPaginatedResponse(items, total, pagination);
  }

  async getOrderById(userId: string, orderId: string) {
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, userId },
      include: {
        items: {
          include: {
            product: {
              select: {
                name: true,
                slug: true,
                images: { where: { isPrimary: true }, take: 1 },
              },
            },
            variant: { select: { attributes: true, sku: true } },
          },
        },
        shippingAddress: true,
        payment: true,
        statusHistory: { orderBy: { createdAt: 'asc' } },
        coupon: { select: { code: true, type: true, value: true } },
      },
    });

    if (!order) throw new NotFoundException('Order not found');
    return order;
  }

  // ── Cancel Order ──────────────────────────────────────────────────────────

  async cancelOrder(userId: string, orderId: string): Promise<void> {
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, userId },
      include: { items: true },
    });

    if (!order) throw new NotFoundException('Order not found');

    if (order.status !== OrderStatus.PENDING) {
      throw new BadRequestException(
        'Only pending orders can be cancelled by customers',
      );
    }

    await this.transitionStatus(orderId, OrderStatus.CANCELLED, 'Cancelled by customer');
    await this.releaseReservedInventory(order.items);
  }

  // ── Admin/Seller: Update Order Status ────────────────────────────────────

  async updateStatus(
    orderId: string,
    newStatus: OrderStatus,
    comment?: string,
    actorId?: string,
    trackingNumber?: string,
    trackingUrl?: string,
  ) {
    const order = await this.prisma.order.findUnique({ where: { id: orderId } });
    if (!order) throw new NotFoundException('Order not found');

    const validNext = VALID_TRANSITIONS[order.status];
    if (!validNext?.includes(newStatus)) {
      throw new BadRequestException(
        `Cannot transition from ${order.status} to ${newStatus}`,
      );
    }

    await this.transitionStatus(orderId, newStatus, comment, actorId);

    // When shipped, deduct from inventory (no longer reserved)
    if (newStatus === OrderStatus.SHIPPED) {
      const items = await this.prisma.orderItem.findMany({
        where: { orderId },
      });
      await this.deductInventory(items, orderId);

      await this.prisma.order.update({
        where: { id: orderId },
        data: {
          shippedAt: new Date(),
          trackingNumber,
          trackingUrl,
        },
      });
    }

    if (newStatus === OrderStatus.DELIVERED) {
      await this.prisma.order.update({
        where: { id: orderId },
        data: { deliveredAt: new Date() },
      });
      // Update seller totals
      await this.updateSellerTotals(orderId);
    }

    return this.prisma.order.findUnique({
      where: { id: orderId },
      include: { statusHistory: { orderBy: { createdAt: 'asc' } } },
    });
  }

  // ── Admin: List All Orders ────────────────────────────────────────────────

  async adminListOrders(pagination: PaginationDto, status?: OrderStatus) {
    const { skip, take } = getPaginationParams(pagination);
    const where = status ? { status } : {};

    const [items, total] = await this.prisma.$transaction([
      this.prisma.order.findMany({
        where,
        skip,
        take,
        orderBy: { createdAt: 'desc' },
        include: {
          user: { select: { email: true, firstName: true, lastName: true } },
          payment: { select: { status: true } },
          _count: { select: { items: true } },
        },
      }),
      this.prisma.order.count({ where }),
    ]);

    return buildPaginatedResponse(items, total, pagination);
  }

  // ── Mark payment as succeeded ─────────────────────────────────────────────

  async markPaid(orderId: string, paymentData: {
    provider: string;
    providerPaymentId: string;
    amount: number;
    currency: string;
    metadata?: Record<string, unknown>;
  }): Promise<void> {
    await this.prisma.$transaction([
      this.prisma.payment.upsert({
        where: { orderId },
        create: {
          orderId,
          provider: paymentData.provider as never,
          providerPaymentId: paymentData.providerPaymentId,
          status: 'SUCCEEDED',
          amount: paymentData.amount,
          currency: paymentData.currency,
          metadata: paymentData.metadata ?? {},
          paidAt: new Date(),
        },
        update: {
          providerPaymentId: paymentData.providerPaymentId,
          status: 'SUCCEEDED',
          paidAt: new Date(),
          metadata: paymentData.metadata ?? {},
        },
      }),
      this.prisma.order.update({
        where: { id: orderId },
        data: { status: OrderStatus.PAID },
      }),
    ]);

    await this.addStatusHistory(orderId, OrderStatus.PAID, 'Payment confirmed');
  }

  // ── Private helpers ───────────────────────────────────────────────────────

  private async transitionStatus(
    orderId: string,
    newStatus: OrderStatus,
    comment?: string,
    actorId?: string,
  ): Promise<void> {
    const current = await this.prisma.order.findUnique({ where: { id: orderId } });
    if (!current) return;

    await this.prisma.$transaction([
      this.prisma.order.update({
        where: { id: orderId },
        data: { status: newStatus },
      }),
      this.prisma.orderStatusHistory.create({
        data: {
          orderId,
          fromStatus: current.status,
          toStatus: newStatus,
          comment,
          changedBy: actorId,
        },
      }),
    ]);
  }

  private async addStatusHistory(
    orderId: string,
    status: OrderStatus,
    comment: string,
  ): Promise<void> {
    await this.prisma.orderStatusHistory.create({
      data: { orderId, toStatus: status, comment },
    });
  }

  private async releaseReservedInventory(
    items: Array<{ variantId: string | null; quantity: number }>,
  ): Promise<void> {
    await Promise.all(
      items
        .filter((i) => i.variantId)
        .map((item) =>
          this.prisma.inventory.update({
            where: { variantId: item.variantId! },
            data: { reservedQuantity: { decrement: item.quantity } },
          }),
        ),
    );
  }

  private async deductInventory(
    items: Array<{ variantId: string | null; quantity: number; productId: string }>,
    orderId: string,
  ): Promise<void> {
    await Promise.all(
      items
        .filter((i) => i.variantId)
        .map(async (item) => {
          const updated = await this.prisma.inventory.update({
            where: { variantId: item.variantId! },
            data: {
              quantity: { decrement: item.quantity },
              reservedQuantity: { decrement: item.quantity },
            },
          });

          // Record history
          await this.prisma.inventoryHistory.create({
            data: {
              inventoryId: updated.id,
              delta: -item.quantity,
              reason: 'SALE',
              referenceId: orderId,
              quantityAfter: updated.quantity,
            },
          });
        }),
    );

    // Update sold count on products
    const productIds = [...new Set(items.map((i) => i.productId))];
    await Promise.all(
      productIds.map((pid) => {
        const count = items
          .filter((i) => i.productId === pid)
          .reduce((s, i) => s + i.quantity, 0);
        return this.prisma.product.update({
          where: { id: pid },
          data: { soldCount: { increment: count } },
        });
      }),
    );
  }

  private async updateSellerTotals(orderId: string): Promise<void> {
    const items = await this.prisma.orderItem.findMany({
      where: { orderId },
    });

    const sellerTotals = new Map<string, number>();
    items.forEach((item) => {
      const existing = sellerTotals.get(item.sellerId) ?? 0;
      sellerTotals.set(item.sellerId, existing + Number(item.totalPrice));
    });

    await Promise.all(
      [...sellerTotals.entries()].map(([sellerId, revenue]) =>
        this.prisma.seller.update({
          where: { id: sellerId },
          data: {
            totalRevenue: { increment: revenue },
            totalOrders: { increment: 1 },
          },
        }),
      ),
    );
  }
}
