import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Stripe from 'stripe';
import { PrismaService } from '@/database/prisma.service';
import { OrdersService } from '../orders/orders.service';
import { CartService } from '../cart/cart.service';
import { NotificationsService } from '../notifications/notifications.service';
import { NotificationType, PaymentProvider } from '@nexus/shared-types';

// ── Payment Provider Interface (Strategy Pattern) ─────────────────────────
// Implementing this interface allows dropping in Paymob without
// changing any checkout or order service code.
export interface IPaymentProvider {
  createCheckoutSession(params: CreateSessionParams): Promise<CheckoutSession>;
  constructWebhookEvent(payload: Buffer, signature: string): Promise<WebhookEvent>;
  refund(paymentId: string, amount?: number): Promise<void>;
}

export interface CreateSessionParams {
  orderId: string;
  orderNumber: string;
  amount: number;  // in smallest currency unit (cents)
  currency: string;
  customerEmail: string;
  items: Array<{ name: string; quantity: number; unitAmount: number; imageUrl?: string }>;
  successUrl: string;
  cancelUrl: string;
  metadata?: Record<string, string>;
}

export interface CheckoutSession {
  sessionId: string;
  url: string;
}

export interface WebhookEvent {
  type: 'payment.succeeded' | 'payment.failed' | 'refund.created';
  orderId: string;
  paymentIntentId: string;
  amount: number;
  currency: string;
  metadata: Record<string, string>;
}

// ── Stripe Provider ────────────────────────────────────────────────────────

@Injectable()
export class StripeService implements IPaymentProvider {
  private readonly stripe: Stripe;
  private readonly logger = new Logger(StripeService.name);

  constructor(private readonly config: ConfigService) {
    this.stripe = new Stripe(config.get<string>('stripe.secretKey')!, {
      apiVersion: '2024-06-20',
    });
  }

  async createCheckoutSession(params: CreateSessionParams): Promise<CheckoutSession> {
    const session = await this.stripe.checkout.sessions.create({
      payment_method_types: ['card'],
      mode: 'payment',
      customer_email: params.customerEmail,
      line_items: params.items.map((item) => ({
        price_data: {
          currency: params.currency,
          product_data: {
            name: item.name,
            images: item.imageUrl ? [item.imageUrl] : [],
          },
          unit_amount: Math.round(item.unitAmount * 100),
        },
        quantity: item.quantity,
      })),
      metadata: {
        orderId: params.orderId,
        orderNumber: params.orderNumber,
        ...params.metadata,
      },
      success_url: params.successUrl,
      cancel_url: params.cancelUrl,
    });

    return { sessionId: session.id, url: session.url! };
  }

  async constructWebhookEvent(payload: Buffer, signature: string): Promise<WebhookEvent> {
    const webhookSecret = this.config.get<string>('stripe.webhookSecret')!;
    let event: Stripe.Event;

    try {
      event = this.stripe.webhooks.constructEvent(payload, signature, webhookSecret);
    } catch (err) {
      throw new BadRequestException(`Webhook signature verification failed: ${(err as Error).message}`);
    }

    if (event.type === 'checkout.session.completed') {
      const session = event.data.object as Stripe.Checkout.Session;
      return {
        type: 'payment.succeeded',
        orderId: session.metadata?.orderId ?? '',
        paymentIntentId: String(session.payment_intent),
        amount: (session.amount_total ?? 0) / 100,
        currency: session.currency ?? 'usd',
        metadata: (session.metadata as Record<string, string>) ?? {},
      };
    }

    if (event.type === 'checkout.session.async_payment_failed') {
      const session = event.data.object as Stripe.Checkout.Session;
      return {
        type: 'payment.failed',
        orderId: session.metadata?.orderId ?? '',
        paymentIntentId: String(session.payment_intent),
        amount: 0,
        currency: 'usd',
        metadata: (session.metadata as Record<string, string>) ?? {},
      };
    }

    if (event.type === 'charge.refunded') {
      const charge = event.data.object as Stripe.Charge;
      return {
        type: 'refund.created',
        orderId: (charge.metadata as Record<string, string>)?.orderId ?? '',
        paymentIntentId: String(charge.payment_intent),
        amount: (charge.amount_refunded ?? 0) / 100,
        currency: charge.currency,
        metadata: (charge.metadata as Record<string, string>) ?? {},
      };
    }

    // Unhandled event type — return a no-op shape
    return {
      type: 'payment.failed',
      orderId: '',
      paymentIntentId: '',
      amount: 0,
      currency: 'usd',
      metadata: {},
    };
  }

