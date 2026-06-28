# Nexus Commerce

**Enterprise Multi-Vendor E-Commerce Platform**

A production-grade, full-stack marketplace built with Next.js 15, NestJS, PostgreSQL, Redis, and Stripe. Designed using Clean Architecture, Domain-Driven Design, and SOLID principles — built to the standard of a real SaaS product, not a tutorial.

---

## Features

- **Multi-role platform**: Customer, Seller, and Admin experiences
- **Authentication**: JWT access/refresh tokens with rotation + reuse detection, email verification, password reset, account locking, RBAC
- **Product catalog**: Variants (size/color/material), SKUs, categories, soft deletes, Cloudinary image management
- **Search**: Full-text search with filters (price, rating, category, seller), sorting, Redis-cached results
- **Cart**: Guest carts (Redis) + authenticated carts (PostgreSQL) with seamless merge on login
- **Checkout**: Coupons, tax calculation, shipping rules, Stripe Checkout Sessions + webhooks
- **Orders**: Full lifecycle state machine (Pending → Paid → Processing → Shipped → Delivered / Cancelled / Refunded)
- **Reviews**: Verified-purchase enforcement, duplicate prevention, rating aggregation
- **Inventory**: Stock reservation, low-stock alerts, inventory history audit trail
- **Seller dashboard**: Revenue charts, top products, order management, inventory overview
- **Admin panel**: User/seller/product/order management, platform analytics, audit logs, coupon management
- **Notifications**: Transactional email system with branded HTML templates

---

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend | Next.js 15, React 19, TypeScript, Tailwind CSS, Shadcn/UI, Zustand, TanStack Query, React Hook Form, Zod, Framer Motion |
| Backend | NestJS, TypeScript, Clean Architecture, Repository Pattern |
| Database | PostgreSQL + Prisma ORM |
| Cache/Queue | Redis (cart, sessions, rate limiting, caching) |
| Storage | Cloudinary |
| Payments | Stripe (Paymob-ready via `IPaymentProvider` interface) |
| Testing | Jest, Supertest, Vitest, React Testing Library |
| DevOps | Docker, Docker Compose, GitHub Actions, Nginx |

---

## Project Structure

```
nexus-commerce/
├── apps/
│   ├── api/              # NestJS backend
│   │   ├── prisma/       # Database schema, migrations, seed
│   │   └── src/
│   │       ├── common/   # Guards, decorators, filters, interceptors
│   │       ├── config/   # Environment validation & typed config
│   │       ├── database/ # Prisma service (soft-delete middleware)
│   │       ├── redis/    # Redis service (cart, cache, OTP)
│   │       └── modules/  # 17 domain modules (auth, products, orders, etc.)
│   └── web/               # Next.js frontend
│       └── src/
│           ├── app/       # App Router: storefront, account, seller, admin
│           ├── components/
│           ├── store/      # Zustand: auth, cart
│           ├── services/queries/ # TanStack Query hooks
│           └── lib/        # API client, utils
├── packages/
│   └── shared-types/      # Shared enums & DTOs (used by both apps)
├── infrastructure/
│   ├── docker/            # Multi-stage Dockerfiles
│   └── nginx/             # Production reverse proxy config
└── .github/workflows/     # CI/CD pipeline
```

---

## Quick Start

### Prerequisites

- Node.js 20+
- pnpm 9+
- Docker & Docker Compose
- Stripe account (test mode)
- Cloudinary account
- SMTP credentials (Mailtrap recommended for development)

### 1. Clone & Install

```bash
git clone <repo-url> nexus-commerce
cd nexus-commerce
pnpm install
```

### 2. Configure Environment

```bash
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env.local
```

Edit `apps/api/.env` and fill in:
- `JWT_ACCESS_SECRET` / `JWT_REFRESH_SECRET` — generate with `openssl rand -hex 32`
- `CLOUDINARY_*` — from your Cloudinary dashboard
- `STRIPE_SECRET_KEY` / `STRIPE_WEBHOOK_SECRET` — from your Stripe dashboard
- `SMTP_*` — from Mailtrap or your email provider

