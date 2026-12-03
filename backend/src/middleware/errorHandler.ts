import type { ErrorRequestHandler } from 'express';
import { ZodError } from 'zod';
import { AppError } from '../utils/errors.js';

interface PgErrorLike {
  code?: string;
  constraint?: string;
}

interface BodyParserErrorLike {
  type?: string;
  status?: number;
}

export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  const bodyErr = err as BodyParserErrorLike;
  if (bodyErr.type === 'entity.too.large') {
    res.status(413).json({
      error: {
        code: 'PAYLOAD_TOO_LARGE',
        message: 'Request body exceeds the allowed size limit',
      },
    });
    return;
  }

  if (bodyErr.type === 'entity.parse.failed') {
    res.status(400).json({
      error: {
        code: 'INVALID_JSON',
        message: 'Malformed JSON request body',
      },
    });
    return;
  }

  if (err instanceof ZodError) {
    res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Invalid request data',
        details: err.issues.map((issue) => ({
          field: issue.path.join('.'),
          message: issue.message,
        })),
      },
    });
    return;
  }

  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      error: {
        code: err.code,
        message: err.message,
        ...(err.details ? { details: err.details } : {}),
      },
    });
    return;
  }

  const pgErr = err as PgErrorLike;
  if (pgErr.code === '23505') {
    res.status(409).json({
      error: {
        code: 'UNIQUE_VIOLATION',
        message: 'A record with the same unique value already exists',
      },
    });
    return;
  }

  if (pgErr.code === '23503') {
    res.status(409).json({
      error: {
        code: 'FOREIGN_KEY_VIOLATION',
        message: 'Operation violates a reference integrity constraint',
      },
    });
    return;
  }

  if (pgErr.code === '23514') {
    res.status(400).json({
      error: {
        code: 'CHECK_VIOLATION',
        message: 'Operation violates a data integrity constraint',
      },
    });
    return;
  }

  if (pgErr.code === '40001' || pgErr.code === '40P01') {
    res.status(409).json({
      error: {
        code: 'TRANSACTION_CONFLICT',
        message: 'Concurrent transaction conflict, please retry your request',
      },
    });
    return;
  }

  // Never expose stack traces or internal error messages to API callers.
  console.error('Unhandled server error:', err instanceof Error ? err.message : 'Unknown error');
  res.status(500).json({
    error: {
      code: 'INTERNAL_SERVER_ERROR',
      message: 'An unexpected error occurred',
    },
  });
};
