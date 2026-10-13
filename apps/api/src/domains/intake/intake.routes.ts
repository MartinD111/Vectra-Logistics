import { Router } from 'express';
import multer from 'multer';
import rateLimit from 'express-rate-limit';
import { authenticateToken } from '../../core/auth/middleware';
import { requireCompanyId } from '../../core/auth/request-context';
import { AppError } from '../../core/errors/AppError';
import { analyzeIntake } from './intake.controller';
import { MAX_ATTACHMENT_BYTES, isSupportedAttachment } from './intake.service';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_ATTACHMENT_BYTES, files: 1, fields: 2, fieldSize: 20000, parts: 3 },
  fileFilter: (_req, file, done) => {
    if (!isSupportedAttachment(file.originalname, file.mimetype)) return done(new AppError(400, 'Unsupported attachment type. Supported formats: XLSX, XLS, CSV, JSON and TXT. PDF is not supported.'));
    done(null, true);
  },
});
const limiter = rateLimit({
  windowMs: 60 * 1000, limit: 10, standardHeaders: 'draft-8', legacyHeaders: false,
  keyGenerator: req => requireCompanyId(req),
  message: { error: 'Too many intake requests. Please wait a minute and try again.' },
});
const router = Router();
router.post('/analyze', authenticateToken, (req, _res, next) => {
  try { requireCompanyId(req); next(); } catch (error) { next(error); }
}, limiter, (req, res, next) => {
  upload.single('attachment')(req, res, error => {
    if (error instanceof multer.MulterError) {
      next(new AppError(error.code === 'LIMIT_FILE_SIZE' ? 413 : 400, 'Attachment exceeds intake limits: one file up to 2 MB and bounded text/data.'));
    } else next(error);
  });
}, analyzeIntake);

export default router;
