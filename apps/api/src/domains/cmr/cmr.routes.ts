import { Router, type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import { authenticateToken, requireRole, type AuthRequest } from '../../core/auth/middleware';
import { requireCompanyId } from '../../core/auth/request-context';
import { requireCapability } from '../../core/capabilities';
import { AppError } from '../../core/errors/AppError';
import {
  allocateNextCmrNumber,
  deleteCmrDocument,
  downloadCmrDocument,
  listCmrDocuments,
  uploadCmrDocument,
} from './cmr.controller';
import { CMR_WRITE_ROLES, MAX_CMR_PDF_BYTES } from './cmr.types';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_CMR_PDF_BYTES,
    files: 1,
    fields: 30,
    fieldSize: 256 * 1024,
  },
}).single('file');

function requireCompany(req: AuthRequest, _res: Response, next: NextFunction): void {
  try {
    requireCompanyId(req);
    next();
  } catch (error) {
    next(error);
  }
}

function handlePdfUpload(req: Request, res: Response, next: NextFunction): void {
  upload(req, res, (error) => {
    if (!error) {
      next();
      return;
    }
    const code =
      typeof error === 'object' && error !== null && 'code' in error
        ? (error as { code?: string }).code
        : undefined;
    if (code === 'LIMIT_FILE_SIZE') {
      next(new AppError(413, 'CMR PDF must be 15 MB or smaller.'));
      return;
    }
    const message = error instanceof Error ? error.message : 'Invalid file upload.';
    next(new AppError(400, message));
  });
}

const router = Router();

router.use(authenticateToken, requireCompany);

router.get('/documents', requireCapability('record.read'), listCmrDocuments);
router.post(
  '/documents',
  requireCapability('record.write'),
  requireRole([...CMR_WRITE_ROLES]),
  handlePdfUpload,
  uploadCmrDocument,
);
router.get('/documents/:id/download', requireCapability('record.read'), downloadCmrDocument);
router.delete(
  '/documents/:id',
  requireCapability('record.write'),
  requireRole([...CMR_WRITE_ROLES]),
  deleteCmrDocument,
);
router.post(
  '/numbers/next',
  requireCapability('record.write'),
  requireRole([...CMR_WRITE_ROLES]),
  allocateNextCmrNumber,
);

export default router;
