import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '@/database/prisma.service';
import { RedisService } from '@/redis/redis.service';
import { ProductStatus } from '@nexus/shared-types';

export interface CartItemInput {
  productId: string;
  variantId?: string;
  quantity: number;
}

export interface GuestCartItem {
  productId: string;
  variantId?: string;
  quantity: number;
  addedAt: string;
}

@Injectable()
export class CartService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  // ── Guest Cart (Redis) ────────────────────────────────────────────────────

  async getGuestCart(sessionId: string): Promise<GuestCartItem[]> {
    const raw = await this.redis.hGetAll(
      RedisService.KEYS.GUEST_CART(sessionId),
    );
    if (!raw || Object.keys(raw).length === 0) return [];

    const items = Object.values(raw)
      .map((v) => {
        try {
          return JSON.parse(v) as GuestCartItem;
        } catch {
          return null;
        }
      })
      .filter(Boolean) as GuestCartItem[];

    return this.enrichCartItems(items);
  }

  async addToGuestCart(sessionId: string, input: CartItemInput): Promise<void> {
    await this.validateProductAvailability(input.productId, input.variantId, input.quantity);

    const key = RedisService.KEYS.GUEST_CART(sessionId);
    const field = this.cartField(input.productId, input.variantId);

    const existing = await this.redis.hGet(key, field);
    if (existing) {
      const item = JSON.parse(existing) as GuestCartItem;
      item.quantity += input.quantity;
      await this.redis.hSet(key, field, JSON.stringify(item));
    } else {
      const item: GuestCartItem = {
        productId: input.productId,
        variantId: input.variantId,
        quantity: input.quantity,
        addedAt: new Date().toISOString(),
      };
      await this.redis.hSet(key, field, JSON.stringify(item));
    }

    // TTL: 30 days
    await this.redis.expire(key, 30 * 24 * 60 * 60);
  }

  async updateGuestCartItem(
    sessionId: string,
    productId: string,
    variantId: string | undefined,
    quantity: number,
  ): Promise<void> {
    const key = RedisService.KEYS.GUEST_CART(sessionId);
    const field = this.cartField(productId, variantId);

    if (quantity <= 0) {
      await this.redis.hDel(key, field);
      return;
    }

    const existing = await this.redis.hGet(key, field);
    if (!existing) throw new NotFoundException('Cart item not found');

    const item = JSON.parse(existing) as GuestCartItem;
    item.quantity = quantity;
    await this.redis.hSet(key, field, JSON.stringify(item));
  }

  async clearGuestCart(sessionId: string): Promise<void> {
    await this.redis.del(RedisService.KEYS.GUEST_CART(sessionId));
  }

  // ── Authenticated Cart (DB) ───────────────────────────────────────────────

  async getUserCart(userId: string) {
    const items = await this.prisma.cartItem.findMany({
      where: { userId },
      include: {
        product: {
          select: {
            id: true,
            name: true,
            slug: true,
            basePrice: true,
            status: true,
            images: {
              where: { isPrimary: true },
              take: 1,
              select: { url: true },
            },
            seller: { select: { storeName: true } },
          },
        },
        variant: {
          include: { inventory: true },
        },
      },
      orderBy: { addedAt: 'asc' },
    });

    return this.calculateCartSummary(items);
  }

  async addToUserCart(userId: string, input: CartItemInput) {
    await this.validateProductAvailability(input.productId, input.variantId, input.quantity);

    const existing = await this.prisma.cartItem.findFirst({
      where: {
        userId,
        productId: input.productId,
        variantId: input.variantId ?? null,
      },
    });

    if (existing) {
      return this.prisma.cartItem.update({
        where: { id: existing.id },
        data: { quantity: { increment: input.quantity } },
      });
    }

    return this.prisma.cartItem.create({
      data: {
        userId,
        productId: input.productId,
        variantId: input.variantId,
        quantity: input.quantity,
      },
    });
  }

  async updateUserCartItem(
    userId: string,
    itemId: string,
    quantity: number,
  ) {
    const item = await this.prisma.cartItem.findFirst({
      where: { id: itemId, userId },
    });
    if (!item) throw new NotFoundException('Cart item not found');

    if (quantity <= 0) {
      await this.prisma.cartItem.delete({ where: { id: itemId } });
      return { removed: true };
    }

    return this.prisma.cartItem.update({
      where: { id: itemId },
      data: { quantity },
    });
  }

  async removeUserCartItem(userId: string, itemId: string): Promise<void> {
    const item = await this.prisma.cartItem.findFirst({
      where: { id: itemId, userId },
    });
    if (!item) throw new NotFoundException('Cart item not found');
    await this.prisma.cartItem.delete({ where: { id: itemId } });
  }

  async clearUserCart(userId: string): Promise<void> {
    await this.prisma.cartItem.deleteMany({ where: { userId } });
  }

  // ── Merge guest cart → user cart on login ─────────────────────────────────

  async mergeGuestCart(userId: string, sessionId: string): Promise<void> {
    const guestItems = await this.redis.hGetAll(
      RedisService.KEYS.GUEST_CART(sessionId),
    );
    if (!guestItems || Object.keys(guestItems).length === 0) return;

    const ops = Object.values(guestItems).map(async (raw) => {
      try {
        const item = JSON.parse(raw) as GuestCartItem;
        await this.addToUserCart(userId, {
          productId: item.productId,
          variantId: item.variantId,
          quantity: item.quantity,
        }).catch(() => {
          // Silently skip unavailable items during merge
        });
      } catch {
        // Skip malformed entries
      }
    });

    await Promise.all(ops);
    await this.clearGuestCart(sessionId);
  }

  // ── Helpers ───────────────────────────────────────────────────────────────

  private cartField(productId: string, variantId?: string): string {
    return variantId ? `${productId}:${variantId}` : productId;
  }

  private async validateProductAvailability(
    productId: string,
    variantId: string | undefined,
    quantity: number,
  ): Promise<void> {
    const product = await this.prisma.product.findUnique({
      where: { id: productId },
      include: {
        variants: {
          where: variantId ? { id: variantId } : {},
          include: { inventory: true },
        },
      },
    });

    if (!product || product.status !== ProductStatus.ACTIVE) {
      throw new BadRequestException('Product is not available');
    }

    if (variantId && product.variants.length > 0) {
      const variant = product.variants[0];
      const available =
        (variant.inventory?.quantity ?? 0) -
        (variant.inventory?.reservedQuantity ?? 0);
      if (available < quantity) {
        throw new BadRequestException(
          `Only ${available} units available for this variant`,
        );
      }
    }
  }

  private async enrichCartItems(items: GuestCartItem[]): Promise<unknown[]> {
    if (items.length === 0) return [];

    const productIds = [...new Set(items.map((i) => i.productId))];
    const products = await this.prisma.product.findMany({
      where: { id: { in: productIds } },
      select: {
        id: true,
        name: true,
        slug: true,
        basePrice: true,
        images: { where: { isPrimary: true }, take: 1 },
        variants: {
          select: { id: true, attributes: true, priceDelta: true },
        },
      },
    });

    const productMap = new Map(products.map((p) => [p.id, p]));

    return items
      .map((item) => {
        const product = productMap.get(item.productId);
        if (!product) return null;
        const variant = item.variantId
          ? product.variants.find((v) => v.id === item.variantId)
          : null;
        return { ...item, product, variant };
      })
      .filter(Boolean);
  }

  private calculateCartSummary(items: unknown[]) {
    const typedItems = items as Array<{
      id: string;
      quantity: number;
      product: { basePrice: number | { toNumber(): number } };
      variant: { priceDelta: number | { toNumber(): number } } | null;
    }>;

    const toNum = (v: number | { toNumber(): number }): number =>
      typeof v === 'object' ? v.toNumber() : v;

    const subtotal = typedItems.reduce((sum, item) => {
      const base = toNum(item.product.basePrice);
      const delta = item.variant ? toNum(item.variant.priceDelta) : 0;
      return sum + (base + delta) * item.quantity;
    }, 0);

    return {
      items,
      subtotal: Math.round(subtotal * 100) / 100,
      itemCount: typedItems.reduce((n, i) => n + i.quantity, 0),
    };
  }
}