### 3. Start Infrastructure

```bash
docker compose up -d postgres redis
```

### 4. Run Migrations & Seed

```bash
pnpm --filter @nexus/api db:generate
pnpm --filter @nexus/api db:migrate
pnpm --filter @nexus/api db:seed
```

This creates demo accounts:
| Role | Email | Password |
|---|---|---|
| Admin | admin@nexuscommerce.com | Admin@123456 |
| Seller | seller@example.com | Seller@123456 |
| Customer | customer@example.com | Customer@123456 |

### 5. Run the Apps

```bash
pnpm dev
```

- API: http://localhost:4000/api/v1
- Swagger Docs: http://localhost:4000/api/docs
- Web: http://localhost:3000

### 6. Stripe Webhooks (local development)

```bash
stripe listen --forward-to localhost:4000/api/v1/payments/webhook
```

---

## Docker Setup

```bash
docker compose up --build
```

Spins up Postgres, Redis, the API, and the web app together.

---

## Testing

```bash
# Backend unit + integration tests (Jest)
pnpm --filter @nexus/api test

# Backend E2E tests (Supertest)
pnpm --filter @nexus/api test:e2e

# Frontend unit tests (Vitest)
pnpm --filter @nexus/web test

# Coverage
pnpm --filter @nexus/api test -- --coverage
```

Target coverage: **80%+** across services, guards, and critical business logic (auth, cart, orders, checkout).

---

## Security

- **Password hashing**: bcrypt, cost factor 12
- **Refresh token rotation**: Family-based reuse detection — if a revoked token is replayed, the entire token family is invalidated
- **Account locking**: 5 failed login attempts → 30-minute lockout
- **Rate limiting**: Per-route throttling (auth endpoints: 5-10 req/min)
- **RBAC**: `@Roles()` decorator + `RolesGuard`, enforced platform-wide
- **Input validation**: `class-validator` DTOs with `whitelist: true, forbidNonWhitelisted: true`
- **Headers**: Helmet (CSP, XSS protection, frame options)
- **SQL injection**: Prevented via Prisma's parameterized queries
- **Webhook verification**: Stripe signature validation on raw request body

See `apps/api/src/common/guards`, `apps/api/src/modules/auth` for implementation details.

---

## Payments

Stripe Checkout Sessions are used for payment collection. The `IPaymentProvider` interface (in `apps/api/src/modules/payments/payments.service.ts`) abstracts the payment gateway:

```typescript
export interface IPaymentProvider {
  createCheckoutSession(params: CreateSessionParams): Promise<CheckoutSession>;
  constructWebhookEvent(payload: Buffer, signature: string): Promise<WebhookEvent>;
  refund(paymentId: string, amount?: number): Promise<void>;
}
```

To add Paymob, implement this interface in a new `PaymobService` and swap the provider in `PaymentsModule` — no changes needed to checkout or order logic.

---

## Database Schema

15 core tables modeled with Prisma:

`users`, `sellers`, `products`, `product_variants`, `categories`, `inventory`, `orders`, `order_items`, `payments`, `refunds`, `reviews`, `coupons`, `cart_items`, `wishlist_items`, `audit_logs`, `notifications`, `addresses`

Full schema: `apps/api/prisma/schema.prisma`

---

## API Documentation

Interactive Swagger UI is available at `/api/docs` when running in development. All endpoints are documented with request/response schemas, validation rules, and authentication requirements.

---

## Deployment

See [`docs/DEPLOYMENT.md`](./docs/DEPLOYMENT.md) for the full production deployment guide, including:

- Production Docker Compose setup
- Nginx reverse proxy with SSL, rate limiting, and Stripe webhook passthrough
- GitHub Actions CI/CD pipeline
- Database migration strategy
- Environment hardening checklist

---

## License

MIT
