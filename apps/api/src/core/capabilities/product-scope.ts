import type { RequestHandler } from 'express';
import { AppError } from '../errors/AppError';

/** Product scope, 2026-10-19: these modules stay closed until explicitly reprioritized. */
export function comingSoon(feature: string): RequestHandler {
  return (_req, _res, next) => next(new AppError(503, `${feature}: Coming soon`));
}

export const blockMarketplaceRemoved: RequestHandler = (_req, _res, next) => {
  next(new AppError(410, 'Block marketplace has been removed. Use the AI program builder.'));
};
