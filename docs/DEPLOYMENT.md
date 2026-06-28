# Deployment Guide

## Production Architecture

```
Internet → Nginx (SSL termination, rate limiting) → [Next.js, NestJS] → [PostgreSQL, Redis]
```

All application traffic passes through Nginx, which handles SSL, security headers, rate limiting, and routes `/api/*` to NestJS and everything else to Next.js.

---

## 1. Server Requirements

- Ubuntu 22.04 LTS (or similar)
- Docker 24+ and Docker Compose v2
- 2 vCPU / 4GB RAM minimum (4 vCPU / 8GB recommended for production traffic)
- Domain name with DNS pointed to the server
- SSL certificate (Let's Encrypt via Certbot recommended)

---

## 2. Initial Server Setup

```bash
# Install Docker
curl -fsSL https://get.docker.com | sh

# Clone the repository
git clone <repo-url> /opt/nexus-commerce
cd /opt/nexus-commerce
```

---

## 3. Environment Configuration

Create production environment files:

```bash
cp apps/api/.env.example apps/api/.env.production
cp apps/web/.env.example apps/web/.env.production
```

### `apps/api/.env.production` — critical changes from development:

```bash
NODE_ENV=production
API_URL=https://api.nexuscommerce.com
WEB_URL=https://nexuscommerce.com
CORS_ORIGINS=https://nexuscommerce.com

DATABASE_URL=postgresql://nexus:STRONG_PASSWORD@postgres:5432/nexus_commerce
REDIS_HOST=redis
REDIS_PASSWORD=STRONG_REDIS_PASSWORD

# Generate fresh secrets — never reuse development secrets
JWT_ACCESS_SECRET=$(openssl rand -hex 32)
JWT_REFRESH_SECRET=$(openssl rand -hex 32)

STRIPE_SECRET_KEY=sk_live_...
STRIPE_WEBHOOK_SECRET=whsec_...  # from Stripe Dashboard → Webhooks (production endpoint)
```

### `apps/web/.env.production`:

```bash
NEXT_PUBLIC_API_URL=https://nexuscommerce.com/api/v1
```

### Top-level `.env` (referenced by `docker-compose.prod.yml`):

```bash
POSTGRES_USER=nexus
POSTGRES_PASSWORD=STRONG_PASSWORD
POSTGRES_DB=nexus_commerce
REDIS_PASSWORD=STRONG_REDIS_PASSWORD
```

---

## 4. SSL Certificates

```bash
# Using certbot (standalone mode, before starting nginx)
sudo certbot certonly --standalone -d nexuscommerce.com -d www.nexuscommerce.com

# Copy certs to nginx volume
sudo cp /etc/letsencrypt/live/nexuscommerce.com/fullchain.pem infrastructure/nginx/ssl/
sudo cp /etc/letsencrypt/live/nexuscommerce.com/privkey.pem infrastructure/nginx/ssl/
```

Set up auto-renewal via cron:

```bash
0 3 * * * certbot renew --quiet && docker compose -f docker-compose.prod.yml restart nginx
```

---

## 5. Build & Launch

```bash
docker compose -f docker-compose.prod.yml build
docker compose -f docker-compose.prod.yml up -d
```

---

## 6. Database Migration

```bash
docker compose -f docker-compose.prod.yml exec api pnpm --filter @nexus/api db:migrate:prod
```

This runs `prisma migrate deploy` — applies pending migrations without prompting (safe for CI/CD).

**Do not run `db:seed` in production** unless you specifically want demo data.

---

## 7. Stripe Webhook Configuration

In the Stripe Dashboard:

1. Go to **Developers → Webhooks → Add endpoint**
2. URL: `https://nexuscommerce.com/api/v1/payments/webhook`
3. Events to send: `checkout.session.completed`, `checkout.session.async_payment_failed`, `charge.refunded`
4. Copy the **Signing secret** into `STRIPE_WEBHOOK_SECRET`

---

## 8. CI/CD (GitHub Actions)

The pipeline in `.github/workflows/ci.yml` runs on every push:

1. **Lint & Type Check** — `pnpm lint`, `pnpm type-check`
2. **Test** — Jest unit/integration tests against ephemeral Postgres + Redis containers
3. **Build** — builds both apps and Docker images
4. **Deploy** (main branch only) — SSHes into the production server, pulls latest code, rebuilds containers, runs migrations

### Required GitHub Secrets

| Secret | Description |
|---|---|
| `DEPLOY_HOST` | Production server IP/hostname |
| `DEPLOY_USER` | SSH user |
| `DEPLOY_SSH_KEY` | Private SSH key for deployment |
| `NEXT_PUBLIC_API_URL` | Production API URL for build-time injection |

---

## 9. Monitoring & Health Checks

Both `Dockerfile.api` and `Dockerfile.web` define `HEALTHCHECK` instructions. Add a health endpoint:

```typescript
// apps/api/src/modules/health/health.controller.ts (recommended addition)
@Get('health')
@Public()
check() {
  return { status: 'ok', timestamp: new Date().toISOString() };
}
```

For production observability, consider adding:
- **Sentry** for error tracking (both apps)
- **Prometheus + Grafana** for metrics (NestJS `@nestjs/terminus` + `prom-client`)
- **Uptime monitoring** (UptimeRobot, BetterStack) pinging `/api/v1/health`

---

## 10. Database Backups

```bash
# Daily backup cron job
0 2 * * * docker compose -f /opt/nexus-commerce/docker-compose.prod.yml exec -T postgres \
  pg_dump -U nexus nexus_commerce | gzip > /backups/nexus_$(date +\%Y\%m\%d).sql.gz

# Retain 30 days
find /backups -name "nexus_*.sql.gz" -mtime +30 -delete
```

---

## 11. Scaling Considerations

- **API**: Stateless — scale horizontally behind Nginx with multiple `api` replicas. Refresh token rotation and rate limiting use Redis, so state is shared correctly across instances.
- **Database**: Add read replicas for analytics queries (`AnalyticsService`) as traffic grows; Prisma supports read replica routing via `@prisma/extension-read-replicas`.
- **Redis**: For high availability, move to Redis Sentinel or a managed Redis cluster (e.g., AWS ElastiCache).
- **Image delivery**: Cloudinary already handles CDN distribution and on-the-fly transformations — no additional CDN setup needed for product images.
- **Background jobs**: Low-stock alerts and email sending currently run inline. For high volume, move `NotificationsService.sendEmail()` calls to a BullMQ queue backed by the existing Redis instance.

---

## 12. Production Hardening Checklist

- [ ] All secrets rotated from development values
- [ ] `NODE_ENV=production` set on both apps
- [ ] Swagger UI disabled or protected (currently auto-disabled when `isProduction`)
- [ ] CORS origins restricted to production domain only
- [ ] Database user has least-privilege permissions (no superuser)
- [ ] Redis `requirepass` set and firewalled from public internet
- [ ] Nginx rate limits tuned to expected traffic
- [ ] SSL certificates valid and auto-renewing
- [ ] Database backups tested with a restore drill
- [ ] Error tracking (Sentry) configured
- [ ] Log rotation configured for Docker containers (`max-size`, `max-file` in `docker-compose.prod.yml`)
