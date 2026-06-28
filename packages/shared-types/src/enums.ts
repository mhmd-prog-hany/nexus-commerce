// ─────────────────────────────────────────────
// User & Auth
// ─────────────────────────────────────────────
export enum UserRole {
  CUSTOMER = 'CUSTOMER',
  SELLER = 'SELLER',
  ADMIN = 'ADMIN',
}

export enum SellerStatus {
  PENDING = 'PENDING',
  APPROVED = 'APPROVED',
  SUSPENDED = 'SUSPENDED',
  REJECTED = 'REJECTED',
}

// ─────────────────────────────────────────────
// Products
// ─────────────────────────────────────────────
export enum ProductStatus {
  DRAFT = 'DRAFT',
  PENDING_REVIEW = 'PENDING_REVIEW',
  ACTIVE = 'ACTIVE',
  REJECTED = 'REJECTED',
  ARCHIVED = 'ARCHIVED',
}

// ─────────────────────────────────────────────
// Orders
// ─────────────────────────────────────────────
export enum OrderStatus {
  PENDING = 'PENDING',
  PAID = 'PAID',
  PROCESSING = 'PROCESSING',
  SHIPPED = 'SHIPPED',
  DELIVERED = 'DELIVERED',
  CANCELLED = 'CANCELLED',
  REFUNDED = 'REFUNDED',
  PARTIALLY_REFUNDED = 'PARTIALLY_REFUNDED',
}

// ─────────────────────────────────────────────
// Payments
// ─────────────────────────────────────────────
export enum PaymentStatus {
  PENDING = 'PENDING',
  SUCCEEDED = 'SUCCEEDED',
  FAILED = 'FAILED',
  REFUNDED = 'REFUNDED',
  PARTIALLY_REFUNDED = 'PARTIALLY_REFUNDED',
  CANCELLED = 'CANCELLED',
}

export enum PaymentProvider {
  STRIPE = 'STRIPE',
  PAYMOB = 'PAYMOB',
}

// ─────────────────────────────────────────────
// Coupons
// ─────────────────────────────────────────────
export enum CouponType {
  PERCENTAGE = 'PERCENTAGE',
  FIXED_AMOUNT = 'FIXED_AMOUNT',
  FREE_SHIPPING = 'FREE_SHIPPING',
}

// ─────────────────────────────────────────────
// Notifications
// ─────────────────────────────────────────────
export enum NotificationType {
  ORDER_CREATED = 'ORDER_CREATED',
  ORDER_STATUS_UPDATED = 'ORDER_STATUS_UPDATED',
  PAYMENT_SUCCEEDED = 'PAYMENT_SUCCEEDED',
  PAYMENT_FAILED = 'PAYMENT_FAILED',
  SHIPMENT_UPDATED = 'SHIPMENT_UPDATED',
  REFUND_INITIATED = 'REFUND_INITIATED',
  REFUND_COMPLETED = 'REFUND_COMPLETED',
  LOW_STOCK_ALERT = 'LOW_STOCK_ALERT',
  SELLER_APPROVED = 'SELLER_APPROVED',
  SELLER_SUSPENDED = 'SELLER_SUSPENDED',
  PRODUCT_APPROVED = 'PRODUCT_APPROVED',
  PRODUCT_REJECTED = 'PRODUCT_REJECTED',
  REVIEW_RECEIVED = 'REVIEW_RECEIVED',
  ACCOUNT_LOCKED = 'ACCOUNT_LOCKED',
  EMAIL_VERIFICATION = 'EMAIL_VERIFICATION',
  PASSWORD_RESET = 'PASSWORD_RESET',
}

// ─────────────────────────────────────────────
// Audit
// ─────────────────────────────────────────────
export enum AuditAction {
  CREATED = 'CREATED',
  UPDATED = 'UPDATED',
  DELETED = 'DELETED',
  BANNED = 'BANNED',
  UNBANNED = 'UNBANNED',
  APPROVED = 'APPROVED',
  REJECTED = 'REJECTED',
  SUSPENDED = 'SUSPENDED',
  REFUNDED = 'REFUNDED',
  STATUS_CHANGED = 'STATUS_CHANGED',
}

export enum AuditEntityType {
  USER = 'USER',
  SELLER = 'SELLER',
  PRODUCT = 'PRODUCT',
  ORDER = 'ORDER',
  REVIEW = 'REVIEW',
  COUPON = 'COUPON',
  PAYMENT = 'PAYMENT',
}
