import { PrismaClient, UserRole } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  console.log('Seeding database...');

  // ── Categories ────────────────────────────────────────────────────────────
  const electronics = await prisma.category.upsert({
    where: { slug: 'electronics' },
    update: {},
    create: { name: 'Electronics', slug: 'electronics', sortOrder: 1 },
  });
  await prisma.category.upsert({
    where: { slug: 'smartphones' },
    update: {},
    create: { name: 'Smartphones', slug: 'smartphones', parentId: electronics.id, sortOrder: 1 },
  });
  await prisma.category.upsert({
    where: { slug: 'laptops' },
    update: {},
    create: { name: 'Laptops', slug: 'laptops', parentId: electronics.id, sortOrder: 2 },
  });

  const fashion = await prisma.category.upsert({
    where: { slug: 'fashion' },
    update: {},
    create: { name: 'Fashion', slug: 'fashion', sortOrder: 2 },
  });
  await prisma.category.upsert({
    where: { slug: 'mens-clothing' },
    update: {},
    create: { name: "Men's Clothing", slug: 'mens-clothing', parentId: fashion.id, sortOrder: 1 },
  });
  await prisma.category.upsert({
    where: { slug: 'womens-clothing' },
    update: {},
    create: { name: "Women's Clothing", slug: 'womens-clothing', parentId: fashion.id, sortOrder: 2 },
  });

  const homeGarden = await prisma.category.upsert({
    where: { slug: 'home-garden' },
    update: {},
    create: { name: 'Home & Garden', slug: 'home-garden', sortOrder: 3 },
  });

  console.log('Categories seeded');

  // ── Admin User ────────────────────────────────────────────────────────────
  const adminPassword = await bcrypt.hash('Admin@123456', 12);
  const admin = await prisma.user.upsert({
    where: { email: 'admin@nexuscommerce.com' },
    update: {},
    create: {
      email: 'admin@nexuscommerce.com',
      passwordHash: adminPassword,
      firstName: 'Platform',
      lastName: 'Admin',
      role: UserRole.ADMIN,
      isEmailVerified: true,
    },
  });
  console.log('Admin user:', admin.email);

  // ── Seller User ───────────────────────────────────────────────────────────
  const sellerPassword = await bcrypt.hash('Seller@123456', 12);
  const sellerUser = await prisma.user.upsert({
    where: { email: 'seller@example.com' },
    update: {},
    create: {
      email: 'seller@example.com',
      passwordHash: sellerPassword,
      firstName: 'Jane',
      lastName: 'Seller',
      role: UserRole.SELLER,
      isEmailVerified: true,
    },
  });

  const seller = await prisma.seller.upsert({
    where: { userId: sellerUser.id },
    update: {},
    create: {
      userId: sellerUser.id,
      storeName: 'TechWorld Store',
      storeSlug: 'techworld-store',
      description: 'Premium electronics and accessories.',
      status: 'APPROVED',
      approvedAt: new Date(),
      approvedById: admin.id,
    },
  });
  console.log('Seller:', seller.storeName);

  // ── Customer User ─────────────────────────────────────────────────────────
  const customerPassword = await bcrypt.hash('Customer@123456', 12);
  await prisma.user.upsert({
    where: { email: 'customer@example.com' },
    update: {},
    create: {
      email: 'customer@example.com',
      passwordHash: customerPassword,
      firstName: 'John',
      lastName: 'Customer',
      role: UserRole.CUSTOMER,
      isEmailVerified: true,
    },
  });
  console.log('Customer user seeded');

  // ── Sample Products ───────────────────────────────────────────────────────
  const laptopsCategory = await prisma.category.findUnique({ where: { slug: 'laptops' } });

  const product1 = await prisma.product.upsert({
    where: { slug: 'pro-laptop-x1' },
    update: {},
    create: {
      sellerId: seller.id,
      categoryId: laptopsCategory!.id,
      name: 'Pro Laptop X1',
      slug: 'pro-laptop-x1',
      description: 'High-performance laptop for professionals. Intel Core i7, 16GB RAM, 512GB SSD.',
      shortDescription: 'Intel i7 · 16GB RAM · 512GB SSD · 15.6" 4K Display',
      basePrice: 1299.99,
      compareAtPrice: 1599.99,
      status: 'ACTIVE',
      tags: ['laptop', 'professional', 'intel'],
      approvedAt: new Date(),
    },
  });

  // Add variant + inventory for product1
  const existingVariant = await prisma.productVariant.findUnique({
    where: { sku: 'LAPTOP-X1-DEFAULT' },
  });
  if (!existingVariant) {
    const variant = await prisma.productVariant.create({
      data: {
        productId: product1.id,
        sku: 'LAPTOP-X1-DEFAULT',
        attributes: { color: 'Space Gray' },
        priceDelta: 0,
      },
    });
    await prisma.inventory.create({
      data: { variantId: variant.id, quantity: 50, lowStockThreshold: 5 },
    });
  }

  const mensCat = await prisma.category.findUnique({ where: { slug: 'mens-clothing' } });
  const product2 = await prisma.product.upsert({
    where: { slug: 'classic-cotton-tshirt' },
    update: {},
    create: {
      sellerId: seller.id,
      categoryId: mensCat!.id,
      name: 'Classic Cotton T-Shirt',
      slug: 'classic-cotton-tshirt',
      description: 'Premium 100% organic cotton t-shirt. Soft, durable, and sustainably made.',
      shortDescription: '100% Organic Cotton · Available in 5 colors · Unisex fit',
      basePrice: 29.99,
      compareAtPrice: 39.99,
      status: 'ACTIVE',
      tags: ['tshirt', 'cotton', 'casual', 'organic'],
      approvedAt: new Date(),
    },
  });

  const tshirtVariants = [
    { sku: 'TSHIRT-S-WHITE', attributes: { size: 'S', color: 'White' }, priceDelta: 0 },
    { sku: 'TSHIRT-M-WHITE', attributes: { size: 'M', color: 'White' }, priceDelta: 0 },
    { sku: 'TSHIRT-L-BLACK', attributes: { size: 'L', color: 'Black' }, priceDelta: 0 },
    { sku: 'TSHIRT-XL-NAVY', attributes: { size: 'XL', color: 'Navy' }, priceDelta: 2.00 },
  ];

  for (const v of tshirtVariants) {
    const existing = await prisma.productVariant.findUnique({ where: { sku: v.sku } });
    if (!existing) {
      const variant = await prisma.productVariant.create({
        data: { productId: product2.id, ...v },
      });
      await prisma.inventory.create({
        data: { variantId: variant.id, quantity: 100, lowStockThreshold: 10 },
      });
    }
  }

  console.log('Products seeded');

  // ── Coupons ───────────────────────────────────────────────────────────────
  await prisma.coupon.upsert({
    where: { code: 'WELCOME10' },
    update: {},
    create: {
      code: 'WELCOME10',
      type: 'PERCENTAGE',
      value: 10,
      maxUses: 1000,
      maxUsesPerUser: 1,
      isActive: true,
      expiresAt: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000),
    },
  });
  await prisma.coupon.upsert({
    where: { code: 'SAVE20' },
    update: {},
    create: {
      code: 'SAVE20',
      type: 'PERCENTAGE',
      value: 20,
      minimumOrderAmount: 100,
      maxUses: 500,
      isActive: true,
    },
  });
  await prisma.coupon.upsert({
    where: { code: 'FREESHIP' },
    update: {},
    create: {
      code: 'FREESHIP',
      type: 'FREE_SHIPPING',
      value: 0,
      isActive: true,
    },
  });

  console.log('Coupons seeded');
  console.log('Seeding complete.');
  console.log('   Admin:    admin@nexuscommerce.com / Admin@123456');
  console.log('   Seller:   seller@example.com / Seller@123456');
  console.log('   Customer: customer@example.com / Customer@123456');
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
