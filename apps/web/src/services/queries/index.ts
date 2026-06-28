import {
  useQuery,
  useMutation,
  useInfiniteQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { apiClient } from '@/lib/api-client';
import { useAuthStore } from '@/store/auth.store';
import { useCartStore } from '@/store/cart.store';

// ── Query key factory ─────────────────────────────────────────────────────
export const queryKeys = {
  auth: { me: ['auth', 'me'] },
  products: {
    all: (params?: Record<string, unknown>) => ['products', params],
    detail: (slug: string) => ['products', slug],
    reviews: (id: string) => ['products', id, 'reviews'],
  },
  search: (params?: Record<string, unknown>) => ['search', params],
  cart: ['cart'],
  wishlist: ['wishlist'],
  orders: {
    all: (params?: Record<string, unknown>) => ['orders', params],
    detail: (id: string) => ['orders', id],
  },
  seller: {
    me: ['seller', 'me'],
    analytics: (days?: number) => ['seller', 'analytics', days],
    orders: (params?: Record<string, unknown>) => ['seller', 'orders', params],
    inventory: ['seller', 'inventory'],
    topProducts: ['seller', 'top-products'],
  },
  admin: {
    users: (params?: Record<string, unknown>) => ['admin', 'users', params],
    sellers: (params?: Record<string, unknown>) => ['admin', 'sellers', params],
    orders: (params?: Record<string, unknown>) => ['admin', 'orders', params],
    products: (params?: Record<string, unknown>) => ['admin', 'products', params],
    analytics: (days?: number) => ['admin', 'analytics', days],
  },
  categories: ['categories'],
};

// ── Auth ──────────────────────────────────────────────────────────────────
export function useLogin() {
  const { setUser } = useAuthStore();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: { email: string; password: string }) =>
      apiClient.post('/auth/login', data).then((r) => r.data.data),
    onSuccess: (data) => {
      setUser(data.user, data.tokens);
      qc.invalidateQueries({ queryKey: queryKeys.cart });
    },
  });
}

export function useRegister() {
  return useMutation({
    mutationFn: (data: {
      email: string;
      password: string;
      firstName: string;
      lastName: string;
    }) => apiClient.post('/auth/register', data).then((r) => r.data.data),
  });
}

export function useLogout() {
  const { logout } = useAuthStore();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (refreshToken: string) =>
      apiClient.post('/auth/logout', { refreshToken }),
    onSettled: () => {
      logout();
      qc.clear();
    },
  });
}

// ── Products ──────────────────────────────────────────────────────────────
export function useProducts(params?: Record<string, unknown>) {
  return useQuery({
    queryKey: queryKeys.products.all(params),
    queryFn: () =>
      apiClient.get('/products', { params }).then((r) => r.data.data),
  });
}

export function useProduct(slug: string) {
  return useQuery({
    queryKey: queryKeys.products.detail(slug),
    queryFn: () =>
      apiClient.get(`/products/${slug}`).then((r) => r.data.data),
    enabled: !!slug,
  });
}

export function useInfiniteProducts(params?: Record<string, unknown>) {
  return useInfiniteQuery({
    queryKey: queryKeys.search(params),
    queryFn: ({ pageParam = 1 }) =>
      apiClient
        .get('/search', { params: { ...params, page: pageParam } })
        .then((r) => r.data.data),
    initialPageParam: 1,
    getNextPageParam: (last: { meta: { hasNextPage: boolean; page: number } }) =>
      last.meta.hasNextPage ? last.meta.page + 1 : undefined,
  });
}

export function useCategories() {
  return useQuery({
    queryKey: queryKeys.categories,
    queryFn: () =>
      apiClient.get('/products/categories').then((r) => r.data.data),
    staleTime: 1000 * 60 * 10,
  });
}

export function useProductReviews(productId: string) {
  return useQuery({
    queryKey: queryKeys.products.reviews(productId),
    queryFn: () =>
      apiClient.get(`/products/${productId}/reviews`).then((r) => r.data.data),
    enabled: !!productId,
  });
}

// ── Cart ──────────────────────────────────────────────────────────────────
export function useCart() {
  const { setCart } = useCartStore();
  return useQuery({
    queryKey: queryKeys.cart,
    queryFn: () =>
      apiClient.get('/cart').then((r) => {
        const data = r.data.data;
        setCart(data.items ?? [], data.subtotal ?? 0);
        return data;
      }),
    staleTime: 0,
  });
}

export function useAddToCart() {
  const qc = useQueryClient();
  const { addItem, openCart } = useCartStore();
  return useMutation({
    mutationFn: (data: { productId: string; variantId?: string; quantity: number }) =>
      apiClient.post('/cart/items', data).then((r) => r.data.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.cart });
      openCart();
    },
  });
}

export function useUpdateCartItem() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, quantity }: { id: string; quantity: number }) =>
      apiClient.patch(`/cart/items/${id}`, { quantity }).then((r) => r.data.data),
    onMutate: async ({ id, quantity }) => {
      await qc.cancelQueries({ queryKey: queryKeys.cart });
      const previous = qc.getQueryData(queryKeys.cart);
      useCartStore.getState().updateQuantity(id, quantity);
      return { previous };
    },
    onError: (_err, _vars, ctx) => {
      if (ctx?.previous) qc.setQueryData(queryKeys.cart, ctx.previous);
    },
    onSettled: () => qc.invalidateQueries({ queryKey: queryKeys.cart }),
  });
}

