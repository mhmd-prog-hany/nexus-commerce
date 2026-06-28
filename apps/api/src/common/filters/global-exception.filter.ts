import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { Prisma } from '@prisma/client';

@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(GlobalExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    const { status, error } = this.resolveException(exception);

    if (status >= 500) {
      this.logger.error(
        `[${request.method}] ${request.url} → ${status}`,
        exception instanceof Error ? exception.stack : String(exception),
      );
    }

    response.status(status).json({
      success: false,
      error,
      timestamp: new Date().toISOString(),
      path: request.url,
    });
  }

  private resolveException(exception: unknown): {
    status: number;
    error: { code: string; message: string; details?: Record<string, string[]> };
  } {
    // NestJS HttpException
    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const exceptionResponse = exception.getResponse();
      const message =
        typeof exceptionResponse === 'string'
          ? exceptionResponse
          : (exceptionResponse as Record<string, unknown>).message;

      // class-validator validation errors come as an array
      const details =
        Array.isArray(message)
          ? this.formatValidationErrors(message as string[])
          : undefined;

      return {
        status,
        error: {
          code: this.statusToCode(status),
          message: Array.isArray(message)
            ? 'Validation failed'
            : String(message),
          details,
        },
      };
    }

    // Prisma known errors
    if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      return this.handlePrismaError(exception);
    }

    if (exception instanceof Prisma.PrismaClientValidationError) {
      return {
        status: HttpStatus.BAD_REQUEST,
        error: { code: 'VALIDATION_ERROR', message: 'Invalid data provided' },
      };
    }

    // Unknown errors
    return {
      status: HttpStatus.INTERNAL_SERVER_ERROR,
      error: {
        code: 'INTERNAL_SERVER_ERROR',
        message: 'An unexpected error occurred',
      },
    };
  }

  private handlePrismaError(err: Prisma.PrismaClientKnownRequestError): {
    status: number;
    error: { code: string; message: string };
  } {
    switch (err.code) {
      case 'P2002': {
        const fields = (err.meta?.target as string[])?.join(', ') ?? 'field';
        return {
          status: HttpStatus.CONFLICT,
          error: { code: 'DUPLICATE_ENTRY', message: `${fields} already exists` },
        };
      }
      case 'P2025':
        return {
          status: HttpStatus.NOT_FOUND,
          error: { code: 'NOT_FOUND', message: 'Record not found' },
        };
      case 'P2003':
        return {
          status: HttpStatus.BAD_REQUEST,
          error: { code: 'FOREIGN_KEY_VIOLATION', message: 'Referenced record does not exist' },
        };
      default:
        return {
          status: HttpStatus.INTERNAL_SERVER_ERROR,
          error: { code: 'DATABASE_ERROR', message: 'A database error occurred' },
        };
    }
  }

  private formatValidationErrors(
    messages: string[],
  ): Record<string, string[]> {
    const details: Record<string, string[]> = {};
    messages.forEach((msg) => {
      // class-validator messages are typically "field: constraint"
      const parts = msg.split(' ');
      const field = parts[0] ?? 'field';
      details[field] = [...(details[field] ?? []), msg];
    });
    return details;
  }

  private statusToCode(status: number): string {
    const codes: Record<number, string> = {
      400: 'BAD_REQUEST',
      401: 'UNAUTHORIZED',
      403: 'FORBIDDEN',
      404: 'NOT_FOUND',
      409: 'CONFLICT',
      422: 'UNPROCESSABLE_ENTITY',
      429: 'TOO_MANY_REQUESTS',
      500: 'INTERNAL_SERVER_ERROR',
    };
    return codes[status] ?? 'ERROR';
  }
}
