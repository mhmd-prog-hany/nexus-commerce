# Architecture Documentation

## Overview

Nexus Commerce follows **Clean Architecture** and **Domain-Driven Design** principles within a **Turborepo monorepo**. The system is split into two deployable applications (`api`, `web`) sharing a `shared-types` package as the single source of truth for enums and cross-cutting types.

---

## Backend Architecture (NestJS)

### Layering

Each domain module follows a consistent layering pattern:

```
modules/<domain>/
├── <domain>.module.ts       # DI wiring
├── <domain>.controller.ts   # HTTP layer — routing, Swagger, guards
├── <domain>.service.ts      # Business logic — orchestration, validation
├── <domain>.repository.ts   # Data access (where extracted)
└── dto/                      # Request/response contracts with class-validator
```

**Controllers** never touch Prisma directly. They delegate to services, which encapsulate all business rules. This keeps HTTP concerns (status codes, headers, pagination) separate from domain logic (inventory reservation, coupon validation, order state transitions).

### Dependency Injection & Module Boundaries

NestJS's DI container is used to enforce module boundaries — e.g., `CheckoutModule` imports `CartModule`, `OrdersModule`, and `PaymentsModule`, but `ProductsModule` has no dependency on `OrdersModule`. This prevents circular dependencies and keeps each domain independently testable.

### Repository Pattern

`PrismaService` is the only component that talks to PostgreSQL. It's injected into services via Nest's `@Global()` `PrismaModule`. This means:

- Swapping ORMs only requires changing `PrismaService` and service-layer queries — DTOs and controllers are unaffected
- Soft-delete logic for `Product` is implemented once, in Prisma middleware (`$use`), rather than repeated in every service method

### Cross-Cutting Concerns

| Concern | Implementation |
|---|---|
| Authentication | `JwtAuthGuard` (global) + `@Public()` decorator for opt-out |
| Authorization | `RolesGuard` (global) + `@Roles()`, `@AdminOnly()`, `@SellerOnly()` decorators |
| Response shape | `TransformResponseInterceptor` wraps all responses in `{ success, data, timestamp }` |
| Error handling | `GlobalExceptionFilter` converts Prisma errors, validation errors, and HTTP exceptions into a consistent `{ success: false, error: { code, message } }` shape |
| Audit logging | `AuditService.log()` called explicitly from admin actions (ban, approve, status change) to capture before/after state |
| Rate limiting | `@nestjs/throttler` global default + per-route `@Throttle()` overrides on auth endpoints |

### Strategy Pattern: Payment Providers

```typescript
export interface IPaymentProvider {
  createCheckoutSession(params: CreateSessionParams): Promise<CheckoutSession>;
  constructWebhookEvent(payload: Buffer, signature: string): Promise<WebhookEvent>;
  refund(paymentId: string, amount?: number): Promise<void>;
}
```

`StripeService` implements this interface. `PaymentsService` (the orchestrator) depends on the interface, not the concrete class. Adding Paymob means:

1. Create `PaymobService implements IPaymentProvider`
2. Register it in `PaymentsModule`
3. Inject it conditionally based on `order.currency` or seller region

No changes to `CheckoutService`, `OrdersService`, or any controller.

### State Machine: Order Lifecycle

`OrdersService` enforces valid status transitions via a lookup table:

```typescript
const VALID_TRANSITIONS: Partial<Record<OrderStatus, OrderStatus[]>> = {
  PENDING: [PAID, CANCELLED],
  PAID: [PROCESSING, REFUNDED],
  PROCESSING: [SHIPPED, CANCELLED],
  SHIPPED: [DELIVERED],
  DELIVERED: [REFUNDED, PARTIALLY_REFUNDED],
};
```

Any attempted transition outside this table throws `BadRequestException`. This prevents invalid states like `DELIVERED → PENDING` regardless of which admin action triggers it.

### Inventory Reservation Flow

1. **Checkout initiation**: `OrdersService.createFromCheckout()` atomically increments `reservedQuantity` for each variant inside a Prisma transaction. If any variant lacks sufficient `quantity - reservedQuantity`, the entire transaction rolls back.
2. **Order shipped**: `quantity` is decremented and `reservedQuantity` released — stock is now permanently deducted, with an `InventoryHistory` record for audit.
3. **Order cancelled** (while PENDING): `reservedQuantity` is released back without touching `quantity`.

