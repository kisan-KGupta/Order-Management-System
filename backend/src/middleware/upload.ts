import type { NextFunction, Request, Response } from 'express';
import rateLimit from 'express-rate-limit';
import multer from 'multer';
import { AppError, BadRequestError } from '../utils/errors.js';
import { MAX_IMAGE_BYTES, MAX_IMAGES_PER_PRODUCT } from '../utils/imageStorage.js';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_IMAGE_BYTES,
    files: MAX_IMAGES_PER_PRODUCT,
  },
});

export function createUploadRateLimiter() {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    max: process.env.NODE_ENV === 'test' ? 200 : 30,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      error: {
        code: 'RATE_LIMITED',
        message: 'Too many image upload requests. Please try again later.',
      },
    },
  });
}

export function handleProductImageUpload(req: Request, res: Response, next: NextFunction): void {
  upload.array('images', MAX_IMAGES_PER_PRODUCT)(req, res, (err: unknown) => {
    if (!err) {
      next();
      return;
    }
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        next(new AppError(413, 'FILE_TOO_LARGE', 'Each image must be 5 MB or smaller'));
        return;
      }
      if (err.code === 'LIMIT_FILE_COUNT' || err.code === 'LIMIT_UNEXPECTED_FILE') {
        next(
          new BadRequestError(
            `You can upload up to ${MAX_IMAGES_PER_PRODUCT} images per request`,
          ),
        );
        return;
      }
      next(new BadRequestError(err.message));
      return;
    }
    next(err);
  });
}