  async refund(paymentIntentId: string, amount?: number): Promise<void> {
    await this.stripe.refunds.create({
      payment_intent: paymentIntentId,
      ...(amount ? { amount: Math.round(amount * 100) } : {}),
    });
  }
}

// ── Payments Service (orchestrator) ───────────────────────────────────────

@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly stripe: StripeService,
    private readonly orders: OrdersService,
    private readonly notifications: NotificationsService,
    private readonly config: ConfigService,
  ) {}

  async createCheckoutSession(
    userId: string,
    orderId: string,
  ): Promise<CheckoutSession> {
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, userId },
      include: {
        items: true,
        user: { select: { email: true, firstName: true } },
      },
    });

    if (!order) throw new NotFoundException('Order not found');

    const webUrl = this.config.get<string>('app.webUrl');

    const session = await this.stripe.createCheckoutSession({
      orderId: order.id,
      orderNumber: order.orderNumber,
      amount: Number(order.total),
      currency: order.currency,
      customerEmail: order.user.email,
      items: order.items.map((item) => ({
        name: item.productName,
        quantity: item.quantity,
        unitAmount: Number(item.unitPrice),
        imageUrl: item.imageUrl ?? undefined,
      })),
      successUrl: `${webUrl}/checkout/success?order=${order.orderNumber}`,
      cancelUrl: `${webUrl}/checkout/cancel?order=${order.orderNumber}`,
    });

    // Persist pending payment record
    await this.prisma.payment.upsert({
      where: { orderId: order.id },
      create: {
        orderId: order.id,
        provider: PaymentProvider.STRIPE,
        providerSessionId: session.sessionId,
        status: 'PENDING',
        amount: order.total,
        currency: order.currency,
      },
      update: {
        providerSessionId: session.sessionId,
        status: 'PENDING',
      },
    });

    return session;
  }

  async handleWebhook(payload: Buffer, signature: string): Promise<void> {
    const event = await this.stripe.constructWebhookEvent(payload, signature);

    if (!event.orderId) {
      this.logger.warn(`Webhook event missing orderId: ${event.type}`);
      return;
    }

    switch (event.type) {
      case 'payment.succeeded':
        await this.handlePaymentSucceeded(event);
        break;
      case 'payment.failed':
        await this.handlePaymentFailed(event);
        break;
      case 'refund.created':
        await this.handleRefundCreated(event);
        break;
    }
  }

  private async handlePaymentSucceeded(event: WebhookEvent): Promise<void> {
    const order = await this.prisma.order.findUnique({
      where: { id: event.orderId },
      include: { user: { select: { id: true, email: true, firstName: true } } },
    });
    if (!order) return;

    await this.orders.markPaid(event.orderId, {
      provider: PaymentProvider.STRIPE,
      providerPaymentId: event.paymentIntentId,
      amount: event.amount,
      currency: event.currency,
      metadata: event.metadata,
    });

    await this.notifications.sendEmail({
      to: order.user.email,
      type: NotificationType.PAYMENT_SUCCEEDED,
      data: {
        firstName: order.user.firstName,
        orderNumber: order.orderNumber,
        amount: event.amount.toFixed(2),
      },
    });

    await this.notifications.saveNotification({
      userId: order.user.id,
      type: NotificationType.PAYMENT_SUCCEEDED,
      title: 'Payment Confirmed',
      body: `Your payment for order #${order.orderNumber} was successful.`,
      data: { orderId: order.id },
    });
  }

  private async handlePaymentFailed(event: WebhookEvent): Promise<void> {
    if (!event.orderId) return;
    await this.prisma.payment.updateMany({
      where: { orderId: event.orderId },
      data: { status: 'FAILED' },
    });
  }

  private async handleRefundCreated(event: WebhookEvent): Promise<void> {
    const payment = await this.prisma.payment.findFirst({
      where: { orderId: event.orderId },
    });
    if (!payment) return;

    await this.prisma.refund.create({
      data: {
        paymentId: payment.id,
        providerRefundId: event.paymentIntentId,
        amount: event.amount,
        status: 'COMPLETED',
      },
    });
  }
}
