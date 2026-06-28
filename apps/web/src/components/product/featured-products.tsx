'use client';

import { useProducts, useCategories } from '@/services/queries';
import { ProductCard } from './product-card';
import { ProductGridSkeleton, ErrorState, EmptyState } from '@/components/common/skeletons';
import Link from 'next/link';
import Image from 'next/image';
import { cn } from '@/lib/utils';
import { ArrowRight } from 'lucide-react';

// ── Featured Products ─────────────────────────────────────────────────────

export function FeaturedProducts() {
  const { data, isLoading, isError, refetch } = useProducts({
    sort: 'popular',
    limit: 8,
  });

  if (isLoading) return <ProductGridSkeleton count={8} />;
  if (isError) return <ErrorState onRetry={refetch} />;
  if (!data?.items?.length) return <EmptyState title="No products yet" />;

  return (
    <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
      {data.items.map((product: Parameters<typeof ProductCard>[0]['product']) => (
        <ProductCard key={product.id} product={product} />
      ))}
    </div>
  );
}

// ── Featured Categories ───────────────────────────────────────────────────

const CATEGORY_COLORS: Record<string, string> = {
  electronics: 'from-blue-500/20 to-blue-600/10',
  fashion: 'from-pink-500/20 to-pink-600/10',
  'home-garden': 'from-green-500/20 to-green-600/10',
  sports: 'from-orange-500/20 to-orange-600/10',
  books: 'from-amber-500/20 to-amber-600/10',
};

export function FeaturedCategories() {
  const { data: categories, isLoading } = useCategories();

  if (isLoading) {
    return (
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="h-24 rounded-xl animate-pulse bg-muted" />
        ))}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
      {(categories ?? []).slice(0, 6).map(
        (cat: { id: string; name: string; slug: string; imageUrl?: string | null }) => (
          <Link
            key={cat.id}
            href={`/categories/${cat.slug}`}
            className={cn(
              'group relative flex h-24 flex-col items-center justify-center gap-2 rounded-xl border',
              'bg-gradient-to-br transition-all hover:shadow-md hover:-translate-y-0.5',
              CATEGORY_COLORS[cat.slug] ?? 'from-primary/10 to-primary/5',
            )}
          >
            {cat.imageUrl && (
              <div className="h-8 w-8 relative">
                <Image src={cat.imageUrl} alt={cat.name} fill className="object-contain" />
              </div>
            )}
            <span className="text-sm font-medium text-center leading-tight px-2">
              {cat.name}
            </span>
          </Link>
        ),
      )}

      {/* "View all" tile */}
      <Link
        href="/search"
        className="group flex h-24 flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed transition-all hover:border-primary hover:bg-primary/5"
      >
        <ArrowRight className="h-5 w-5 text-muted-foreground group-hover:text-primary transition-colors" />
        <span className="text-sm text-muted-foreground group-hover:text-primary transition-colors">
          View all
        </span>
      </Link>
    </div>
  );
}
