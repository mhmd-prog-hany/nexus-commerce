import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { CartService } from '../cart.service';
import { PrismaService } from '@/database/prisma.service';
import { RedisService } from '@/redis/redis.service';

const mockProduct = {
  id: 'prod-1',
  name: 'T-Shirt',
  slug: 'tshirt',
  basePrice: 29.99,
  status: 'ACTIVE',
  images: [{ url: 'https://img.test/tshirt.jpg' }],
  seller: { storeName: 'Test Store' },
  variants: [
    {
      id: 'var-1',
      inventory: { quantity: 100, reservedQuantity: 0 },
    },
  ],
};

const mockPrisma = {
  product: { findUnique: jest.fn() },
  cartItem: {
    findMany: jest.fn(),
    findFirst: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
    deleteMany: jest.fn(),
  },
};

const mockRedisData: Record<string, Record<string, string>> = {};

const mockRedis = {
  KEYS: {
    GUEST_CART: (id: string) => `cart:guest:${id}`,
    USER_CART: (id: string) => `cart:user:${id}`,
  },
  hGetAll: jest.fn().mockImplementation((key: string) => mockRedisData[key] ?? {}),
  hGet: jest.fn(),
  hSet: jest.fn(),
  hDel: jest.fn(),
  del: jest.fn(),
  expire: jest.fn(),
};

describe('CartService', () => {
  let service: CartService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CartService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: RedisService, useValue: mockRedis },
      ],
    }).compile();

    service = module.get<CartService>(CartService);
    jest.clearAllMocks();
  });

  // ── Guest Cart ────────────────────────────────────────────────────────────

  describe('getGuestCart', () => {
    it('returns empty array for new session', async () => {
      mockRedis.hGetAll.mockResolvedValue({});
      const result = await service.getGuestCart('new-session');
      expect(result).toEqual([]);
    });
  });

  describe('addToGuestCart', () => {
    it('adds item to Redis hash', async () => {
      mockPrisma.product.findUnique.mockResolvedValue(mockProduct);
      mockRedis.hGet.mockResolvedValue(null);
      mockRedis.hSet.mockResolvedValue(1);
      mockRedis.expire.mockResolvedValue(1);

      await service.addToGuestCart('session-1', {
        productId: 'prod-1',
        variantId: 'var-1',
        quantity: 2,
      });

      expect(mockRedis.hSet).toHaveBeenCalledOnce();
      expect(mockRedis.expire).toHaveBeenCalledWith(
        'cart:guest:session-1',
        30 * 24 * 60 * 60,
      );
    });

    it('increments quantity for existing item', async () => {
      mockPrisma.product.findUnique.mockResolvedValue(mockProduct);
      mockRedis.hGet.mockResolvedValue(
        JSON.stringify({ productId: 'prod-1', variantId: 'var-1', quantity: 1 }),
      );
      mockRedis.hSet.mockResolvedValue(1);
      mockRedis.expire.mockResolvedValue(1);

      await service.addToGuestCart('session-1', {
        productId: 'prod-1',
        variantId: 'var-1',
        quantity: 2,
      });

      const setCall = mockRedis.hSet.mock.calls[0];
      const item = JSON.parse(setCall[2]);
      expect(item.quantity).toBe(3); // 1 + 2
    });

    it('throws BadRequestException for inactive product', async () => {
      mockPrisma.product.findUnique.mockResolvedValue({
        ...mockProduct,
        status: 'ARCHIVED',
      });

      await expect(
        service.addToGuestCart('session-1', { productId: 'prod-1', quantity: 1 }),
      ).rejects.toThrow(BadRequestException);
    });

    it('throws BadRequestException when insufficient stock', async () => {
      mockPrisma.product.findUnique.mockResolvedValue({
        ...mockProduct,
        variants: [{ id: 'var-1', inventory: { quantity: 2, reservedQuantity: 2 } }],
      });

      await expect(
        service.addToGuestCart('session-1', {
          productId: 'prod-1',
          variantId: 'var-1',
          quantity: 5,
        }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  // ── User Cart ─────────────────────────────────────────────────────────────

  describe('addToUserCart', () => {
    it('creates new cart item if none exists', async () => {
      mockPrisma.product.findUnique.mockResolvedValue(mockProduct);
      mockPrisma.cartItem.findFirst.mockResolvedValue(null);
      mockPrisma.cartItem.create.mockResolvedValue({
        id: 'ci-1',
        productId: 'prod-1',
        variantId: 'var-1',
        quantity: 2,
        userId: 'user-1',
      });

      const result = await service.addToUserCart('user-1', {
        productId: 'prod-1',
        variantId: 'var-1',
        quantity: 2,
      });

      expect(mockPrisma.cartItem.create).toHaveBeenCalledOnce();
      expect(result.quantity).toBe(2);
    });

    it('increments quantity if item exists', async () => {
      mockPrisma.product.findUnique.mockResolvedValue(mockProduct);
      mockPrisma.cartItem.findFirst.mockResolvedValue({
        id: 'ci-1',
        quantity: 1,
        productId: 'prod-1',
        variantId: 'var-1',
      });
      mockPrisma.cartItem.update.mockResolvedValue({
        id: 'ci-1', quantity: 3, productId: 'prod-1',
      });

      await service.addToUserCart('user-1', {
        productId: 'prod-1',
        variantId: 'var-1',
        quantity: 2,
      });

      expect(mockPrisma.cartItem.update).toHaveBeenCalledWith({
        where: { id: 'ci-1' },
        data: { quantity: { increment: 2 } },
      });
    });
  });

  describe('removeUserCartItem', () => {
    it('removes item when it exists', async () => {
      mockPrisma.cartItem.findFirst.mockResolvedValue({ id: 'ci-1', userId: 'user-1' });
      mockPrisma.cartItem.delete.mockResolvedValue({ id: 'ci-1' });

      await expect(service.removeUserCartItem('user-1', 'ci-1')).resolves.not.toThrow();
    });

    it('throws NotFoundException for non-existent item', async () => {
      mockPrisma.cartItem.findFirst.mockResolvedValue(null);

      await expect(service.removeUserCartItem('user-1', 'ci-ghost')).rejects.toThrow(NotFoundException);
    });
  });

  // ── Merge ─────────────────────────────────────────────────────────────────

  describe('mergeGuestCart', () => {
    it('merges guest items into user cart and clears guest cart', async () => {
      const guestItems = {
        'prod-1': JSON.stringify({ productId: 'prod-1', quantity: 2, addedAt: new Date().toISOString() }),
      };
      mockRedis.hGetAll.mockResolvedValue(guestItems);
      mockPrisma.product.findUnique.mockResolvedValue(mockProduct);
      mockPrisma.cartItem.findFirst.mockResolvedValue(null);
      mockPrisma.cartItem.create.mockResolvedValue({ id: 'ci-1' });
      mockRedis.del.mockResolvedValue(1);

      await service.mergeGuestCart('user-1', 'session-1');

      expect(mockPrisma.cartItem.create).toHaveBeenCalledOnce();
      expect(mockRedis.del).toHaveBeenCalledWith('cart:guest:session-1');
    });

    it('does nothing if guest cart is empty', async () => {
      mockRedis.hGetAll.mockResolvedValue({});

      await service.mergeGuestCart('user-1', 'empty-session');

      expect(mockPrisma.cartItem.create).not.toHaveBeenCalled();
    });
  });
});
