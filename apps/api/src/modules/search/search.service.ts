import { Injectable } from '@nestjs/common';
import { PrismaService } from '@/database/prisma.service';
import { RedisService } from '@/redis/redis.service';
import { buildPaginatedResponse, getPaginationParams } from '@/common/utils';
import * as crypto from 'crypto';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsNumber, IsOptional, IsString, IsUUID, Min } from 'class-validator';
import { Type } from 'class-transformer';
import { PaginationDto } from '@/common/dto/pagination.dto';

export class SearchQueryDto extends PaginationDto {
  @ApiPropertyOptional() @IsOptional() @IsString() q?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() categoryId?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() sellerId?: string;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsNumber() @Min(0) minPrice?: number;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsNumber() @Min(0) maxPrice?: number;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsNumber() @Min(1) minRating?: number;
  @ApiPropertyOptional() @IsOptional() @Type(() => Boolean) @IsBoolean() inStock?: boolean;
  @ApiPropertyOptional({
    enum: ['newest', 'price_asc', 'price_desc', 'popular', 'rating'],
  })
  @IsOptional() @IsString() sort?: string;
}

const SEARCH_CACHE_TTL = 60; // 1 minute

@Injectable()
export class SearchService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  async search(query: SearchQueryDto) {
    const cacheKey = RedisService.KEYS.SEARCH_CACHE(
      crypto.createHash('md5').update(JSON.stringify(query)).digest('hex'),
    );

    const cached = await this.redis.getJson(cacheKey);
    if (cached) return cached;

    const { skip, take } = getPaginationParams(query);

    const where = this.buildWhereClause(query);
    const orderBy = this.buildOrderBy(query.sort);

    const [items, total] = await this.prisma.$transaction([
      this.prisma.product.findMany({
        where,
        skip,
        take,
        orderBy,
        select: {
          id: true,
          name: true,
          slug: true,
          shortDescription: true,
          basePrice: true,
          compareAtPrice: true,
          avgRating: true,
          reviewCount: true,
          soldCount: true,
          images: { where: { isPrimary: true }, take: 1, select: { url: true, altText: true } },
          seller: { select: { storeName: true, storeSlug: true } },
          category: { select: { name: true, slug: true } },
          variants: {
            where: { isActive: true },
            select: { inventory: { select: { quantity: true } } },
          },
        },
      }),
      this.prisma.product.count({ where }),
    ]);

    const result = buildPaginatedResponse(items, total, query);
    await this.redis.setJson(cacheKey, result, SEARCH_CACHE_TTL);

    return result;
  }

  async getSuggestions(q: string): Promise<string[]> {
    if (!q || q.length < 2) return [];

    const products = await this.prisma.product.findMany({
      where: {
        status: 'ACTIVE',
        name: { contains: q, mode: 'insensitive' },
      },
      select: { name: true },
      take: 8,
      orderBy: { soldCount: 'desc' },
    });

    return [...new Set(products.map((p) => p.name))];
  }

  async getAvailableFilters(categoryId?: string) {
    const where: Record<string, unknown> = { status: 'ACTIVE' };
    if (categoryId) where.categoryId = categoryId;

    const [priceRange, categories] = await Promise.all([
      this.prisma.product.aggregate({
        where,
        _min: { basePrice: true },
        _max: { basePrice: true },
      }),
      this.prisma.category.findMany({
        where: { isActive: true },
        select: {
          id: true,
          name: true,
          slug: true,
          _count: { select: { products: { where: { status: 'ACTIVE' } } } },
        },
        orderBy: { sortOrder: 'asc' },
      }),
    ]);

    return {
      priceRange: {
        min: Number(priceRange._min.basePrice ?? 0),
        max: Number(priceRange._max.basePrice ?? 1000),
      },
      categories: categories.filter((c) => c._count.products > 0),
      sortOptions: [
        { value: 'newest', label: 'Newest' },
        { value: 'price_asc', label: 'Price: Low to High' },
        { value: 'price_desc', label: 'Price: High to Low' },
        { value: 'popular', label: 'Most Popular' },
        { value: 'rating', label: 'Highest Rated' },
      ],
    };
  }

  private buildWhereClause(query: SearchQueryDto) {
    const where: Record<string, unknown> = { status: 'ACTIVE' };

    if (query.q) {
      where.OR = [
        { name: { contains: query.q, mode: 'insensitive' } },
        { description: { contains: query.q, mode: 'insensitive' } },
        { shortDescription: { contains: query.q, mode: 'insensitive' } },
        { tags: { has: query.q.toLowerCase() } },
      ];
    }

    if (query.categoryId) where.categoryId = query.categoryId;
    if (query.sellerId) where.sellerId = query.sellerId;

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
          inventory: {
            quantity: { gt: 0 },
          },
        },
      };
    }

    return where;
  }

  private buildOrderBy(sort?: string) {
    switch (sort) {
      case 'price_asc': return { basePrice: 'asc' as const };
      case 'price_desc': return { basePrice: 'desc' as const };
      case 'popular': return { soldCount: 'desc' as const };
      case 'rating': return { avgRating: 'desc' as const };
      default: return { createdAt: 'desc' as const };
    }
  }
}
