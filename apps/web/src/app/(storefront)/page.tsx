import { Suspense } from 'react';
import { HeroSection } from '@/components/layout/hero-section';
import { FeaturedCategories } from '@/components/product/featured-products';
import { FeaturedProducts } from '@/components/product/featured-products';
import { ProductGridSkeleton } from '@/components/common/skeletons';

export default function HomePage() {
  return (
    <div className="space-y-16 pb-20">
      <HeroSection />

      <section className="container">
        <div className="mb-8">
          <h2 className="text-2xl font-bold tracking-tight">Shop by Category</h2>
          <p className="mt-1 text-muted-foreground">
            Browse our wide selection of products
          </p>
        </div>
        <Suspense fallback={<div className="h-40 skeleton rounded-xl" />}>
          <FeaturedCategories />
        </Suspense>
      </section>

      <section className="container">
        <div className="mb-8 flex items-center justify-between">
          <div>
            <h2 className="text-2xl font-bold tracking-tight">Featured Products</h2>
            <p className="mt-1 text-muted-foreground">
              Handpicked deals just for you
            </p>
          </div>
        </div>
        <Suspense fallback={<ProductGridSkeleton count={8} />}>
          <FeaturedProducts />
        </Suspense>
      </section>
    </div>
  );
}
