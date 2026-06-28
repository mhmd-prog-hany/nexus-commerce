import { PaginatedResponse, PaginationMeta } from '@nexus/shared-types';
import * as crypto from 'crypto';

// ── Pagination ────────────────────────────────────────────────────────────

export interface PaginationParams {
  page?: number;
  limit?: number;
}

export interface PrismaSkipTake {
  skip: number;
  take: number;
}

export function getPaginationParams(params: PaginationParams): PrismaSkipTake {
  const page = Math.max(1, params.page ?? 1);
  const limit = Math.min(100, Math.max(1, params.limit ?? 20));
  return { skip: (page - 1) * limit, take: limit };
}

export function buildPaginatedResponse<T>(
  items: T[],
  total: number,
  params: PaginationParams,
): PaginatedResponse<T> {
  const page = Math.max(1, params.page ?? 1);
  const limit = Math.min(100, Math.max(1, params.limit ?? 20));
  const totalPages = Math.ceil(total / limit);

  const meta: PaginationMeta = {
    total,
    page,
    limit,
    totalPages,
    hasNextPage: page < totalPages,
    hasPreviousPage: page > 1,
  };

  return { items, meta };
}

// ── Slug generation ───────────────────────────────────────────────────────

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, '')
    .replace(/[\s_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function uniqueSlug(base: string): string {
  const suffix = crypto.randomBytes(3).toString('hex');
  return `${slugify(base)}-${suffix}`;
}

// ── Order number generation ───────────────────────────────────────────────

export function generateOrderNumber(): string {
  const date = new Date();
  const year = date.getFullYear();
  const random = Math.floor(100000 + Math.random() * 900000);
  return `NX-${year}-${random}`;
}

// ── Hashing ───────────────────────────────────────────────────────────────

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function generateSecureToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString('hex');
}

export function generateOtp(length = 6): string {
  const digits = '0123456789';
  let otp = '';
  const randomBytes = crypto.randomBytes(length);
  for (let i = 0; i < length; i++) {
    otp += digits[randomBytes[i] % 10];
  }
  return otp;
}

// ── Price calculations ────────────────────────────────────────────────────

export function roundToTwoDecimals(value: number): number {
  return Math.round(value * 100) / 100;
}

export function calculateTax(subtotal: number, taxRate: number): number {
  return roundToTwoDecimals(subtotal * taxRate);
}

export function calculateDiscount(
  subtotal: number,
  type: 'PERCENTAGE' | 'FIXED_AMOUNT' | 'FREE_SHIPPING',
  value: number,
): number {
  if (type === 'PERCENTAGE') {
    return roundToTwoDecimals(subtotal * (value / 100));
  }
  if (type === 'FIXED_AMOUNT') {
    return roundToTwoDecimals(Math.min(value, subtotal));
  }
  return 0; // FREE_SHIPPING handled separately
}

// ── String utils ──────────────────────────────────────────────────────────

export function maskEmail(email: string): string {
  const [local, domain] = email.split('@');
  const masked =
    local.length <= 2
      ? local[0] + '*'
      : local[0] + '*'.repeat(local.length - 2) + local[local.length - 1];
  return `${masked}@${domain}`;
}

// ── Type guard ────────────────────────────────────────────────────────────

export function isNonNullable<T>(value: T): value is NonNullable<T> {
  return value !== null && value !== undefined;
}
