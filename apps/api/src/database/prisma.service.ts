import {
  Injectable,
  OnModuleInit,
  OnModuleDestroy,
  Logger,
} from '@nestjs/common';
import { PrismaClient, Prisma } from '@prisma/client';

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(PrismaService.name);

  constructor() {
    super({
      log: [
        { emit: 'event', level: 'query' },
        { emit: 'event', level: 'error' },
        { emit: 'event', level: 'warn' },
      ],
      errorFormat: 'colorless',
    });
  }

  async onModuleInit(): Promise<void> {
    // Soft-delete middleware: auto-filter deleted products from queries
    this.$use(async (params: Prisma.MiddlewareParams, next) => {
      if (params.model === 'Product') {
        if (params.action === 'findFirst' || params.action === 'findUnique') {
          params.action = 'findFirst';
          params.args.where = {
            ...params.args.where,
            isDeleted: false,
          };
        }
        if (params.action === 'findMany') {
          params.args = params.args ?? {};
          params.args.where = {
            ...params.args.where,
            isDeleted: false,
          };
        }
        // Convert delete → soft delete
        if (params.action === 'delete') {
          params.action = 'update';
          params.args.data = { isDeleted: true, deletedAt: new Date() };
        }
        if (params.action === 'deleteMany') {
          params.action = 'updateMany';
          params.args.data = { isDeleted: true, deletedAt: new Date() };
        }
      }
      return next(params);
    });

    // Log slow queries in development
    if (process.env.NODE_ENV === 'development') {
      (this.$on as Function)('query', (e: Prisma.QueryEvent) => {
        if (e.duration > 200) {
          this.logger.warn(`Slow query (${e.duration}ms): ${e.query}`);
        }
      });
    }

    (this.$on as Function)('error', (e: Prisma.LogEvent) => {
      this.logger.error(`Prisma error: ${e.message}`);
    });

    await this.$connect();
    this.logger.log('Database connected');
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
    this.logger.log('Database disconnected');
  }

  /**
   * Truncate all tables for testing — never call in production
   */
  async cleanDatabase(): Promise<void> {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('cleanDatabase cannot be called in production');
    }
    const tablenames = await this.$queryRaw<
      Array<{ tablename: string }>
    >`SELECT tablename FROM pg_tables WHERE schemaname='public'`;

    for (const { tablename } of tablenames) {
      if (tablename !== '_prisma_migrations') {
        await this.$executeRawUnsafe(
          `TRUNCATE TABLE "public"."${tablename}" CASCADE;`,
        );
      }
    }
  }
}
