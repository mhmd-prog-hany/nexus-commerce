'use client';

import { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ShoppingCart, Heart, Star, Store, Shield, Truck, ArrowLeft } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { useProduct, useProductReviews, useAddToCart, useToggleWishlist, useWishlist } from '@/services/queries';
import { useAuthStore } from '@/store/auth.store';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import { StarRating, Skeleton, ErrorState } from '@/components/common/skeletons';
import { formatPrice, formatDate, cn } from '@/lib/utils';
import { useToast } from '@/hooks/use-toast';

export default function ProductDetailPage({ params }: { params: { slug: string } }) {
  const { slug } = params;
  const { data: product, isLoading, isError } = useProduct(slug);
  const { data: reviews } = useProductReviews(product?.id ?? '');
  const addToCart = useAddToCart();
  const toggleWishlist = useToggleWishlist();
  const { data: wishlist } = useWishlist();
  const { isAuthenticated } = useAuthStore();
  const { toast } = useToast();

  const [selectedVariantId, setSelectedVariantId] = useState<string | null>(null);
  const [quantity, setQuantity] = useState(1);
  const [activeImageIdx, setActiveImageIdx] = useState(0);

  if (isLoading) return <ProductDetailSkeleton />;
  if (isError) return <ErrorState title="Product not found" />;
  if (!product) return notFound();

  const selectedVariant = product.variants?.find((v: { id: string }) => v.id === selectedVariantId) ?? product.variants?.[0];
  const effectivePrice = Number(product.basePrice) + Number(selectedVariant?.priceDelta ?? 0);
  const inStock = (selectedVariant?.inventory?.quantity ?? 0) - (selectedVariant?.inventory?.reservedQuantity ?? 0) > 0;
  const isWishlisted = wishlist?.some((w: { product: { id: string } }) => w.product.id === product.id) ?? false;
  const discount = product.compareAtPrice
    ? Math.round((1 - Number(product.basePrice) / Number(product.compareAtPrice)) * 100)
    : null;

  // Group variant attributes for selector UI
  const attributeKeys = selectedVariant
    ? Object.keys(selectedVariant.attributes as Record<string, string>)
    : [];

  const handleAddToCart = () => {
    if (!inStock) return;
    addToCart.mutate(
      { productId: product.id, variantId: selectedVariant?.id, quantity },
      {
        onSuccess: () => toast({ title: 'Added to cart', description: product.name }),
        onError: (err: unknown) => {
          const e = err as { response?: { data?: { error?: { message?: string } } } };
          toast({
            title: 'Could not add to cart',
            description: e?.response?.data?.error?.message ?? 'Please try again',
            variant: 'destructive',
          });
        },
      },
    );
  };

  return (
    <div className="container py-8">
      {/* Breadcrumb */}
      <div className="mb-6 flex items-center gap-2 text-sm text-muted-foreground">
        <Link href="/" className="hover:text-foreground transition-colors">Home</Link>
        <span>/</span>
        {product.category && (
          <>
            <Link href={`/categories/${product.category.slug}`} className="hover:text-foreground transition-colors">
              {product.category.name}
            </Link>
            <span>/</span>
          </>
        )}
        <span className="text-foreground truncate max-w-[200px]">{product.name}</span>
      </div>

      <div className="grid gap-10 lg:grid-cols-2">
        {/* Image Gallery */}
        <div className="space-y-3">
          <div className="relative aspect-square overflow-hidden rounded-xl border bg-muted">
            <AnimatePresence mode="wait">
              <motion.div
                key={activeImageIdx}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.2 }}
                className="absolute inset-0"
              >
                {product.images?.[activeImageIdx]?.url && (
                  <Image
                    src={product.images[activeImageIdx].url}
                    alt={product.name}
                    fill
                    className="object-cover"
                    priority
                  />
                )}
              </motion.div>
            </AnimatePresence>
            {discount && (
              <Badge variant="destructive" className="absolute left-3 top-3">
                -{discount}%
              </Badge>
            )}
          </div>

          {/* Thumbnails */}
          {product.images?.length > 1 && (
            <div className="flex gap-2 overflow-x-auto pb-1">
              {product.images.map((img: { url: string }, idx: number) => (
                <button
                  key={idx}
                  onClick={() => setActiveImageIdx(idx)}
                  className={cn(
                    'relative h-16 w-16 shrink-0 overflow-hidden rounded-lg border-2 transition-all',
                    activeImageIdx === idx
                      ? 'border-primary'
                      : 'border-transparent opacity-60 hover:opacity-100',
                  )}
                >
                  <Image src={img.url} alt="" fill className="object-cover" />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Product Info */}
        <div className="space-y-5">
          {/* Seller */}
          <Link
            href={`/sellers/${product.seller?.storeSlug}`}
            className="flex items-center gap-2 text-sm text-muted-foreground hover:text-primary transition-colors w-fit"
          >
            <Store className="h-3.5 w-3.5" />
            {product.seller?.storeName}
          </Link>

          <div>
            <h1 className="text-2xl font-bold leading-tight sm:text-3xl">{product.name}</h1>
            <div className="mt-2 flex items-center gap-3">
              <StarRating rating={Number(product.avgRating)} count={product.reviewCount} size="md" />
              <Separator orientation="vertical" className="h-4" />
              <span className="text-sm text-muted-foreground">{product.soldCount} sold</span>
            </div>
          </div>

          {/* Price */}
          <div className="flex items-baseline gap-3">
            <span className="text-3xl font-bold">{formatPrice(effectivePrice)}</span>
            {product.compareAtPrice && (
              <span className="text-lg text-muted-foreground line-through">
                {formatPrice(Number(product.compareAtPrice))}
              </span>
            )}
          </div>

          {/* Variant Selector */}
          {product.variants?.length > 0 && attributeKeys.map((key: string) => {
            const values = [...new Set(
              product.variants.map((v: { attributes: Record<string, string> }) => v.attributes[key])
            )] as string[];
            return (
              <div key={key} className="space-y-2">
                <Label className="text-sm font-medium capitalize">{key}</Label>
                <div className="flex flex-wrap gap-2">
                  {values.map((val) => {
                    const variant = product.variants.find(
                      (v: { attributes: Record<string, string>; id: string; inventory?: { quantity: number; reservedQuantity: number } | null }) =>
                        v.attributes[key] === val,
                    );
                    const available = (variant?.inventory?.quantity ?? 0) - (variant?.inventory?.reservedQuantity ?? 0) > 0;
                    const isSelected = selectedVariant?.attributes[key] === val;

                    return (
                      <button
                        key={val}
                        onClick={() => variant && setSelectedVariantId(variant.id)}
                        disabled={!available}
                        className={cn(
                          'rounded-lg border px-3 py-1.5 text-sm font-medium transition-all',
                          isSelected
                            ? 'border-primary bg-primary/10 text-primary'
                            : available
                              ? 'hover:border-primary/50'
                              : 'opacity-40 cursor-not-allowed line-through',
                        )}
                      >
                        {val}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}

          {/* Quantity */}
          <div className="space-y-2">
            <span className="text-sm font-medium">Quantity</span>
            <div className="flex items-center gap-2">
              <div className="flex items-center rounded-lg border">
                <button
                  onClick={() => setQuantity(Math.max(1, quantity - 1))}
                  className="px-3 py-2 text-muted-foreground hover:text-foreground transition-colors"
                >
                  -
                </button>
                <span className="min-w-[2.5rem] text-center text-sm font-medium py-2">
                  {quantity}
                </span>
                <button
                  onClick={() => setQuantity(quantity + 1)}
                  className="px-3 py-2 text-muted-foreground hover:text-foreground transition-colors"
                >
                  +
                </button>
              </div>
              {selectedVariant?.inventory && (
                <span className="text-xs text-muted-foreground">
                  {selectedVariant.inventory.quantity - (selectedVariant.inventory.reservedQuantity ?? 0)} in stock
                </span>
              )}
            </div>
          </div>

          {/* Actions */}
          <div className="flex gap-3">
            <Button
              size="lg"
              className="flex-1 h-12 text-base"
              onClick={handleAddToCart}
              disabled={!inStock || addToCart.isPending}
            >
              <ShoppingCart className="mr-2 h-4 w-4" />
              {inStock ? 'Add to Cart' : 'Out of Stock'}
            </Button>
            <Button
              size="lg"
              variant="outline"
              className="h-12 w-12 p-0"
              onClick={() => {
                if (!isAuthenticated) {
                  toast({ title: 'Sign in to save items', variant: 'destructive' });
                  return;
                }
                toggleWishlist.mutate({ productId: product.id, isInWishlist: isWishlisted });
              }}
              aria-label="Add to wishlist"
            >
              <Heart className={cn('h-5 w-5', isWishlisted && 'fill-red-500 text-red-500')} />
            </Button>
          </div>

          {/* Trust signals */}
          <div className="grid grid-cols-2 gap-3 pt-2">
            {[
              { icon: Shield, text: 'Secure payment' },
              { icon: Truck, text: 'Free shipping $100+' },
            ].map(({ icon: Icon, text }) => (
              <div key={text} className="flex items-center gap-2 rounded-lg bg-muted/50 p-3 text-sm text-muted-foreground">
                <Icon className="h-4 w-4 shrink-0" />
                {text}
              </div>
            ))}
          </div>

          {/* Description */}
          {product.description && (
            <div>
              <Separator className="mb-4" />
              <h2 className="mb-2 font-semibold">Description</h2>
              <p className="text-sm text-muted-foreground leading-relaxed whitespace-pre-line">
                {product.description}
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Reviews */}
      {reviews && (
        <div className="mt-16">
          <h2 className="mb-6 text-xl font-bold">Customer Reviews</h2>
          {reviews.items?.length === 0 ? (
            <p className="text-muted-foreground">No reviews yet. Be the first to review!</p>
          ) : (
            <div className="space-y-4">
              {reviews.items?.map((review: {
                id: string;
                rating: number;
                title?: string | null;
                body?: string | null;
                isVerifiedPurchase: boolean;
                createdAt: string;
                user: { firstName: string; lastName: string; avatarUrl?: string | null };
              }) => (
                <div key={review.id} className="rounded-xl border p-4">
                  <div className="flex items-start justify-between">
                    <div className="flex items-center gap-3">
                      <div className="flex h-9 w-9 items-center justify-center rounded-full bg-primary/10 text-sm font-semibold text-primary">
                        {review.user.firstName[0]}{review.user.lastName[0]}
                      </div>
                      <div>
                        <p className="text-sm font-medium">
                          {review.user.firstName} {review.user.lastName[0]}.
                        </p>
                        <StarRating rating={review.rating} />
                      </div>
                    </div>
                    <div className="flex flex-col items-end gap-1">
                      <span className="text-xs text-muted-foreground">{formatDate(review.createdAt)}</span>
                      {review.isVerifiedPurchase && (
                        <Badge variant="secondary" className="text-xs">Verified Purchase</Badge>
                      )}
                    </div>
                  </div>
                  {review.title && <h4 className="mt-3 font-medium text-sm">{review.title}</h4>}
                  {review.body && <p className="mt-1 text-sm text-muted-foreground">{review.body}</p>}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function Label({ children, className }: { children: React.ReactNode; className?: string }) {
  return <label className={cn('block', className)}>{children}</label>;
}

function ProductDetailSkeleton() {
  return (
    <div className="container py-8">
      <div className="grid gap-10 lg:grid-cols-2">
        <Skeleton className="aspect-square w-full rounded-xl" />
        <div className="space-y-4">
          <Skeleton className="h-4 w-32" />
          <Skeleton className="h-8 w-3/4" />
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-10 w-40" />
          <Skeleton className="h-12 w-full rounded-lg" />
        </div>
      </div>
    </div>
  );
}
