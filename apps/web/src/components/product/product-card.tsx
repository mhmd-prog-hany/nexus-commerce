'use client';

import { useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { Heart, ShoppingCart, Eye } from 'lucide-react';
import { motion } from 'framer-motion';
import { cn, formatPrice } from '@/lib/utils';
import { StarRating } from '@/components/common/skeletons';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { useAddToCart, useToggleWishlist, useWishlist } from '@/services/queries';
import { useAuthStore } from '@/store/auth.store';
import { useToast } from '@/hooks/use-toast';

export interface ProductCardProps {
  id: string;
  name: string;
  slug: string;
  shortDescription?: string | null;
  basePrice: number;
  compareAtPrice?: number | null;
  avgRating: number;
  reviewCount: number;
  images: Array<{ url: string; altText?: string | null }>;
  seller: { storeName: string; storeSlug: string };
  category?: { name: string; slug: string } | null;
  variants?: Array<{ inventory?: { quantity: number } | null }>;
}

export function ProductCard({ product }: { product: ProductCardProps }) {
  const { isAuthenticated } = useAuthStore();
  const { toast } = useToast();
  const addToCart = useAddToCart();
  const toggleWishlist = useToggleWishlist();
  const { data: wishlist } = useWishlist();
  const [imageLoaded, setImageLoaded] = useState(false);

  const imageUrl = product.images[0]?.url;
  const discount = product.compareAtPrice
    ? Math.round((1 - product.basePrice / product.compareAtPrice) * 100)
    : null;
  const inStock = product.variants
    ? product.variants.some((v) => (v.inventory?.quantity ?? 0) > 0)
    : true;
  const isWishlisted = wishlist?.some((w: { product: { id: string } }) => w.product.id === product.id) ?? false;

  const handleAddToCart = (e: React.MouseEvent) => {
    e.preventDefault();
    addToCart.mutate(
      { productId: product.id, quantity: 1 },
      {
        onSuccess: () => toast({ title: 'Added to cart', description: product.name }),
        onError: () => toast({ title: 'Failed to add', variant: 'destructive' }),
      },
    );
  };

  const handleWishlist = (e: React.MouseEvent) => {
    e.preventDefault();
    if (!isAuthenticated) {
      toast({ title: 'Sign in to save items', variant: 'destructive' });
      return;
    }
    toggleWishlist.mutate({ productId: product.id, isInWishlist: isWishlisted });
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      whileHover={{ y: -2 }}
      transition={{ duration: 0.2 }}
    >
      <Link href={`/products/${product.slug}`} className="group block">
        <div className="overflow-hidden rounded-xl border bg-card shadow-sm transition-shadow hover:shadow-md">
          {/* Image */}
          <div className="relative aspect-square overflow-hidden bg-muted">
            {imageUrl ? (
              <Image
                src={imageUrl}
                alt={product.images[0]?.altText ?? product.name}
                fill
                sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
                className={cn(
                  'object-cover transition-transform duration-300 group-hover:scale-105',
                  imageLoaded ? 'opacity-100' : 'opacity-0',
                )}
                onLoad={() => setImageLoaded(true)}
              />
            ) : (
              <div className="absolute inset-0 flex items-center justify-center text-muted-foreground/30">
                <ShoppingCart className="h-12 w-12" />
              </div>
            )}

            {!imageLoaded && imageUrl && (
              <div className="absolute inset-0 animate-pulse bg-muted" />
            )}

            {/* Badges */}
            <div className="absolute left-2 top-2 flex flex-col gap-1">
              {discount && discount > 0 && (
                <Badge variant="destructive" className="text-xs">
                  -{discount}%
                </Badge>
              )}
              {!inStock && (
                <Badge variant="secondary" className="text-xs">
                  Out of stock
                </Badge>
              )}
            </div>

            {/* Action buttons (appear on hover) */}
            <div className="absolute right-2 top-2 flex flex-col gap-1.5 opacity-0 transition-opacity group-hover:opacity-100">
              <Button
                size="icon"
                variant="secondary"
                className="h-8 w-8 rounded-full shadow-sm"
                onClick={handleWishlist}
                aria-label={isWishlisted ? 'Remove from wishlist' : 'Add to wishlist'}
              >
                <Heart
                  className={cn(
                    'h-3.5 w-3.5',
                    isWishlisted && 'fill-red-500 text-red-500',
                  )}
                />
              </Button>
            </div>

            {/* Quick add overlay */}
            <div className="absolute inset-x-0 bottom-0 translate-y-full transition-transform group-hover:translate-y-0">
              <Button
                className="w-full rounded-none rounded-b-xl h-10 text-xs font-medium"
                onClick={handleAddToCart}
                disabled={!inStock || addToCart.isPending}
              >
                <ShoppingCart className="mr-1.5 h-3.5 w-3.5" />
                {inStock ? 'Quick Add' : 'Out of Stock'}
              </Button>
            </div>
          </div>

          {/* Details */}
          <div className="p-3.5">
            <p className="text-xs text-muted-foreground mb-1 truncate">
              {product.seller.storeName}
              {product.category && ` · ${product.category.name}`}
            </p>
            <h3 className="text-sm font-medium leading-snug line-clamp-2 group-hover:text-primary transition-colors">
              {product.name}
            </h3>

            <div className="mt-1.5 flex items-center gap-1.5">
              <StarRating rating={Number(product.avgRating)} count={product.reviewCount} />
            </div>

            <div className="mt-2 flex items-center gap-2">
              <span className="font-semibold text-sm">
                {formatPrice(Number(product.basePrice))}
              </span>
              {product.compareAtPrice && (
                <span className="text-xs text-muted-foreground line-through">
                  {formatPrice(Number(product.compareAtPrice))}
                </span>
              )}
            </div>
          </div>
        </div>
      </Link>
    </motion.div>
  );
}
