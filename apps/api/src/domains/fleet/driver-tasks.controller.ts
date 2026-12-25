import crypto from 'node:crypto';
import path from 'node:path';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import type { Response } from 'express';
import { AuthRequest } from '../../core/auth/middleware';
import { asyncHandler } from '../../core/errors/asyncHandler';
import { AppError } from '../../core/errors/AppError';
import { photoFormat } from '../pod/pod.public.routes';
import { driverTasksService } from './driver-tasks.service';

function requireDriverContext(req: AuthRequest): { companyId: string; userId: string } {
  const companyId = req.user?.company_id;
  const userId = req.user?.id;
  if (!companyId || !userId) throw new AppError(403, 'Company membership required');
  return { companyId, userId };
}

export const listDriverTasks = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { companyId, userId } = requireDriverContext(req);
  res.set('Cache-Control', 'no-store');
  const data = await driverTasksService.listTasks(companyId, userId);
  res.status(200).json(data);
});

export const recordDriverStopAction = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { companyId, userId } = requireDriverContext(req);
  const result = await driverTasksService.recordStopAction(
    companyId,
    userId,
    req.params.loadId,
    req.params.stopId,
    req.body,
  );
  res.status(200).json(result);
});

export const uploadDriverPod = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { companyId, userId } = requireDriverContext(req);
  const file = req.file;
  if (!file) throw new AppError(400, 'A POD photo is required.');

  const format = photoFormat(file.buffer);
  if (!format) throw new AppError(415, 'Upload a JPEG, PNG or WebP photo.');

  const filename = `pod-${crypto.randomBytes(24).toString('hex')}${format.extension}`;
  const directory = path.resolve('uploads');
  const target = path.join(directory, filename);
  await mkdir(directory, { recursive: true });
  await writeFile(target, file.buffer, { flag: 'wx', mode: 0o600 });

  try {
    const result = await driverTasksService.uploadDriverPod(
      companyId,
      userId,
      req.params.loadId,
      req.body,
      {
        filename,
        originalname: path.basename(file.originalname || `pod${format.extension}`).slice(0, 255),
        mimetype: format.mime,
        size: file.size,
      },
    );
    if (result.idempotent_replay) {
      await unlink(target).catch(() => undefined);
    }
    res.status(200).json(result);
  } catch (error) {
    await unlink(target).catch(() => undefined);
    throw error;
  }
});
