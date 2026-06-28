import { Injectable, OnModuleDestroy, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';

@Injectable()
export class RedisService implements OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);
  private readonly client: Redis;

  // Key prefixes — centralised to prevent collisions
  static readonly KEYS = {
    GUEST_CART: (sessionId: string) => `cart:guest:${sessionId}`,
    USER_CART: (userId: string) => `cart:user:${userId}`,
    PRODUCT_CACHE: (id: string) => `product:${id}`,
    SEARCH_CACHE: (hash: string) => `search:${hash}`,
    RATE_LIMIT: (ip: string, route: string) => `rl:${route}:${ip}`,
    EMAIL_OTP: (userId: string) => `otp:${userId}`,
    REFRESH_TOKEN_FAMILY: (familyId: string) => `rt:family:${familyId}`,
    SELLER_ANALYTICS: (sellerId: string) => `analytics:seller:${sellerId}`,
    LOW_STOCK_ALERT_SENT: (variantId: string) => `stock:alert:${variantId}`,
  } as const;

  constructor(private readonly config: ConfigService) {
    this.client = new Redis({
      host: config.get<string>('redis.host', 'localhost'),
      port: config.get<number>('redis.port', 6379),
      password: config.get<string>('redis.password'),
      retryStrategy: (times) => Math.min(times * 50, 2000),
      maxRetriesPerRequest: 3,
    });

    this.client.on('connect', () => this.logger.log('Redis connected'));
    this.client.on('error', (err) => this.logger.error(`Redis error: ${err.message}`));
  }

  async onModuleDestroy(): Promise<void> {
    await this.client.quit();
  }

  // ── Core operations ──────────────────────────────────────────────────────

  async get(key: string): Promise<string | null> {
    return this.client.get(key);
  }

  async getJson<T>(key: string): Promise<T | null> {
    const val = await this.client.get(key);
    return val ? (JSON.parse(val) as T) : null;
  }

  async set(key: string, value: string, ttlSeconds?: number): Promise<void> {
    if (ttlSeconds) {
      await this.client.setex(key, ttlSeconds, value);
    } else {
      await this.client.set(key, value);
    }
  }

  async setJson<T>(key: string, value: T, ttlSeconds?: number): Promise<void> {
    await this.set(key, JSON.stringify(value), ttlSeconds);
  }

  async del(...keys: string[]): Promise<void> {
    if (keys.length > 0) {
      await this.client.del(...keys);
    }
  }

  async exists(key: string): Promise<boolean> {
    const result = await this.client.exists(key);
    return result === 1;
  }

  async ttl(key: string): Promise<number> {
    return this.client.ttl(key);
  }

  async expire(key: string, ttlSeconds: number): Promise<void> {
    await this.client.expire(key, ttlSeconds);
  }

  async incr(key: string): Promise<number> {
    return this.client.incr(key);
  }

  // ── Hash operations (for cart items) ─────────────────────────────────────

  async hSet(key: string, field: string, value: string): Promise<void> {
    await this.client.hset(key, field, value);
  }

  async hGet(key: string, field: string): Promise<string | null> {
    return this.client.hget(key, field);
  }

  async hGetAll(key: string): Promise<Record<string, string>> {
    return this.client.hgetall(key);
  }

  async hDel(key: string, field: string): Promise<void> {
    await this.client.hdel(key, field);
  }

  async hExists(key: string, field: string): Promise<boolean> {
    const result = await this.client.hexists(key, field);
    return result === 1;
  }

  // ── Pattern operations ────────────────────────────────────────────────────

  async delPattern(pattern: string): Promise<void> {
    const keys = await this.client.keys(pattern);
    if (keys.length > 0) {
      await this.client.del(...keys);
    }
  }

  // ── Pipeline for atomic operations ───────────────────────────────────────

  pipeline(): Redis['pipeline'] {
    return this.client.pipeline.bind(this.client);
  }

  getClient(): Redis {
    return this.client;
  }
}
