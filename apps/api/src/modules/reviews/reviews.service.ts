import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '@/database/prisma.service';
import {
  buildPaginatedResponse,
  getPaginationParams,
} from '@/common/utils';
import { PaginationDto } from '@/common/dto/pagination.dto';

export interface CreateReviewDto {
  rating: number;
  title?: string;
  body?: string;
  orderItemId?: string;
}

@Injectable()
export class ReviewsService {
  constructor(private readonly prisma: PrismaService) {}

  async getProductReviews(productId: string, pagination: PaginationDto) {
    const { skip, take } = getPaginationParams(pagination);

    const [items, total] = await this.prisma.$transaction([
      this.prisma.review.findMany({
        where: { productId, isApproved: true },
        skip,
        take,
        orderBy: { createdAt: 'desc' },
        include: {
          user: {
            select: { firstName: true, lastName: true, avatarUrl: true },
          },
          images: true,
        },
      }),
      this.prisma.review.count({ where: { productId, isApproved: true } }),
    ]);

    // Rating distribution
    const distribution = await this.prisma.review.groupBy({
      by: ['rating'],
      where: { productId, isApproved: true },
      _count: true,
    });

    return {
      ...buildPaginatedResponse(items, total, pagination),
      distribution: distribution.reduce(
        (acc, r) => ({ ...acc, [r.rating]: r._count }),
        {} as Record<number, number>,
      ),
    };
  }

  async createReview(
    userId: string,
    productId: string,
    dto: CreateReviewDto,
  ) {
    // Check product exists
    const product = await this.prisma.product.findUnique({
      where: { id: productId },
    });
    if (!product) throw new NotFoundException('Product not found');

    // Check for duplicate
    const existing = await this.prisma.review.findFirst({
      where: { productId, userId },
    });
    if (existing) {
      throw new BadRequestException('You have already reviewed this product');
    }

    // Verify purchase if orderItemId provided
    let isVerifiedPurchase = false;
    if (dto.orderItemId) {
      const orderItem = await this.prisma.orderItem.findFirst({
        where: {
          id: dto.orderItemId,
          productId,
          order: { userId, status: 'DELIVERED' },
          isReviewed: false,
        },
      });
      if (!orderItem) {
        throw new BadRequestException(
          'Order item not found or not eligible for review',
        );
      }
      isVerifiedPurchase = true;

      // Mark as reviewed
      await this.prisma.orderItem.update({
        where: { id: dto.orderItemId },
        data: { isReviewed: true },
      });
    }

    const review = await this.prisma.review.create({
      data: {
        productId,
        userId,
        orderItemId: dto.orderItemId,
        rating: dto.rating,
        title: dto.title,
        body: dto.body,
        isVerifiedPurchase,
      },
    });

    // Update product aggregate rating
    await this.recalculateRating(productId);

    return review;
  }

  async updateReview(
    userId: string,
    reviewId: string,
    dto: Partial<CreateReviewDto>,
  ) {
    const review = await this.prisma.review.findUnique({ where: { id: reviewId } });
    if (!review) throw new NotFoundException('Review not found');
    if (review.userId !== userId) throw new ForbiddenException('Not your review');

    const updated = await this.prisma.review.update({
      where: { id: reviewId },
      data: {
        rating: dto.rating,
        title: dto.title,
        body: dto.body,
      },
    });

    if (dto.rating) await this.recalculateRating(review.productId);
    return updated;
  }

  async deleteReview(userId: string, reviewId: string): Promise<void> {
    const review = await this.prisma.review.findUnique({ where: { id: reviewId } });
    if (!review) throw new NotFoundException('Review not found');
    if (review.userId !== userId) throw new ForbiddenException('Not your review');

    await this.prisma.review.delete({ where: { id: reviewId } });
    await this.recalculateRating(review.productId);
  }

  private async recalculateRating(productId: string): Promise<void> {
    const result = await this.prisma.review.aggregate({
      where: { productId, isApproved: true },
      _avg: { rating: true },
      _count: true,
    });

    await this.prisma.product.update({
      where: { id: productId },
      data: {
        avgRating: result._avg.rating ?? 0,
        reviewCount: result._count,
      },
    });
  }
}
