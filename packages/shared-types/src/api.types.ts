// ─────────────────────────────────────────────
// API Response Envelope
// ─────────────────────────────────────────────
export interface ApiResponse<T> {
  success: boolean;
  data: T;
  message?: string;
  timestamp: string;
}

export interface ApiErrorResponse {
  success: false;
  error: {
    code: string;
    message: string;
    details?: Record<string, string[]>;
  };
  timestamp: string;
  path: string;
}

// ─────────────────────────────────────────────
// Pagination
// ─────────────────────────────────────────────
export interface PaginationMeta {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPreviousPage: boolean;
}

export interface PaginatedResponse<T> {
  items: T[];
  meta: PaginationMeta;
}

// ─────────────────────────────────────────────
// Sort & Filter
// ─────────────────────────────────────────────
export type SortOrder = 'asc' | 'desc';

export interface PaginationQuery {
  page?: number;
  limit?: number;
}

// ─────────────────────────────────────────────
// Product Search
// ─────────────────────────────────────────────
export type ProductSortField =
  | 'newest'
  | 'price_asc'
  | 'price_desc'
  | 'popular'
  | 'rating';

export interface ProductSearchQuery extends PaginationQuery {
  q?: string;
  categoryId?: string;
  sellerId?: string;
  minPrice?: number;
  maxPrice?: number;
  minRating?: number;
  inStock?: boolean;
  sort?: ProductSortField;
}

// ─────────────────────────────────────────────
// Address
// ─────────────────────────────────────────────
export interface AddressDto {
  label?: string;
  line1: string;
  line2?: string;
  city: string;
  state: string;
  country: string;
  postalCode: string;
  isDefault?: boolean;
}
