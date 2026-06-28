'use client';

import Image from 'next/image';
import Link from 'next/link';
import { X, ShoppingBag, Plus, Minus, Trash2, ArrowRight } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { useCartStore } from '@/store/cart.store';
import { useUpdateCartItem, useRemoveCartItem } from '@/services/queries';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { EmptyCart } from '@/components/common/skeletons';
import { formatPrice, cn } from '@/lib/utils';

export function CartDrawer() {
  const { isOpen, closeCart, items, subtotal, itemCount } = useCartStore();
  const updateItem = useUpdateCartItem();
  const removeItem = useRemoveCartItem();

  return (
    <>
      {/* Backdrop */}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            key="backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm"
            onClick={closeCart}
            aria-hidden="true"
          />
        )}
      </AnimatePresence>

      {/* Drawer */}
      <AnimatePresence>
        {isOpen && (
          <motion.aside
            key="drawer"
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', damping: 28, stiffness: 300 }}
            className="fixed right-0 top-0 z-50 flex h-full w-full max-w-md flex-col bg-background shadow-2xl"
            aria-label="Shopping cart"
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b px-6 py-4">
              <div className="flex items-center gap-2">
                <ShoppingBag className="h-5 w-5 text-primary" />
                <h2 className="font-semibold text-lg">Cart</h2>
                {itemCount > 0 && (
                  <span className="ml-1 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                    {itemCount}
                  </span>
                )}
              </div>
              <Button variant="ghost" size="icon" onClick={closeCart} aria-label="Close cart">
                <X className="h-4 w-4" />
              </Button>
            </div>

            {/* Items */}
            <div className="flex-1 overflow-y-auto px-6 py-4">
              {items.length === 0 ? (
                <EmptyCart />
              ) : (
                <div className="space-y-4">
                  <AnimatePresence initial={false}>
                    {items.map((item) => {
                      const price =
                        Number(item.product.basePrice) +
                        Number(item.variant?.priceDelta ?? 0);
                      const variantLabel = item.variant
                        ? Object.values(item.variant.attributes).join(' / ')
                        : null;

                      return (
                        <motion.div
                          key={item.id}
                          layout
                          initial={{ opacity: 0, x: 20 }}
                          animate={{ opacity: 1, x: 0 }}
                          exit={{ opacity: 0, x: -20 }}
                          className="flex gap-4"
                        >
                          {/* Image */}
                          <Link
                            href={`/products/${item.product.slug}`}
                            onClick={closeCart}
                            className="relative h-20 w-20 shrink-0 overflow-hidden rounded-lg border bg-muted"
                          >
                            {item.product.images[0]?.url && (
                              <Image
                                src={item.product.images[0].url}
                                alt={item.product.name}
                                fill
                                className="object-cover"
                              />
                            )}
                          </Link>

                          {/* Details */}
                          <div className="flex flex-1 flex-col justify-between min-w-0">
                            <div>
                              <Link
                                href={`/products/${item.product.slug}`}
                                onClick={closeCart}
                                className="text-sm font-medium leading-snug line-clamp-2 hover:text-primary transition-colors"
                              >
                                {item.product.name}
                              </Link>
                              {variantLabel && (
                                <p className="mt-0.5 text-xs text-muted-foreground">
                                  {variantLabel}
                                </p>
                              )}
                            </div>

                            <div className="flex items-center justify-between">
                              {/* Quantity controls */}
                              <div className="flex items-center gap-1 rounded-md border">
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-7 w-7 rounded-md"
                                  onClick={() =>
                                    updateItem.mutate({
                                      id: item.id,
                                      quantity: item.quantity - 1,
                                    })
                                  }
                                  disabled={updateItem.isPending}
                                >
                                  {item.quantity === 1 ? (
                                    <Trash2 className="h-3 w-3" />
                                  ) : (
                                    <Minus className="h-3 w-3" />
                                  )}
                                </Button>
                                <span className="min-w-[1.5rem] text-center text-sm font-medium">
                                  {item.quantity}
                                </span>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-7 w-7 rounded-md"
                                  onClick={() =>
                                    updateItem.mutate({
                                      id: item.id,
                                      quantity: item.quantity + 1,
                                    })
                                  }
                                  disabled={updateItem.isPending}
                                >
                                  <Plus className="h-3 w-3" />
                                </Button>
                              </div>

                              <div className="flex items-center gap-2">
                                <span className="text-sm font-semibold">
                                  {formatPrice(price * item.quantity)}
                                </span>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-7 w-7 text-muted-foreground hover:text-destructive"
                                  onClick={() => removeItem.mutate(item.id)}
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </Button>
                              </div>
                            </div>
                          </div>
                        </motion.div>
                      );
                    })}
                  </AnimatePresence>
                </div>
              )}
            </div>

            {/* Footer */}
            {items.length > 0 && (
              <div className="border-t px-6 py-5 space-y-4">
                <div className="flex items-center justify-between text-sm">
                  <span className="text-muted-foreground">Subtotal</span>
                  <span className="font-semibold text-base">{formatPrice(subtotal)}</span>
                </div>
                <p className="text-xs text-muted-foreground">
                  Shipping and taxes calculated at checkout.
                </p>
                <Button
                  className="w-full h-12 text-base font-medium"
                  asChild
                  onClick={closeCart}
                >
                  <Link href="/checkout">
                    Checkout
                    <ArrowRight className="ml-2 h-4 w-4" />
                  </Link>
                </Button>
                <Button variant="outline" className="w-full" asChild onClick={closeCart}>
                  <Link href="/cart">View full cart</Link>
                </Button>
              </div>
            )}
          </motion.aside>
        )}
      </AnimatePresence>
    </>
  );
}