export function useRemoveCartItem() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      apiClient.delete(`/cart/items/${id}`),
    onMutate: async (id) => {
      await qc.cancelQueries({ queryKey: queryKeys.cart });
      useCartStore.getState().removeItem(id);
    },
    onSettled: () => qc.invalidateQueries({ queryKey: queryKeys.cart }),
  });
}

// ── Wishlist ──────────────────────────────────────────────────────────────
export function useWishlist() {
  return useQuery({
    queryKey: queryKeys.wishlist,
    queryFn: () => apiClient.get('/wishlist').then((r) => r.data.data),
  });
}

export function useToggleWishlist() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      productId,
      isInWishlist,
    }: { productId: string; isInWishlist: boolean }) =>
      isInWishlist
        ? apiClient.delete(`/wishlist/${productId}`)
        : apiClient.post(`/wishlist/${productId}`),
    onSettled: () => qc.invalidateQueries({ queryKey: queryKeys.wishlist }),
  });
}

// ── Orders ────────────────────────────────────────────────────────────────
export function useOrders(params?: Record<string, unknown>) {
  return useQuery({
    queryKey: queryKeys.orders.all(params),
    queryFn: () =>
      apiClient.get('/orders', { params }).then((r) => r.data.data),
  });
}

export function useOrder(id: string) {
  return useQuery({
    queryKey: queryKeys.orders.detail(id),
    queryFn: () => apiClient.get(`/orders/${id}`).then((r) => r.data.data),
    enabled: !!id,
  });
}

// ── Checkout ──────────────────────────────────────────────────────────────
export function useInitiateCheckout() {
  return useMutation({
    mutationFn: (data: { shippingAddressId: string; couponCode?: string }) =>
      apiClient.post('/checkout/session', data).then((r) => r.data.data),
    onSuccess: (data) => {
      if (data.checkoutUrl) {
        window.location.href = data.checkoutUrl;
      }
    },
  });
}

export function useApplyCoupon() {
  return useMutation({
    mutationFn: (data: { code: string; subtotal: number }) =>
      apiClient.post('/checkout/coupon/apply', data).then((r) => r.data.data),
  });
}

// ── Profile ───────────────────────────────────────────────────────────────
export function useProfile() {
  return useQuery({
    queryKey: queryKeys.auth.me,
    queryFn: () => apiClient.get('/users/me').then((r) => r.data.data),
  });
}

export function useUpdateProfile() {
  const qc = useQueryClient();
  const { updateUser } = useAuthStore();
  return useMutation({
    mutationFn: (data: { firstName?: string; lastName?: string }) =>
      apiClient.patch('/users/me', data).then((r) => r.data.data),
    onSuccess: (data) => {
      updateUser(data);
      qc.invalidateQueries({ queryKey: queryKeys.auth.me });
    },
  });
}

export function useAddresses() {
  return useQuery({
    queryKey: ['addresses'],
    queryFn: () => apiClient.get('/users/me/addresses').then((r) => r.data.data),
  });
}

// ── Seller ────────────────────────────────────────────────────────────────
export function useSellerStore() {
  return useQuery({
    queryKey: queryKeys.seller.me,
    queryFn: () => apiClient.get('/sellers/me').then((r) => r.data.data),
  });
}

export function useSellerRevenue(days = 30) {
  return useQuery({
    queryKey: queryKeys.seller.analytics(days),
    queryFn: () =>
      apiClient
        .get('/sellers/me/analytics/revenue', { params: { days } })
        .then((r) => r.data.data),
  });
}

export function useSellerTopProducts() {
  return useQuery({
    queryKey: queryKeys.seller.topProducts,
    queryFn: () =>
      apiClient.get('/sellers/me/analytics/top-products').then((r) => r.data.data),
  });
}

export function useSellerInventory() {
  return useQuery({
    queryKey: queryKeys.seller.inventory,
    queryFn: () =>
      apiClient.get('/sellers/me/inventory').then((r) => r.data.data),
  });
}

// ── Admin ─────────────────────────────────────────────────────────────────
export function useAdminAnalytics(days = 30) {
  return useQuery({
    queryKey: queryKeys.admin.analytics(days),
    queryFn: () =>
      apiClient
        .get('/admin/analytics/overview', { params: { days } })
        .then((r) => r.data.data),
  });
}

export function useAdminRevenueChart(days = 30) {
  return useQuery({
    queryKey: ['admin', 'revenue', days],
    queryFn: () =>
      apiClient
        .get('/admin/analytics/revenue', { params: { days } })
        .then((r) => r.data.data),
  });
}

export function useAdminUsers(params?: Record<string, unknown>) {
  return useQuery({
    queryKey: queryKeys.admin.users(params),
    queryFn: () =>
      apiClient.get('/admin/users', { params }).then((r) => r.data.data),
  });
}

export function useBanUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      apiClient.patch(`/admin/users/${id}/ban`, { reason }).then((r) => r.data.data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin', 'users'] }),
  });
}

export function useAdminOrders(params?: Record<string, unknown>) {
  return useQuery({
    queryKey: queryKeys.admin.orders(params),
    queryFn: () =>
      apiClient.get('/admin/orders', { params }).then((r) => r.data.data),
  });
}

export function useAdminSellers(params?: Record<string, unknown>) {
  return useQuery({
    queryKey: queryKeys.admin.sellers(params),
    queryFn: () =>
      apiClient.get('/sellers', { params }).then((r) => r.data.data),
  });
}

export function useApproveSeller() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      apiClient.patch(`/sellers/${id}/approve`).then((r) => r.data.data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin', 'sellers'] }),
  });
}
