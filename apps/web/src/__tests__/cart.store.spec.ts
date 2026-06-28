import { describe, it, expect, beforeEach } from 'vitest';
import { useCartStore, type CartItem } from '@/store/cart.store';

const mockItem = (overrides: Partial<CartItem> = {}): CartItem => ({
  id: 'item-1',
  productId: 'prod-1',
  variantId: undefined,
  quantity: 1,
  product: {
    id: 'prod-1',
    name: 'Test Product',
    slug: 'test-product',
    basePrice: 29.99,
    images: [{ url: 'https://img.test/p.jpg' }],
    seller: { storeName: 'Test Store' },
  },
  variant: null,
  ...overrides,
});

describe('useCartStore', () => {
  beforeEach(() => {
    useCartStore.setState({ items: [], subtotal: 0, itemCount: 0, isOpen: false });
  });

  it('adds a new item and calculates subtotal', () => {
    useCartStore.getState().addItem(mockItem({ quantity: 2 }));

    const state = useCartStore.getState();
    expect(state.items).toHaveLength(1);
    expect(state.itemCount).toBe(2);
    expect(state.subtotal).toBeCloseTo(59.98);
  });

  it('merges duplicate items by incrementing quantity', () => {
    useCartStore.getState().addItem(mockItem({ id: 'a', quantity: 1 }));
    useCartStore.getState().addItem(mockItem({ id: 'b', quantity: 2 }));

    const state = useCartStore.getState();
    expect(state.items).toHaveLength(1);
    expect(state.items[0].quantity).toBe(3);
    expect(state.itemCount).toBe(3);
  });

  it('removes an item and recalculates subtotal', () => {
    useCartStore.getState().addItem(mockItem({ id: 'a', quantity: 1 }));
    useCartStore.getState().addItem(mockItem({
      id: 'b',
      productId: 'prod-2',
      quantity: 1,
      product: { ...mockItem().product, id: 'prod-2', basePrice: 10 },
    }));

    useCartStore.getState().removeItem('a');

    const state = useCartStore.getState();
    expect(state.items).toHaveLength(1);
    expect(state.itemCount).toBe(1);
    expect(state.subtotal).toBeCloseTo(10);
  });

  it('updates quantity and removes item when quantity hits zero', () => {
    useCartStore.getState().addItem(mockItem({ id: 'a', quantity: 2 }));

    useCartStore.getState().updateQuantity('a', 0);

    const state = useCartStore.getState();
    expect(state.items).toHaveLength(0);
    expect(state.itemCount).toBe(0);
  });

  it('calculates subtotal including variant price delta', () => {
    useCartStore.getState().addItem(
      mockItem({
        id: 'a',
        quantity: 1,
        variant: { id: 'v1', attributes: { size: 'L' }, priceDelta: 5 },
      }),
    );

    const state = useCartStore.getState();
    expect(state.subtotal).toBeCloseTo(34.99); // 29.99 + 5
  });

  it('opens and closes the cart drawer', () => {
    useCartStore.getState().openCart();
    expect(useCartStore.getState().isOpen).toBe(true);

    useCartStore.getState().closeCart();
    expect(useCartStore.getState().isOpen).toBe(false);
  });

  it('clears the cart entirely', () => {
    useCartStore.getState().addItem(mockItem());
    useCartStore.getState().clearCart();

    const state = useCartStore.getState();
    expect(state.items).toHaveLength(0);
    expect(state.subtotal).toBe(0);
    expect(state.itemCount).toBe(0);
  });
});
