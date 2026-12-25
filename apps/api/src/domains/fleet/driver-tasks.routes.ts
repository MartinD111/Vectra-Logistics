import { Router } from 'express';
import multer from 'multer';
import { authenticateToken, requireRole } from '../../core/auth/middleware';
import { AppError } from '../../core/errors/AppError';
import {
  listDriverTasks,
  recordDriverStopAction,
  uploadDriverPod,
} from './driver-tasks.controller';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 1, fields: 10, fieldSize: 300 * 1024 },
}).single('file');

const router = Router();

// Strictly authenticated and scoped to driver / fleet operational roles (viewer & shipper denied).
router.use(authenticateToken, requireRole(['driver', 'carrier', 'dispatcher', 'admin']));

router.get('/tasks', listDriverTasks);
router.post('/tasks/:loadId/stops/:stopId/action', recordDriverStopAction);
router.post(
  '/tasks/:loadId/pod',
  (req, res, next) => {
    upload(req, res, (error) => {
      if (error) {
        next(
          new AppError(
            error.code === 'LIMIT_FILE_SIZE' ? 413 : 400,
            'Upload one JPEG, PNG or WebP photo, up to 10 MB.',
          ),
        );
        return;
      }
      next();
    });
  },
  uploadDriverPod,
);

export default router;
