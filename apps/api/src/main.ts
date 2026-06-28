import { NestFactory, Reflector } from '@nestjs/core';
import { ValidationPipe, VersioningType, Logger } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { ConfigService } from '@nestjs/config';
import * as helmet from 'helmet';
import * as cookieParser from 'cookie-parser';
import { AppModule } from './app.module';

async function bootstrap() {
  const logger = new Logger('Bootstrap');

  const app = await NestFactory.create(AppModule, {
    // Preserve raw body for Stripe webhook signature verification
    rawBody: true,
    bufferLogs: true,
  });

  const config = app.get(ConfigService);
  const port = config.get<number>('app.port', 4000);
  const isProduction = config.get<boolean>('app.isProduction', false);
  const corsOrigins = config.get<string[]>('app.corsOrigins', ['http://localhost:3000']);

  // ── Security middleware ──────────────────────────────────────────────────
  app.use(
    (helmet as unknown as typeof import('helmet').default)({
      contentSecurityPolicy: isProduction
        ? undefined
        : false, // Relax CSP in dev for Swagger UI
      crossOriginEmbedderPolicy: false,
    }),
  );

  app.use(cookieParser());

  app.enableCors({
    origin: corsOrigins,
    methods: ['GET', 'HEAD', 'PUT', 'PATCH', 'POST', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'X-Session-Id',
      'X-CSRF-Token',
    ],
    credentials: true,
  });

  // ── API versioning ───────────────────────────────────────────────────────
  app.setGlobalPrefix('api');
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });

  // ── Global validation pipe ───────────────────────────────────────────────
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,          // Strip unknown properties
      forbidNonWhitelisted: true, // Throw on unknown properties
      transform: true,          // Auto-transform to DTO types
      transformOptions: { enableImplicitConversion: true },
    }),
  );

  // ── Swagger / OpenAPI ────────────────────────────────────────────────────
  if (!isProduction) {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('Nexus Commerce API')
      .setDescription(
        'Enterprise Multi-Vendor E-Commerce Platform REST API.\n\n' +
        'Authentication: Use `/api/v1/auth/login` to get an access token, ' +
        'then click Authorize and enter `Bearer <token>`.',
      )
      .setVersion('1.0')
      .addBearerAuth()
      .addTag('Authentication')
      .addTag('Users')
      .addTag('Sellers')
      .addTag('Products')
      .addTag('Search')
      .addTag('Cart')
      .addTag('Wishlist')
      .addTag('Checkout')
      .addTag('Orders')
      .addTag('Payments')
      .addTag('Reviews')
      .addTag('Coupons')
      .addTag('Analytics')
      .addTag('Audit Logs')
      .addTag('Admin')
      .build();

    const document = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup('api/docs', app, document, {
      swaggerOptions: {
        persistAuthorization: true,
        docExpansion: 'none',
        filter: true,
      },
    });
    logger.log('Swagger UI available at /api/docs');
  }

  // ── Graceful shutdown ────────────────────────────────────────────────────
  app.enableShutdownHooks();

  await app.listen(port);
  logger.log(`Nexus Commerce API running on port ${port}`);
  logger.log(`Environment: ${config.get('app.nodeEnv')}`);
}

bootstrap().catch((err) => {
  console.error('Fatal error during bootstrap:', err);
  process.exit(1);
});
