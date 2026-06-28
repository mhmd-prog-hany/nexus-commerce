import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ProductCard, type ProductCardProps } from '@/components/product/product-card';

vi.mock('@/services/queries', () => ({
  useAddToCart: () => ({ mutate: vi.fn(), isPending: false }),
  useToggleWishlist: () => ({ mutate: vi.fn() }),
  useWishlist: () => ({ data: [] }),
}));

vi.mock('@/store/auth.store', () => ({
  useAuthStore: () => ({ isAuthenticated: false }),
}));

const mockProduct: ProductCardProps = {
  id: 'prod-1',
  name: 'Classic Cotton T-Shirt',
  slug: 'classic-cotton-tshirt',
  shortDescription: '100% organic cotton',
  basePrice: 29.99,
  compareAtPrice: 39.99,
  avgRating: 4.5,
  reviewCount: 120,
  images: [{ url: 'https://img.test/tshirt.jpg', altText: 'T-Shirt' }],
  seller: { storeName: 'TechWorld Store', storeSlug: 'techworld-store' },
  category: { name: "Men's Clothing", slug: 'mens-clothing' },
  variants: [{ inventory: { quantity: 10 } }],
};

function renderWithProviders(ui: React.ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>,
  );
}

describe('ProductCard', () => {
  it('renders product name and price', () => {
    renderWithProviders(<ProductCard product={mockProduct} />);

    expect(screen.getByText('Classic Cotton T-Shirt')).toBeInTheDocument();
    expect(screen.getByText('$29.99')).toBeInTheDocument();
    expect(screen.getByText('$39.99')).toBeInTheDocument();
  });

  it('shows discount badge when compareAtPrice is higher', () => {
    renderWithProviders(<ProductCard product={mockProduct} />);

    // 1 - 29.99/39.99 ≈ 25%
    expect(screen.getByText(/-25%/)).toBeInTheDocument();
  });

  it('shows seller name', () => {
    renderWithProviders(<ProductCard product={mockProduct} />);
    expect(screen.getByText(/TechWorld Store/)).toBeInTheDocument();
  });

  it('shows "Out of stock" badge when no inventory', () => {
    const outOfStock = { ...mockProduct, variants: [{ inventory: { quantity: 0 } }] };
    renderWithProviders(<ProductCard product={outOfStock} />);
    expect(screen.getByText('Out of stock')).toBeInTheDocument();
  });

  it('renders rating with review count', () => {
    renderWithProviders(<ProductCard product={mockProduct} />);
    expect(screen.getByText('(120)')).toBeInTheDocument();
  });

  it('links to the correct product detail page', () => {
    renderWithProviders(<ProductCard product={mockProduct} />);
    const link = screen.getByRole('link');
    expect(link).toHaveAttribute('href', '/products/classic-cotton-tshirt');
  });
});
