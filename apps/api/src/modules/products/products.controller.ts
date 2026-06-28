import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiConsumes,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '@/common/guards';
import { CurrentUser, Public, SellerOnly, AdminOnly } from '@/common/decorators';
import { User } from '@prisma/client';
import { ProductsService } from './products.service';
import { CreateProductDto } from './dto/create-product.dto';
import { UpdateProductDto, ProductQueryDto } from './dto/update-product.dto';
import { CreateVariantDto } from './variants/dto/create-variant.dto';

@ApiTags('Products')
@UseGuards(JwtAuthGuard)
@Controller('products')
export class ProductsController {
  constructor(private readonly productsService: ProductsService) {}

  // ── Public endpoints ──────────────────────────────────────────────────────

  @Get()
  @Public()
  @ApiOperation({ summary: 'List products with filtering and pagination' })
  findAll(@Query() query: ProductQueryDto) {
    return this.productsService.findAll(query);
  }

  @Get('categories')
  @Public()
  @ApiOperation({ summary: 'Get category tree' })
  getCategories() {
    return this.productsService.getCategories();
  }

  @Get(':slug')
  @Public()
  @ApiOperation({ summary: 'Get product by slug' })
  findBySlug(@Param('slug') slug: string) {
    return this.productsService.findBySlug(slug);
  }

  // ── Seller endpoints ──────────────────────────────────────────────────────

  @Post()
  @SellerOnly()
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Create product (Seller)' })
  create(@CurrentUser() user: User, @Body() dto: CreateProductDto) {
    return this.productsService.create(user, dto);
  }

  @Patch(':id')
  @SellerOnly()
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Update product (Seller/Admin)' })
  update(
    @CurrentUser() user: User,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateProductDto,
  ) {
    return this.productsService.update(user, id, dto);
  }

  @Delete(':id')
  @SellerOnly()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Soft-delete product (Seller/Admin)' })
  delete(@CurrentUser() user: User, @Param('id', ParseUUIDPipe) id: string) {
    return this.productsService.softDelete(user, id);
  }

  @Post(':id/images')
  @SellerOnly()
  @ApiBearerAuth()
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FilesInterceptor('images', 8, { limits: { fileSize: 10 * 1024 * 1024 } }))
  @ApiOperation({ summary: 'Upload product images (max 8)' })
  uploadImages(
    @CurrentUser() user: User,
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFiles() files: Express.Multer.File[],
  ) {
    return this.productsService.uploadImages(user, id, files);
  }

  @Delete(':id/images/:imageId')
  @SellerOnly()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiBearerAuth()
  deleteImage(
    @CurrentUser() user: User,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('imageId', ParseUUIDPipe) imageId: string,
  ) {
    return this.productsService.deleteImage(user, id, imageId);
  }

  @Post(':id/variants')
  @SellerOnly()
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Add product variant with initial inventory' })
  addVariant(
    @CurrentUser() user: User,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateVariantDto,
  ) {
    return this.productsService.addVariant(user, id, dto);
  }

  @Patch(':id/variants/:variantId')
  @SellerOnly()
  @ApiBearerAuth()
  updateVariant(
    @CurrentUser() user: User,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('variantId', ParseUUIDPipe) variantId: string,
    @Body() dto: Partial<CreateVariantDto>,
  ) {
    return this.productsService.updateVariant(user, id, variantId, dto);
  }

  // ── Admin endpoints ───────────────────────────────────────────────────────

  @Patch(':id/approve')
  @AdminOnly()
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Approve product (Admin)' })
  approveProduct(
    @CurrentUser() user: User,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.productsService.approveProduct(id, user.id);
  }

  @Patch(':id/reject')
  @AdminOnly()
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Reject product with reason (Admin)' })
  rejectProduct(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: { reason: string },
  ) {
    return this.productsService.rejectProduct(id, body.reason);
  }
}
