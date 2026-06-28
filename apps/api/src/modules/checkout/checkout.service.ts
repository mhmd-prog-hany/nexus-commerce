import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '@/database/prisma.service';
import { CartService } from '../cart/cart.service';
import { OrdersService } from '../orders/orders.service';
import { PaymentsService } from '../payments/payments.service';
import { calculateDiscount, calculateTax, roundToTwoDecimals } from '@/common/utils';
import { CouponType } from '@nexus/shared-types';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsOptional,
  IsString,
  IsUUID,
} from 'class-validator';

export class InitiateCheckoutDto {
  @ApiProperty()
  @IsUUID()
  shippingAddressId: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  couponCode?: string;
}

const TAX_RATE = 0.08; // 8% — in production, calculate by jurisdiction
const FREE_SHIPPING_THRESHOLD = 100;
const FLAT_SHIPPING_COST = 9.99;

@Injectable()
export class CheckoutService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cartService: CartService,
    private readonly ordersService: OrdersService,
    private readonly paymentsService: PaymentsService,
  ) {}

  // ── Validate cart before payment ──────────────────────────────────────────

  async validateCart(userId: string, couponCode?: string) {
    const cart = await this.cartService.getUserCart(userId);
    const items = cart.items as Array<{
      id: string;
      quantity: number;
      product: {
        id: string;
        name: string;
        basePrice: number | { toNumber(): number };
        status: string;
        images: Array<{ url: string }>;
        seller: { id?: string; storeName: string };
      };
      variant: {
        id: string;
        priceDelta: number | { toNumber(): number };
        attributes: Record<string, string>;
        inventory: { quantity: number; reservedQuantity: number } | null;
        sku: string;
      } | null;
    }>;

    if (items.length === 0) {
      throw new BadRequestException('Your cart is empty');
    }

    const toNum = (v: number | { toNumber(): number }): number =>
      typeof v === 'object' ? v.toNumber() : v;

    // Validate each item's availability
    const validatedItems = items.map((item) => {
      if (item.product.status !== 'ACTIVE') {
        throw new BadRequestException(`"${item.product.name}" is no longer available`);
      }

      if (item.variant) {
        const available =
          (item.variant.inventory?.quantity ?? 0) -
          (item.variant.inventory?.reservedQuantity ?? 0);
        if (available < item.quantity) {
          throw new BadRequestException(
            `"${item.product.name}" only has ${available} units available`,
          );
        }
      }

      const basePrice = toNum(item.product.basePrice);
      const priceDelta = item.variant ? toNum(item.variant.priceDelta) : 0;
      const unitPrice = roundToTwoDecimals(basePrice + priceDelta);

      return {
        productId: item.product.id,
        variantId: item.variant?.id,
        sellerId: (item.product.seller as { id?: string }).id ?? '',
        productName: item.product.name,
        variantLabel: item.variant
          ? Object.entries(item.variant.attributes)
              .map(([k, v]) => `${k}: ${v}`)
              .join(', ')
          : undefined,
        imageUrl: item.product.images[0]?.url,
        unitPrice,
        quantity: item.quantity,
        totalPrice: roundToTwoDecimals(unitPrice * item.quantity),
      };
    });

    const subtotal = roundToTwoDecimals(
      validatedItems.reduce((sum, i) => sum + i.totalPrice, 0),
    );

    // Validate and apply coupon
    let couponId: string | undefined;
    let discountAmount = 0;
    let couponDetails = null;

    if (couponCode) {
      const { coupon, discount } = await this.validateCoupon(couponCode, userId, subtotal);
      couponId = coupon.id;
      discountAmount = discount;
      couponDetails = {
        code: coupon.code,
        type: coupon.type,
        value: Number(coupon.value),
        discountAmount,
      };
    }

    const discountedSubtotal = roundToTwoDecimals(subtotal - discountAmount);
    const shippingCost =
      discountedSubtotal >= FREE_SHIPPING_THRESHOLD ? 0 : FLAT_SHIPPING_COST;
    const taxAmount = calculateTax(discountedSubtotal, TAX_RATE);
    const total = roundToTwoDecimals(discountedSubtotal + shippingCost + taxAmount);

    return {
      items: validatedItems,
      subtotal,
      coupon: couponDetails,
      couponId,
      discountAmount,
      shippingCost,
      taxAmount,
      total,
      itemCount: validatedItems.reduce((n, i) => n + i.quantity, 0),
    };
  }

  // ── Initiate checkout: validate → create order → create payment session ──

  async initiateCheckout(userId: string, dto: InitiateCheckoutDto) {
    // Verify address belongs to user
    const address = await this.prisma.address.findFirst({
      where: { id: dto.shippingAddressId, userId },
    });
    if (!address) throw new NotFoundException('Shipping address not found');

    const validation = await this.validateCart(userId, dto.couponCode);

    const order = await this.ordersService.createFromCheckout({
      userId,
      addressId: dto.shippingAddressId,
      couponId: validation.couponId,
      items: validation.items,
      subtotal: validation.subtotal,
      discountAmount: validation.discountAmount,
      taxAmount: validation.taxAmount,
      shippingCost: validation.shippingCost,
      total: validation.total,
    });

    // Clear cart after order creation
    await this.cartService.clearUserCart(userId);

    // Create Stripe checkout session
    const session = await this.paymentsService.createCheckoutSession(
      userId,
      order.id,
    );

    return {
      orderId: order.id,
      orderNumber: order.orderNumber,
      checkoutUrl: session.url,
      sessionId: session.sessionId,
      summary: {
        subtotal: validation.subtotal,
        discountAmount: validation.discountAmount,
        shippingCost: validation.shippingCost,
        taxAmount: validation.taxAmount,
        total: validation.total,
      },
    };
  }

  // ── Coupon validation ─────────────────────────────────────────────────────

  private async validateCoupon(
    code: string,
    userId: string,
    subtotal: number,
  ): Promise<{ coupon: { id: string; code: string; type: string; value: number | { toNumber(): number } }; discount: number }> {
    const coupon = await this.prisma.coupon.findUnique({
      where: { code: code.toUpperCase() },
    });

    if (!coupon || !coupon.isActive) {
      throw new BadRequestException('Invalid or expired coupon code');
    }

    if (coupon.expiresAt && coupon.expiresAt < new Date()) {
      throw new BadRequestException('This coupon has expired');
    }

    if (coupon.maxUses && coupon.usedCount >= coupon.maxUses) {
      throw new BadRequestException('This coupon has reached its usage limit');
    }

    const minOrder = Number(coupon.minimumOrderAmount ?? 0);
    if (subtotal < minOrder) {
      throw new BadRequestException(
        `Minimum order amount of $${minOrder.toFixed(2)} required for this coupon`,
      );
    }

    // Check per-user usage limit
    if (coupon.maxUsesPerUser) {
      const userUsages = await this.prisma.couponUsage.count({
        where: { couponId: coupon.id, userId },
      });
      if (userUsages >= coupon.maxUsesPerUser) {
        throw new BadRequestException('You have already used this coupon');
      }
    }

    const discount = calculateDiscount(
      subtotal,
      coupon.type as 'PERCENTAGE' | 'FIXED_AMOUNT' | 'FREE_SHIPPING',
      Number(coupon.value),
    );

    return {
      coupon: { ...coupon, value: Number(coupon.value) },
      discount,
    };
  }

  async applyCoupon(code: string, userId: string, subtotal: number) {
    const { coupon, discount } = await this.validateCoupon(code, userId, subtotal);
    return {
      code: coupon.code,
      type: coupon.type,
      value: Number(coupon.value),
      discountAmount: discount,
    };
  }
}
