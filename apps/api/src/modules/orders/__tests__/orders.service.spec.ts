import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { OrdersService } from '../orders.service';
import { PrismaService } from '@/database/prisma.service';
import { OrderStatus } from '@nexus/shared-types';

const mockOrder = {
  id: 'order-1',
  orderNumber: 'NX-2024-123456',
  userId: 'user-1',
  status: OrderStatus.PENDING,
  total: 99.99,
  subtotal: 89.99,
  discountAmount: 0,
  taxAmount: 7.20,
  shippingCost: 9.99,
  currency: 'USD',
  shippingAddressId: 'addr-1',
  couponId: null,
  items: [
    {
      id: 'oi-1',
      productId: 'prod-1',
      variantId: 'var-1',
      sellerId: 'seller-1',
      quantity: 2,
      unitPrice: 29.99,
      totalPrice: 59.98,
    },
  ],
};

const mockPrisma = {
  order: {
    findUnique: jest.fn(),
    findFirst: jest.fn(),
    findMany: jest.fn(),
    count: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    updateMany: jest.fn(),
  },
  orderItem: {
    findMany: jest.fn(),
  },
  orderStatusHistory: {
    create: jest.fn(),
  },
  inventory: {
    findUnique: jest.fn(),
    update: jest.fn(),
  },
  inventoryHistory: {
    create: jest.fn(),
  },
  product: {
    update: jest.fn(),
  },
  coupon: {
    update: jest.fn(),
  },
  couponUsage: {
    create: jest.fn(),
  },
  payment: {
    upsert: jest.fn(),
    updateMany: jest.fn(),
  },
  seller: {
    update: jest.fn(),
  },
  $transaction: jest.fn(),
};

