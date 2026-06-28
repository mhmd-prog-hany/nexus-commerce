import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';
import { Request } from 'express';
import { User } from '@prisma/client';

export interface AuditContext {
  entityType: string;
  action: string;
}

@Injectable()
export class AuditLogInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context.switchToHttp().getRequest<Request>();
    const user = request.user as User | undefined;
    const method = request.method;

    // Only audit mutating operations
    if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
      return next.handle();
    }

    const startTime = Date.now();

    return next.handle().pipe(
      tap(() => {
        const duration = Date.now() - startTime;
        if (duration > 1000) {
          // Could emit a slow-operation event here
        }
        // Actual audit persistence is handled explicitly in services
        // to have access to before/after state. This interceptor
        // is a hook point for future cross-cutting audit logic.
        void user; // used by explicit audit calls in services
      }),
    );
  }
}
