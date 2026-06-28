'use client';

import { useState, useCallback } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { useInfiniteProducts } from '@/services/queries';
import { ProductCard } from '@/components/product/product-card';
import { ProductGridSkeleton, EmptySearch, ErrorState } from '@/components/common/skeletons';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { SlidersHorizontal, X, Search } from 'lucide-react';
import { motion } from 'framer-motion';
import { cn } from '@/lib/utils';

const SORT_OPTIONS = [
  { value: 'newest', label: 'Newest' },
  { value: 'price_asc', label: 'Price: Low to High' },
  { value: 'price_desc', label: 'Price: High to Low' },
  { value: 'popular', label: 'Most Popular' },
  { value: 'rating', label: 'Highest Rated' },
];

export default function SearchPage() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [filters, setFilters] = useState({
    q: searchParams.get('q') ?? '',
    sort: searchParams.get('sort') ?? 'newest',
    minPrice: searchParams.get('minPrice') ?? '',
    maxPrice: searchParams.get('maxPrice') ?? '',
    minRating: searchParams.get('minRating') ?? '',
    inStock: searchParams.get('inStock') === 'true',
  });
  const [showFilters, setShowFilters] = useState(false);
  const [searchInput, setSearchInput] = useState(filters.q);

  const queryParams = {
    q: filters.q || undefined,
    sort: filters.sort,
    minPrice: filters.minPrice ? Number(filters.minPrice) : undefined,
    maxPrice: filters.maxPrice ? Number(filters.maxPrice) : undefined,
    minRating: filters.minRating ? Number(filters.minRating) : undefined,
    inStock: filters.inStock || undefined,
    limit: 12,
  };

  const { data, isLoading, isError, fetchNextPage, hasNextPage, isFetchingNextPage, refetch } =
    useInfiniteProducts(queryParams);

  type ProductItem = Parameters<typeof ProductCard>[0]['product'];
  type SearchPage = { items: ProductItem[]; meta: { total: number; hasNextPage: boolean; page: number } };
  const pages = (data?.pages ?? []) as SearchPage[];

  const allProducts = pages.flatMap((p) => p.items);
  const total = pages[0]?.meta?.total ?? 0;

  const applyFilter = useCallback(
    (key: string, value: unknown) => {
      setFilters((prev) => ({ ...prev, [key]: value }));
    },
    [],
  );

  const clearFilters = () => {
    setFilters({ q: '', sort: 'newest', minPrice: '', maxPrice: '', minRating: '', inStock: false });
    setSearchInput('');
  };

  const activeFilterCount = [
    filters.minPrice,
    filters.maxPrice,
    filters.minRating,
    filters.inStock,
  ].filter(Boolean).length;

  return (
    <div className="container py-8">
      {/* Header */}
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            {filters.q ? `Results for "${filters.q}"` : 'All Products'}
          </h1>
          {!isLoading && (
            <p className="mt-1 text-sm text-muted-foreground">
              {total.toLocaleString()} product{total !== 1 ? 's' : ''} found
            </p>
          )}
        </div>

        <div className="flex items-center gap-3">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setShowFilters(!showFilters)}
            className="relative"
          >
            <SlidersHorizontal className="mr-2 h-4 w-4" />
            Filters
            {activeFilterCount > 0 && (
              <Badge
                variant="destructive"
                className="absolute -right-2 -top-2 h-5 w-5 rounded-full p-0 text-xs flex items-center justify-center"
              >
                {activeFilterCount}
              </Badge>
            )}
          </Button>
          <Select
            value={filters.sort}
            onValueChange={(v) => applyFilter('sort', v)}
          >
            <SelectTrigger className="w-[180px] h-9">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {SORT_OPTIONS.map((o) => (
                <SelectItem key={o.value} value={o.value}>
                  {o.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Search bar */}
      <form
        onSubmit={(e) => { e.preventDefault(); applyFilter('q', searchInput); }}
        className="mb-6 flex gap-2"
      >
        <div className="relative flex-1 max-w-lg">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search products..."
            className="pl-9"
          />
        </div>
        <Button type="submit">Search</Button>
        {filters.q && (
          <Button variant="ghost" onClick={() => { applyFilter('q', ''); setSearchInput(''); }}>
            <X className="h-4 w-4" />
          </Button>
        )}
      </form>

      {/* Filters panel */}
      {showFilters && (
        <motion.div
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          className="mb-6 rounded-xl border p-4"
        >
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-2">
              <Label className="text-sm font-medium">Min Price ($)</Label>
              <Input
                type="number"
                min={0}
                placeholder="0"
                value={filters.minPrice}
                onChange={(e) => applyFilter('minPrice', e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label className="text-sm font-medium">Max Price ($)</Label>
              <Input
                type="number"
                min={0}
                placeholder="Any"
                value={filters.maxPrice}
                onChange={(e) => applyFilter('maxPrice', e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label className="text-sm font-medium">Min Rating</Label>
              <Select
                value={filters.minRating || 'any'}
                onValueChange={(v) => applyFilter('minRating', v === 'any' ? '' : v)}
              >
                <SelectTrigger><SelectValue placeholder="Any" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="any">Any rating</SelectItem>
                  {[4, 3, 2, 1].map((r) => (
                    <SelectItem key={r} value={String(r)}>{r}+ stars</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex items-end gap-3">
              <Button
                variant={filters.inStock ? 'default' : 'outline'}
                size="sm"
                onClick={() => applyFilter('inStock', !filters.inStock)}
              >
                In Stock Only
              </Button>
              {activeFilterCount > 0 && (
                <Button variant="ghost" size="sm" onClick={clearFilters}>
                  Clear all
                </Button>
              )}
            </div>
          </div>
        </motion.div>
      )}

      {/* Results */}
      {isLoading ? (
        <ProductGridSkeleton count={12} />
      ) : isError ? (
        <ErrorState onRetry={refetch} />
      ) : allProducts.length === 0 ? (
        <EmptySearch />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            {allProducts.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>

          {hasNextPage && (
            <div className="mt-10 flex justify-center">
              <Button
                variant="outline"
                size="lg"
                onClick={() => fetchNextPage()}
                disabled={isFetchingNextPage}
              >
                {isFetchingNextPage ? 'Loading...' : 'Load more products'}
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
