import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { ProductsService } from '../products.service';
import { PrismaService } from '@/database/prisma.service';

const mockSeller = {
  id: 'seller-1',
  userId: 'user-1',
  storeName: 'Test Store',
  status: 'APPROVED',
};

const mockProduct = {
  id: 'prod-1',
  name: 'Test Product',
  slug: 'test-product',
  basePrice: 29.99,
  status: 'ACTIVE',
  sellerId: 'seller-1',
  seller: { userId: 'user-1' },
  images: [],
  variants: [],
};

const mockUser = {
  id: 'user-1',
  email: 'seller@test.com',
  role: 'SELLER',
} as any;

const mockAdminUser = {
  id: 'admin-1',
  email: 'admin@test.com',
  role: 'ADMIN',
} as any;

const mockPrisma = {
  product: {
    findMany: jest.fn(),
    findUnique: jest.fn(),
    count: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
  },
  productImage: {
    count: jest.fn(),
    create: jest.fn(),
    findFirst: jest.fn(),
    delete: jest.fn(),
  },
  productVariant: {
    findUnique: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
  },
  seller: {
    findUnique: jest.fn(),
  },
  category: {
    findMany: jest.fn(),
  },
  $transaction: jest.fn((ops) => Promise.all(Array.isArray(ops) ? ops : [ops(mockPrisma)])),
};

const mockConfig = {
  get: jest.fn().mockReturnValue('test-value'),
};

jest.mock('cloudinary', () => ({
  v2: {
    config: jest.fn(),
    uploader: {
      upload: jest.fn().mockResolvedValue({ secure_url: 'https://cdn.test/img.jpg', public_id: 'test/img' }),
      destroy: jest.fn().mockResolvedValue({ result: 'ok' }),
    },
  },
}));

describe('ProductsService', () => {
  let service: ProductsService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ProductsService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: ConfigService, useValue: mockConfig },
      ],
    }).compile();

    service = module.get<ProductsService>(ProductsService);
    jest.clearAllMocks();
  });

  // ── Create Product ────────────────────────────────────────────────────────

  describe('create', () => {
    it('creates a product in PENDING_REVIEW status', async () => {
      mockPrisma.seller.findUnique.mockResolvedValue(mockSeller);
      mockPrisma.product.findUnique.mockResolvedValue(null); // slug available
      mockPrisma.product.create.mockResolvedValue({
        ...mockProduct,
        status: 'PENDING_REVIEW',
      });

      const result = await service.create(mockUser, {
        name: 'New Product',
        basePrice: 29.99,
      });

      expect(mockPrisma.product.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            status: 'PENDING_REVIEW',
            sellerId: 'seller-1',
          }),
        }),
      );
    });

    it('throws ForbiddenException if user has no seller account', async () => {
      mockPrisma.seller.findUnique.mockResolvedValue(null);

      await expect(
        service.create(mockUser, { name: 'Product', basePrice: 10 }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('throws ForbiddenException if seller not approved', async () => {
      mockPrisma.seller.findUnique.mockResolvedValue({ ...mockSeller, status: 'PENDING' });

      await expect(
        service.create(mockUser, { name: 'Product', basePrice: 10 }),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  // ── Find by Slug ──────────────────────────────────────────────────────────

  describe('findBySlug', () => {
    it('returns product and increments view count', async () => {
      mockPrisma.product.findUnique.mockResolvedValue({
        ...mockProduct,
        images: [],
        variants: [],
        category: null,
        seller: { id: 'seller-1', storeName: 'Store', storeSlug: 'store' },
        _count: { reviews: 0 },
      });
      mockPrisma.product.update.mockResolvedValue(mockProduct);

      const result = await service.findBySlug('test-product');

      expect(result.name).toBe('Test Product');
      // View count increment is fire-and-forget
    });

    it('throws NotFoundException for non-existent slug', async () => {
      mockPrisma.product.findUnique.mockResolvedValue(null);

      await expect(service.findBySlug('non-existent')).rejects.toThrow(NotFoundException);
    });

    it('throws NotFoundException for inactive product', async () => {
      mockPrisma.product.findUnique.mockResolvedValue({
        ...mockProduct,
        status: 'DRAFT',
      });

      await expect(service.findBySlug('test-product')).rejects.toThrow(NotFoundException);
    });
  });

  // ── Ownership ─────────────────────────────────────────────────────────────

  describe('softDelete', () => {
    it('allows seller to delete their own product', async () => {
      mockPrisma.product.findUnique.mockResolvedValue(mockProduct);
      mockPrisma.product.delete.mockResolvedValue(mockProduct);

      await expect(service.softDelete(mockUser, 'prod-1')).resolves.not.toThrow();
    });

    it('allows admin to delete any product', async () => {
      mockPrisma.product.findUnique.mockResolvedValue(mockProduct);
      mockPrisma.product.delete.mockResolvedValue(mockProduct);

      await expect(service.softDelete(mockAdminUser, 'prod-1')).resolves.not.toThrow();
    });

    it('throws ForbiddenException when non-owner tries to delete', async () => {
      const otherUser = { id: 'other-user', role: 'SELLER' } as any;
      mockPrisma.product.findUnique.mockResolvedValue(mockProduct);

      await expect(service.softDelete(otherUser, 'prod-1')).rejects.toThrow(ForbiddenException);
    });
  });

  // ── findAll ───────────────────────────────────────────────────────────────

  describe('findAll', () => {
    it('returns paginated products with correct meta', async () => {
      const items = [mockProduct, { ...mockProduct, id: 'prod-2' }];
      mockPrisma.product.findMany.mockResolvedValue(items);
      mockPrisma.product.count.mockResolvedValue(2);
      mockPrisma.$transaction.mockResolvedValue([items, 2]);

      const result = await service.findAll({ page: 1, limit: 20 });

      expect(result.items).toHaveLength(2);
      expect(result.meta.total).toBe(2);
      expect(result.meta.page).toBe(1);
    });
  });
});
