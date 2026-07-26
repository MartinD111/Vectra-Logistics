import { Request, Response, NextFunction } from 'express';
import { AppError } from './AppError';

export const errorHandler = (
  err: Error,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void => {
  if (err instanceof AppError) {
    // WR-04: surface the optional structured code/details alongside the
    // existing `error` message field — additive, never changes the shape
    // of the response for any AppError that doesn't set them.
    const body: Record<string, unknown> = { error: err.message };
    if (err.code) body.code = err.code;
    if (err.details !== undefined) body.details = err.details;
    res.status(err.status).json(body);
    return;
  }
  console.error('[Unhandled]', err);
  res.status(500).json({ error: 'Internal server error' });
};