This two-phase approach prevents overselling during the payment window without prematurely deducting stock for orders that never complete payment.

---

## Frontend Architecture (Next.js 15)

### Route Groups

```
app/
├── (auth)/         # /login, /register — no shared layout chrome
├── (storefront)/   # /, /search, /products/[slug], /cart, /checkout
├── (account)/      # /account/orders, /account/wishlist — customer-only
├── (seller)/       # /seller/dashboard — seller + admin
└── (admin)/        # /admin/* — admin only
```

Route groups allow each area to have its own layout (e.g., `(seller)` and `(admin)` get sidebar navigation; `(storefront)` gets the public Navbar/Footer) without affecting the URL structure.

### State Management Split

| State type | Tool | Examples |
|---|---|---|
| Server state (cached, revalidated) | TanStack Query | products, orders, analytics |
| Client/UI state (ephemeral) | Zustand | cart drawer open/close, theme |
| Persisted client state | Zustand + `persist` middleware | auth tokens, cart items (offline-first) |
| Form state | React Hook Form + Zod | login, register, checkout forms |

### Optimistic Updates

Cart mutations (`useUpdateCartItem`, `useRemoveCartItem`) use TanStack Query's `onMutate` to update the Zustand cart store **before** the network request resolves, then reconcile via `onSettled`. This makes quantity +/- buttons feel instant while staying eventually consistent with the server.

### Guest Cart → User Cart Merge

1. Anonymous users get a `guestSessionId` (UUID) stored in `localStorage`, sent as `X-Session-Id` header
2. Cart items are stored in Redis under `cart:guest:{sessionId}` as a hash
3. On login, `useLogin` triggers `POST /cart/merge` with the session ID
4. `CartService.mergeGuestCart()` reads the Redis hash, calls `addToUserCart()` for each item (re-validating stock), then clears the guest hash

This avoids losing a user's cart when they create an account mid-session — a common e-commerce conversion killer.

### Role-Based Route Protection

`<SellerGuard>` / `<AdminGuard>` components wrap protected pages, checking `useAuthStore().user.role` client-side and redirecting via `useRouter().replace()`. The API independently enforces the same rules via `RolesGuard` — the frontend guard is a UX optimization, not the security boundary.

---

## Data Flow: Checkout → Payment → Fulfillment

```
1. Client: POST /checkout/session { shippingAddressId, couponCode }
2. CheckoutService.initiateCheckout():
   a. validateCart() — re-checks stock, prices, coupon validity
   b. OrdersService.createFromCheckout() — reserves inventory, creates Order (PENDING)
   c. CartService.clearUserCart()
   d. PaymentsService.createCheckoutSession() — creates Stripe session, Payment (PENDING)
3. Client redirected to Stripe Checkout
4. Stripe sends `checkout.session.completed` webhook
5. PaymentsController.handleWebhook() (raw body, signature-verified)
   → PaymentsService.handlePaymentSucceeded()
   → OrdersService.markPaid() — Order: PENDING → PAID, Payment: PENDING → SUCCEEDED
   → NotificationsService — sends confirmation email
6. Seller/Admin: PATCH /admin/orders/:id/status { status: SHIPPED }
   → Inventory deducted, sold count incremented, seller revenue updated
```

---

## Why These Choices

| Decision | Rationale |
|---|---|
| Turborepo monorepo | Shared types between API/web without publishing packages; single CI pipeline; incremental builds |
| Prisma over TypeORM | Type-safe queries, superior migration DX, no decorator coupling between domain models and ORM |
| Redis for guest carts | Sub-5ms reads on a hot path; natural TTL for abandoned carts; atomic hash operations for merge |
| Soft deletes via middleware | Centralizes the rule in one place (`PrismaService`) instead of scattering `where: { isDeleted: false }` across 20+ queries |
| Refresh token families | Detects token theft: if an attacker replays a stolen (already-rotated) token, the whole family is revoked, logging out the legitimate user too — a deliberate trade-off favoring security over convenience |
| App Router + Server Components | Smaller client bundles for static content (category lists, footers); Client Components reserved for interactivity (cart, forms, charts) |
