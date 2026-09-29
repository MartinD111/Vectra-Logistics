// Public driver endpoint. The delivery token is validated before reading uploads.
import { Router, Request, Response } from 'express';
import multer from 'multer';
import rateLimit from 'express-rate-limit';
import crypto from 'crypto';
import path from 'path';
import { mkdir, writeFile, unlink } from 'fs/promises';
import { asyncHandler } from '../../core/errors/asyncHandler';
import { AppError } from '../../core/errors/AppError';
import { podService } from './pod.service';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 1, fields: 0, parts: 2 },
}).single('file');

export function photoFormat(bytes: Buffer): { extension: string; mime: string } | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return { extension: '.jpg', mime: 'image/jpeg' };
  if (bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return { extension: '.png', mime: 'image/png' };
  if (bytes.length >= 12 && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP') return { extension: '.webp', mime: 'image/webp' };
  return null;
}

const router = Router();
router.use(rateLimit({ windowMs: 15 * 60 * 1000, limit: 60, standardHeaders: 'draft-8', legacyHeaders: false,
  handler: (_req, res) => { res.status(429).json({ error: 'Too many delivery requests. Please try again later.' }); },
}));
router.get('/:token', asyncHandler(async (req: Request, res: Response) => {
  res.set('Cache-Control', 'no-store');
  res.status(200).json(await podService.getPublic(req.params.token));
}));
router.post('/:token', asyncHandler(async (req, _res, next) => {
  await podService.assertUploadable(req.params.token);
  next();
}), (req, res, next) => {
  upload(req, res, (error) => {
    if (error) { next(new AppError(error.code === 'LIMIT_FILE_SIZE' ? 413 : 400, 'Upload one JPEG, PNG or WebP photo, up to 10 MB.')); return; }
    next();
  });
}, asyncHandler(async (req: Request, res: Response) => {
  const file = req.file;
  if (!file) throw new AppError(400, 'A photo is required.');
  const format = photoFormat(file.buffer);
  if (!format) throw new AppError(415, 'Upload a JPEG, PNG or WebP photo.');
  const filename = `pod-${crypto.randomBytes(24).toString('hex')}${format.extension}`;
  const directory = path.resolve('uploads');
  const target = path.join(directory, filename);
  await mkdir(directory, { recursive: true });
  await writeFile(target, file.buffer, { flag: 'wx', mode: 0o600 });
  try {
    const request = await podService.attachPod(req.params.token, {
      filename, originalname: path.basename(file.originalname).slice(0, 255), mimetype: format.mime, size: file.size,
    });
    res.status(200).json({ ok: true, pod_url: request.pod_url });
  } catch (error) {
    await unlink(target).catch(() => undefined);
    throw error;
  }
}));

export default router;
