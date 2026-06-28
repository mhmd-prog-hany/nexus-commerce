'use client';

import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export interface CartItem {
  id: string;
  productId: string;
  variantId?: string;
  quantity: number;
  product: {
    id: string;
    name: string;
    slug: string;
    basePrice: number;
    images: Array<{ url: string }>;
    seller: { storeName: string };
  };
  variant: {
    id: string;
    attributes: Record<string, string>;
    priceDelta: number;
  } | null;
}

interface CartState {
  items: CartItem[];
  subtotal: number;
  itemCount: number;
  isOpen: boolean;
  setCart: (items: CartItem[], subtotal: number) => void;
  addItem: (item: CartItem) => void;
  removeItem: (itemId: string) => void;
  updateQuantity: (itemId: string, quantity: number) => void;
  clearCart: () => void;
  openCart: () => void;
  closeCart: () => void;
  toggleCart: () => void;
}

export const useCartStore = create<CartState>()(
  persist(
    (set, get) => ({
      items: [],
      subtotal: 0,
      itemCount: 0,
      isOpen: false,

      setCart: (items, subtotal) => {
        const itemCount = items.reduce((n, i) => n + i.quantity, 0);
        set({ items, subtotal, itemCount });
      },

      addItem: (newItem) => {
        set((state) => {
          const existing = state.items.find(
            (i) => i.productId === newItem.productId && i.variantId === newItem.variantId,
          );
          if (existing) {
            const items = state.items.map((i) =>
              i.id === existing.id ? { ...i, quantity: i.quantity + newItem.quantity } : i,
            );
            const itemCount = items.reduce((n, i) => n + i.quantity, 0);
            const subtotal = calculateSubtotal(items);
            return { items, itemCount, subtotal };
          }
          const items = [...state.items, newItem];
          const itemCount = items.reduce((n, i) => n + i.quantity, 0);
          const subtotal = calculateSubtotal(items);
          return { items, itemCount, subtotal };
        });
      },

      removeItem: (itemId) =>
        set((state) => {
          const items = state.items.filter((i) => i.id !== itemId);
          return {
            items,
            itemCount: items.reduce((n, i) => n + i.quantity, 0),
            subtotal: calculateSubtotal(items),
          };
        }),

      updateQuantity: (itemId, quantity) =>
        set((state) => {
          const items =
            quantity <= 0
              ? state.items.filter((i) => i.id !== itemId)
              : state.items.map((i) => (i.id === itemId ? { ...i, quantity } : i));
          return {
            items,
            itemCount: items.reduce((n, i) => n + i.quantity, 0),
            subtotal: calculateSubtotal(items),
          };
        }),

      clearCart: () => set({ items: [], subtotal: 0, itemCount: 0 }),
      openCart: () => set({ isOpen: true }),
      closeCart: () => set({ isOpen: false }),
      toggleCart: () => set((s) => ({ isOpen: !s.isOpen })),
    }),
    { name: 'nexus-cart', partialize: (s) => ({ items: s.items }) },
  ),
);

function calculateSubtotal(items: CartItem[]): number {
  return Math.round(
    items.reduce((sum, item) => {
      const price = item.product.basePrice + (item.variant?.priceDelta ?? 0);
      return sum + price * item.quantity;
    }, 0) * 100,
  ) / 100;
}