describe('OrdersService', () => {
  let service: OrdersService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        OrdersService,
        { provide: PrismaService, useValue: mockPrisma },
      ],
    }).compile();

    service = module.get<OrdersService>(OrdersService);
    jest.clearAllMocks();
  });

  // ── Order State Machine ───────────────────────────────────────────────────

  describe('updateStatus', () => {
    it('transitions PENDING → PAID successfully', async () => {
      mockPrisma.order.findUnique.mockResolvedValue(mockOrder);
      mockPrisma.order.update.mockResolvedValue({ ...mockOrder, status: OrderStatus.PAID });
      mockPrisma.orderStatusHistory.create.mockResolvedValue({ id: 'hist-1' });
      mockPrisma.order.findUnique.mockResolvedValueOnce(mockOrder)
        .mockResolvedValueOnce({ ...mockOrder, status: OrderStatus.PAID, statusHistory: [] });

      const result = await service.updateStatus('order-1', OrderStatus.PAID, 'Payment confirmed');

      expect(mockPrisma.order.update).toHaveBeenCalledWith(
        expect.objectContaining({ data: { status: OrderStatus.PAID } }),
      );
    });

    it('throws BadRequestException for invalid transition', async () => {
      // PENDING → SHIPPED is not a valid transition
      mockPrisma.order.findUnique.mockResolvedValue(mockOrder);

      await expect(
        service.updateStatus('order-1', OrderStatus.SHIPPED),
      ).rejects.toThrow(BadRequestException);
    });

    it('throws BadRequestException for DELIVERED → PROCESSING', async () => {
      mockPrisma.order.findUnique.mockResolvedValue({
        ...mockOrder,
        status: OrderStatus.DELIVERED,
      });

      await expect(
        service.updateStatus('order-1', OrderStatus.PROCESSING),
      ).rejects.toThrow(BadRequestException);
    });

    it('throws NotFoundException for unknown order', async () => {
      mockPrisma.order.findUnique.mockResolvedValue(null);

      await expect(
        service.updateStatus('ghost-order', OrderStatus.PAID),
      ).rejects.toThrow(NotFoundException);
    });
  });

  // ── Cancel Order ──────────────────────────────────────────────────────────

  describe('cancelOrder', () => {
    it('cancels a PENDING order and releases inventory', async () => {
      mockPrisma.order.findFirst.mockResolvedValue(mockOrder);
      mockPrisma.order.findUnique.mockResolvedValue(mockOrder);
      mockPrisma.order.update.mockResolvedValue({ ...mockOrder, status: OrderStatus.CANCELLED });
      mockPrisma.orderStatusHistory.create.mockResolvedValue({ id: 'hist-1' });
      mockPrisma.inventory.update.mockResolvedValue({ id: 'inv-1', quantity: 10 });

      await expect(service.cancelOrder('user-1', 'order-1')).resolves.not.toThrow();

      expect(mockPrisma.inventory.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { variantId: 'var-1' },
          data: { reservedQuantity: { decrement: 2 } },
        }),
      );
    });

    it('throws BadRequestException for non-PENDING order', async () => {
      mockPrisma.order.findFirst.mockResolvedValue({
        ...mockOrder,
        status: OrderStatus.SHIPPED,
      });

      await expect(service.cancelOrder('user-1', 'order-1')).rejects.toThrow(BadRequestException);
    });

    it('throws NotFoundException when order does not belong to user', async () => {
      mockPrisma.order.findFirst.mockResolvedValue(null);

      await expect(service.cancelOrder('user-2', 'order-1')).rejects.toThrow(NotFoundException);
    });
  });

  // ── Mark Paid ─────────────────────────────────────────────────────────────

  describe('markPaid', () => {
    it('upserts payment and updates order status to PAID', async () => {
      mockPrisma.payment.upsert.mockResolvedValue({ id: 'pay-1', status: 'SUCCEEDED' });
      mockPrisma.order.update.mockResolvedValue({ ...mockOrder, status: OrderStatus.PAID });
      mockPrisma.$transaction.mockImplementation((ops: unknown[]) =>
        Promise.all(ops.map((op) => (typeof op === 'function' ? op(mockPrisma) : op))),
      );
      mockPrisma.orderStatusHistory.create.mockResolvedValue({ id: 'hist-1' });

      await expect(
        service.markPaid('order-1', {
          provider: 'STRIPE',
          providerPaymentId: 'pi_test_123',
          amount: 99.99,
          currency: 'USD',
          metadata: { sessionId: 'cs_test_abc' },
        }),
      ).resolves.not.toThrow();
    });
  });

  // ── getUserOrders ─────────────────────────────────────────────────────────

  describe('getUserOrders', () => {
    it('returns paginated orders for user', async () => {
      const orders = [mockOrder, { ...mockOrder, id: 'order-2', orderNumber: 'NX-2024-654321' }];
      mockPrisma.$transaction.mockResolvedValue([orders, 2]);

      const result = await service.getUserOrders('user-1', { page: 1, limit: 10 });

      expect(result.items).toHaveLength(2);
      expect(result.meta.total).toBe(2);
    });
  });

  // ── createFromCheckout ────────────────────────────────────────────────────

  describe('createFromCheckout', () => {
    it('reserves inventory and creates order atomically', async () => {
      const inventory = { id: 'inv-1', quantity: 50, reservedQuantity: 0 };
      const createdOrder = { ...mockOrder, id: 'new-order', items: mockOrder.items, shippingAddress: {} };

      mockPrisma.$transaction.mockImplementation(async (fn: (tx: typeof mockPrisma) => Promise<unknown>) => {
        const tx = {
          ...mockPrisma,
          inventory: {
            findUnique: jest.fn().mockResolvedValue(inventory),
            update: jest.fn().mockResolvedValue({ ...inventory, reservedQuantity: 2 }),
          },
          order: {
            create: jest.fn().mockResolvedValue(createdOrder),
          },
          coupon: { update: jest.fn() },
          couponUsage: { create: jest.fn() },
        };
        return fn(tx as unknown as typeof mockPrisma);
      });

      const result = await service.createFromCheckout({
        userId: 'user-1',
        addressId: 'addr-1',
        items: mockOrder.items.map((i) => ({
          ...i,
          productName: 'Test',
          unitPrice: 29.99,
        })),
        subtotal: 89.99,
        discountAmount: 0,
        taxAmount: 7.20,
        shippingCost: 9.99,
        total: 99.99,
      });

      expect(result.orderNumber).toBeDefined();
    });

    it('throws BadRequestException when insufficient stock', async () => {
      mockPrisma.$transaction.mockImplementation(async (fn: (tx: typeof mockPrisma) => Promise<unknown>) => {
        const tx = {
          ...mockPrisma,
          inventory: {
            findUnique: jest.fn().mockResolvedValue({
              id: 'inv-1',
              quantity: 1,
              reservedQuantity: 1, // 0 available
            }),
          },
          order: { create: jest.fn() },
        };
        return fn(tx as unknown as typeof mockPrisma);
      });

      await expect(
        service.createFromCheckout({
          userId: 'user-1',
          addressId: 'addr-1',
          items: [{ ...mockOrder.items[0], productName: 'Test', unitPrice: 29.99 }],
          subtotal: 59.98,
          discountAmount: 0,
          taxAmount: 4.80,
          shippingCost: 9.99,
          total: 74.77,
        }),
      ).rejects.toThrow(BadRequestException);
    });
  });
});
