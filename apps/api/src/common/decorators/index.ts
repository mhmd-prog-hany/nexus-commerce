import {
  createParamDecorator,
  ExecutionContext,
  SetMetadata,
  applyDecorators,
} from '@nestjs/common';
import {
  ApiOkResponse,
  ApiOperation,
  getSchemaPath,
} from '@nestjs/swagger';
import { UserRole } from '@nexus/shared-types';
import { User } from '@prisma/client';

// ── Extract authenticated user from request ───────────────────────────────

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): User => {
    const request = ctx.switchToHttp().getRequest();
    return request.user as User;
  },
);

// ── Mark route as public (skip JwtAuthGuard) ─────────────────────────────

export const IS_PUBLIC_KEY = 'isPublic';
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

// ── RBAC — attach required roles to route metadata ────────────────────────

export const ROLES_KEY = 'roles';
export const Roles = (...roles: UserRole[]) => SetMetadata(ROLES_KEY, roles);

// ── Shorthand role guards ─────────────────────────────────────────────────

export const AdminOnly = () => Roles(UserRole.ADMIN);
export const SellerOnly = () => Roles(UserRole.SELLER, UserRole.ADMIN);
export const AuthOnly = () =>
  Roles(UserRole.CUSTOMER, UserRole.SELLER, UserRole.ADMIN);

// ── Swagger helper for paginated responses ────────────────────────────────

export const ApiPaginatedResponse = <TModel extends new (...args: unknown[]) => unknown>(
  model: TModel,
) =>
  applyDecorators(
    ApiOkResponse({
      schema: {
        properties: {
          success: { type: 'boolean', example: true },
          data: {
            properties: {
              items: {
                type: 'array',
                items: { $ref: getSchemaPath(model) },
              },
              meta: {
                properties: {
                  total: { type: 'number' },
                  page: { type: 'number' },
                  limit: { type: 'number' },
                  totalPages: { type: 'number' },
                  hasNextPage: { type: 'boolean' },
                  hasPreviousPage: { type: 'boolean' },
                },
              },
            },
          },
        },
      },
    }),
  );

// ── Extract raw body for Stripe webhook verification ─────────────────────

export const RawBody = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): Buffer => {
    const request = ctx.switchToHttp().getRequest();
    return request.rawBody as Buffer;
  },
);
