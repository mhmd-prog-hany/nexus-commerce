import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiHeader,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '@/common/guards';
import { CurrentUser, Public } from '@/common/decorators';
import { User } from '@prisma/client';
import { CartService } from './cart.service';
import {
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Min,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

class AddToCartDto {
  @ApiProperty()
  @IsUUID()
  productId: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  variantId?: string;

  @ApiProperty({ default: 1 })
  @IsInt()
  @Min(1)
  @Type(() => Number)
  quantity: number;
}

class UpdateCartItemDto {
  @ApiProperty({ minimum: 0 })
  @IsInt()
  @Min(0)
  @Type(() => Number)
  quantity: number;
}

class MergeCartDto {
  @ApiProperty({ description: 'Guest session ID to merge from' })
  @IsString()
  sessionId: string;
}

@ApiTags('Cart')
@UseGuards(JwtAuthGuard)
@Controller('cart')
export class CartController {
  constructor(private readonly cartService: CartService) {}

  @Get()
  @Public()
  @ApiOperation({ summary: 'Get cart (guest via X-Session-Id, or authenticated)' })
  @ApiHeader({ name: 'X-Session-Id', required: false })
  getCart(
    @CurrentUser() user: User | undefined,
    @Headers('x-session-id') sessionId?: string,
  ) {
    if (user) return this.cartService.getUserCart(user.id);
    if (sessionId) return this.cartService.getGuestCart(sessionId);
    return { items: [], subtotal: 0, itemCount: 0 };
  }

  @Post('items')
  @Public()
  @ApiOperation({ summary: 'Add item to cart' })
  @ApiHeader({ name: 'X-Session-Id', required: false })
  addItem(
    @Body() dto: AddToCartDto,
    @CurrentUser() user: User | undefined,
    @Headers('x-session-id') sessionId?: string,
  ) {
    if (user) return this.cartService.addToUserCart(user.id, dto);
    if (sessionId) return this.cartService.addToGuestCart(sessionId, dto);
    return { message: 'No session' };
  }

  @Patch('items/:id')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Update cart item quantity' })
  updateItem(
    @CurrentUser() user: User,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCartItemDto,
  ) {
    return this.cartService.updateUserCartItem(user.id, id, dto.quantity);
  }

  @Delete('items/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiBearerAuth()
  removeItem(
    @CurrentUser() user: User,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.cartService.removeUserCartItem(user.id, id);
  }

  @Delete()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Clear entire cart' })
  clearCart(
    @CurrentUser() user: User,
    @Headers('x-session-id') sessionId?: string,
  ) {
    if (user) return this.cartService.clearUserCart(user.id);
    if (sessionId) return this.cartService.clearGuestCart(sessionId);
  }

  @Post('merge')
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Merge guest cart after login' })
  mergeCart(@CurrentUser() user: User, @Body() dto: MergeCartDto) {
    return this.cartService.mergeGuestCart(user.id, dto.sessionId);
  }
}
