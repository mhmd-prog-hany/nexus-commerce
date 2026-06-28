import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { v2 as cloudinary } from 'cloudinary';
import { ProductStatus, UserRole } from '@nexus/shared-types';
import { PrismaService } from '@/database/prisma.service';
import {
  buildPaginatedResponse,
  getPaginationParams,
  slugify,
  uniqueSlug,
} from '@/common/utils';
import { CreateProductDto } from './dto/create-product.dto';
import { UpdateProductDto } from './dto/update-product.dto';
import { ProductQueryDto } from './dto/product-query.dto';
import { CreateVariantDto } from './variants/dto/create-variant.dto';
import { User } from '@prisma/client';

@Injectable()
export class ProductsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {
    cloudinary.config({
      cloud_name: config.get('cloudinary.cloudName'),
      api_key: config.get('cloudinary.apiKey'),
      api_secret: config.get('cloudinary.apiSecret'),
    });
  }

  // ── List Products (public, filterable) ───────────────────────────────────

  async findAll(query: ProductQueryDto) {
    const { skip, take } = getPaginationParams(query);

    const where: Record<string, unknown> = {
      status: ProductStatus.ACTIVE,
    };

    if (query.categoryId) where.categoryId = query.categoryId;
    if (query.sellerId) where.sellerId = query.sellerId;
    if (query.q) {
      where.OR = [
        { name: { contains: query.q, mode: 'insensitive' } },
        { description: { contains: query.q, mode: 'insensitive' } },
        { tags: { has: query.q.toLowerCase() } },
      ];
    }
    if (query.minPrice !== undefined || query.maxPrice !== undefined) {
      where.basePrice = {
        ...(query.minPrice !== undefined ? { gte: query.minPrice } : {}),
        ...(query.maxPrice !== undefined ? { lte: query.maxPrice } : {}),
      };
    }
    if (query.minRating !== undefined) {
      where.avgRating = { gte: query.minRating };
    }
    if (query.inStock) {
      where.variants = {
        some: {
          isActive: true,
          inventory: { quantity: { gt: 0 } },
        },
      };
    }

    const orderBy = this.buildOrderBy(query.sort);

    const [items, total] = await this.prisma.$transaction([
      this.prisma.product.findMany({
        where,
        skip,
        take,
        orderBy,
        select: this.productListSelect(),
      }),
      this.prisma.product.count({ where }),
    ]);

    return buildPaginatedResponse(items, total, query);
  }

  // ── Get Single Product ────────────────────────────────────────────────────

  async findBySlug(slug: string) {
    const product = await this.prisma.product.findUnique({
      where: { slug },
      include: {
        images: { orderBy: { position: 'asc' } },
        variants: {
          where: { isActive: true },
          include: { inventory: true },
          orderBy: { position: 'asc' },
        },
        category: { select: { id: true, name: true, slug: true } },
        seller: {
          select: {
            id: true,
            storeName: true,
            storeSlug: true,
            logoUrl: true,
          },
        },
        _count: { select: { reviews: true } },
      },
    });

    if (!product || product.status !== ProductStatus.ACTIVE) {
      throw new NotFoundException('Product not found');
    }

    // Increment view count (fire-and-forget)
    void this.prisma.product.update({
      where: { id: product.id },
      data: { viewCount: { increment: 1 } },
    });

    return product;
  }

  async findById(id: string) {
    return this.prisma.product.findUnique({
      where: { id },
      include: {
        images: { orderBy: { position: 'asc' } },
        variants: {
          include: { inventory: true },
          orderBy: { position: 'asc' },
        },
      },
    });
  }

  // ── Seller: Create Product ────────────────────────────────────────────────

  async create(user: User, dto: CreateProductDto) {
    const seller = await this.prisma.seller.findUnique({
      where: { userId: user.id },
    });
    if (!seller) {
      throw new ForbiddenException('You must have a seller account to list products');
    }
    if (seller.status !== 'APPROVED') {
      throw new ForbiddenException('Your seller account must be approved before listing products');
    }

    let slug = slugify(dto.name);
    const existing = await this.prisma.product.findUnique({ where: { slug } });
    if (existing) slug = uniqueSlug(dto.name);

    return this.prisma.product.create({
      data: {
        sellerId: seller.id,
        name: dto.name,
        slug,
        description: dto.description,
        shortDescription: dto.shortDescription,
        basePrice: dto.basePrice,
        compareAtPrice: dto.compareAtPrice,
        categoryId: dto.categoryId,
        tags: dto.tags ?? [],
        status: ProductStatus.PENDING_REVIEW,
        weight: dto.weight,
        dimensions: dto.dimensions,
      },
      include: {
        images: true,
        variants: { include: { inventory: true } },
      },
    });
  }

  // ── Seller: Update Product ────────────────────────────────────────────────

  async update(user: User, id: string, dto: UpdateProductDto) {
    const product = await this.assertOwnership(user, id);

    return this.prisma.product.update({
      where: { id },
      data: {
        ...dto,
        // Changing key fields requires re-review
        ...(dto.name || dto.description
          ? { status: ProductStatus.PENDING_REVIEW }
          : {}),
      },
    });
  }

  // ── Seller: Soft Delete ───────────────────────────────────────────────────

  async softDelete(user: User, id: string): Promise<void> {
    await this.assertOwnership(user, id);
    // Prisma middleware converts this to isDeleted: true
    await this.prisma.product.delete({ where: { id } });
  }

  // ── Product Images ────────────────────────────────────────────────────────

  async uploadImages(
    user: User,
    productId: string,
    files: Express.Multer.File[],
  ) {
    await this.assertOwnership(user, productId);

    const uploads = await Promise.all(
      files.map(async (file, index) => {
        const b64 = `data:${file.mimetype};base64,${file.buffer.toString('base64')}`;
        return cloudinary.uploader.upload(b64, {
          folder: `nexus/products/${productId}`,
          transformation: [
            { width: 1200, height: 1200, crop: 'limit' },
            { quality: 'auto', fetch_format: 'auto' },
          ],
        });
      }),
    );

    // Determine primary image position
    const existingCount = await this.prisma.productImage.count({
      where: { productId },
    });

    const images = await this.prisma.$transaction(
      uploads.map((result, index) =>
        this.prisma.productImage.create({
          data: {
            productId,
            url: result.secure_url,
            publicId: result.public_id,
            position: existingCount + index,
            isPrimary: existingCount === 0 && index === 0,
          },
        }),
      ),
    );

    return images;
  }

  async deleteImage(user: User, productId: string, imageId: string): Promise<void> {
    await this.assertOwnership(user, productId);

    const image = await this.prisma.productImage.findFirst({
      where: { id: imageId, productId },
    });
    if (!image) throw new NotFoundException('Image not found');

    await cloudinary.uploader.destroy(image.publicId);
    await this.prisma.productImage.delete({ where: { id: imageId } });
  }

  // ── Variants ──────────────────────────────────────────────────────────────

  async addVariant(user: User, productId: string, dto: CreateVariantDto) {
    await this.assertOwnership(user, productId);

    // Check SKU uniqueness
    const skuExists = await this.prisma.productVariant.findUnique({
      where: { sku: dto.sku },
    });
    if (skuExists) throw new BadRequestException('SKU already exists');

    return this.prisma.productVariant.create({
      data: {
        productId,
        sku: dto.sku,
        attributes: dto.attributes,
        priceDelta: dto.priceDelta ?? 0,
        imageUrl: dto.imageUrl,
        position: dto.position ?? 0,
        inventory: {
          create: {
            quantity: dto.initialStock ?? 0,
            lowStockThreshold: dto.lowStockThreshold ?? 5,
          },
        },
      },
      include: { inventory: true },
    });
  }

  async updateVariant(
    user: User,
    productId: string,
    variantId: string,
    dto: Partial<CreateVariantDto>,
  ) {
    await this.assertOwnership(user, productId);
    return this.prisma.productVariant.update({
      where: { id: variantId },
      data: { ...dto },
    });
  }

  // ── Categories ────────────────────────────────────────────────────────────

  async getCategories() {
    return this.prisma.category.findMany({
      where: { isActive: true, parentId: null },
      include: {
        children: {
          where: { isActive: true },
          orderBy: { sortOrder: 'asc' },
        },
      },
      orderBy: { sortOrder: 'asc' },
    });
  }

  // ── Admin: Approve/Reject Product ────────────────────────────────────────

  async approveProduct(id: string, adminId: string) {
    return this.prisma.product.update({
      where: { id },
      data: {
        status: ProductStatus.ACTIVE,
        approvedAt: new Date(),
      },
    });
  }

  async rejectProduct(id: string, reason: string) {
    return this.prisma.product.update({
      where: { id },
      data: {
        status: ProductStatus.REJECTED,
        rejectedReason: reason,
      },
    });
  }

  // ── Helpers ───────────────────────────────────────────────────────────────

  private async assertOwnership(user: User, productId: string) {
    const product = await this.prisma.product.findUnique({
      where: { id: productId },
      include: { seller: { select: { userId: true } } },
    });
    if (!product) throw new NotFoundException('Product not found');

    const isOwner = product.seller.userId === user.id;
    const isAdmin = user.role === UserRole.ADMIN;
    if (!isOwner && !isAdmin) {
      throw new ForbiddenException('You do not own this product');
    }
    return product;
  }

  private buildOrderBy(sort?: string) {
    switch (sort) {
      case 'price_asc':
        return { basePrice: 'asc' as const };
      case 'price_desc':
        return { basePrice: 'desc' as const };
      case 'popular':
        return { soldCount: 'desc' as const };
      case 'rating':
        return { avgRating: 'desc' as const };
      case 'newest':
      default:
        return { createdAt: 'desc' as const };
    }
  }

  private productListSelect() {
    return {
      id: true,
      name: true,
      slug: true,
      shortDescription: true,
      basePrice: true,
      compareAtPrice: true,
      avgRating: true,
      reviewCount: true,
      soldCount: true,
      status: true,
      images: {
        where: { isPrimary: true },
        take: 1,
        select: { url: true, altText: true },
      },
      seller: {
        select: { storeName: true, storeSlug: true },
      },
      category: {
        select: { name: true, slug: true },
      },
    };
  }
}
