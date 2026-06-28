import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { IsNumber, IsOptional, IsString, Min } from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { JwtAuthGuard } from '@/common/guards';
import { CurrentUser } from '@/common/decorators';
import { User } from '@prisma/client';
import { CheckoutService, InitiateCheckoutDto } from './checkout.service';
import { Module } from '@nestjs/common';
import { CartModule } from '../cart/cart.module';
import { OrdersModule } from '../orders/orders.module';
import { PaymentsModule } from '../payments/payments.module';

class ApplyCouponDto {
  @ApiProperty()
  @IsString()
  code: string;

  @ApiProperty()
  @IsNumber()
  @Min(0)
  @Type(() => Number)
  subtotal: number;
}

@ApiTags('Checkout')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('checkout')
export class CheckoutController {
  constructor(private readonly checkoutService: CheckoutService) {}

  @Post('validate')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Validate cart and get price breakdown' })
  validate(
    @CurrentUser() user: User,
    @Query('couponCode') couponCode?: string,
  ) {
    return this.checkoutService.validateCart(user.id, couponCode);
  }

  @Post('session')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Initiate checkout — creates order + Stripe session' })
  initiate(@CurrentUser() user: User, @Body() dto: InitiateCheckoutDto) {
    return this.checkoutService.initiateCheckout(user.id, dto);
  }

  @Post('coupon/apply')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Validate and preview coupon discount' })
  applyCoupon(@CurrentUser() user: User, @Body() dto: ApplyCouponDto) {
    return this.checkoutService.applyCoupon(dto.code, user.id, dto.subtotal);
  }
}

@Module({
  imports: [CartModule, OrdersModule, PaymentsModule],
  controllers: [CheckoutController],
  providers: [CheckoutService],
  exports: [CheckoutService],
})
export class CheckoutModule {}
