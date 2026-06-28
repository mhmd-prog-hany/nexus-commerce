import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import * as request from 'supertest';
import { AppModule } from '../src/app.module';

describe('Products & Search (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication({ rawBody: true });
    app.setGlobalPrefix('api');
    app.enableVersioning({ type: 1 as never, defaultVersion: '1' });
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  describe('GET /api/v1/products', () => {
    it('returns paginated active products', async () => {
      const response = await request(app.getHttpServer())
        .get('/api/v1/products')
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data).toHaveProperty('items');
      expect(response.body.data).toHaveProperty('meta');
      expect(response.body.data.meta).toHaveProperty('total');
      expect(response.body.data.meta).toHaveProperty('totalPages');
    });

    it('respects pagination params', async () => {
      const response = await request(app.getHttpServer())
        .get('/api/v1/products?page=1&limit=5')
        .expect(200);

      expect(response.body.data.meta.limit).toBe(5);
      expect(response.body.data.items.length).toBeLessThanOrEqual(5);
    });

    it('filters by price range', async () => {
      const response = await request(app.getHttpServer())
        .get('/api/v1/products?minPrice=10&maxPrice=50')
        .expect(200);

      response.body.data.items.forEach((item: { basePrice: number }) => {
        expect(Number(item.basePrice)).toBeGreaterThanOrEqual(10);
        expect(Number(item.basePrice)).toBeLessThanOrEqual(50);
      });
    });

    it('rejects invalid pagination limit', async () => {
      await request(app.getHttpServer())
        .get('/api/v1/products?limit=9999')
        .expect(400);
    });
  });

  describe('GET /api/v1/products/categories', () => {
    it('returns category tree', async () => {
      const response = await request(app.getHttpServer())
        .get('/api/v1/products/categories')
        .expect(200);

      expect(Array.isArray(response.body.data)).toBe(true);
    });
  });

  describe('GET /api/v1/products/:slug', () => {
    it('returns 404 for non-existent product', async () => {
      const response = await request(app.getHttpServer())
        .get('/api/v1/products/non-existent-slug-xyz')
        .expect(404);

      expect(response.body.error.code).toBe('NOT_FOUND');
    });

    it('returns product detail for valid slug', async () => {
      // Uses seeded product
      const response = await request(app.getHttpServer())
        .get('/api/v1/products/pro-laptop-x1')
        .expect(200);

      expect(response.body.data.slug).toBe('pro-laptop-x1');
      expect(response.body.data).toHaveProperty('variants');
      expect(response.body.data).toHaveProperty('images');
    });
  });

  describe('GET /api/v1/search', () => {
    it('searches products by query', async () => {
      const response = await request(app.getHttpServer())
        .get('/api/v1/search?q=laptop')
        .expect(200);

      expect(response.body.data).toHaveProperty('items');
    });

    it('sorts by price ascending', async () => {
      const response = await request(app.getHttpServer())
        .get('/api/v1/search?sort=price_asc')
        .expect(200);

      const prices = response.body.data.items.map((i: { basePrice: number }) => Number(i.basePrice));
      for (let i = 1; i < prices.length; i++) {
        expect(prices[i]).toBeGreaterThanOrEqual(prices[i - 1]);
      }
    });

    it('sorts by price descending', async () => {
      const response = await request(app.getHttpServer())
        .get('/api/v1/search?sort=price_desc')
        .expect(200);

      const prices = response.body.data.items.map((i: { basePrice: number }) => Number(i.basePrice));
      for (let i = 1; i < prices.length; i++) {
        expect(prices[i]).toBeLessThanOrEqual(prices[i - 1]);
      }
    });
  });

  describe('GET /api/v1/search/suggestions', () => {
    it('returns autocomplete suggestions', async () => {
      const response = await request(app.getHttpServer())
        .get('/api/v1/search/suggestions?q=lap')
        .expect(200);

      expect(Array.isArray(response.body.data)).toBe(true);
    });

    it('returns empty array for short queries', async () => {
      const response = await request(app.getHttpServer())
        .get('/api/v1/search/suggestions?q=a')
        .expect(200);

      expect(response.body.data).toEqual([]);
    });
  });

  describe('GET /api/v1/search/filters', () => {
    it('returns available filter options', async () => {
      const response = await request(app.getHttpServer())
        .get('/api/v1/search/filters')
        .expect(200);

      expect(response.body.data).toHaveProperty('priceRange');
      expect(response.body.data).toHaveProperty('categories');
      expect(response.body.data).toHaveProperty('sortOptions');
    });
  });
});
