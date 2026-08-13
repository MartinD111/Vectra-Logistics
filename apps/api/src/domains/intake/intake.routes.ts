import { Router } from 'express';
import multer from 'multer';
import path from 'path';
import { analyzeIntake } from './intake.controller';

const storage = multer.diskStorage({
  destination: 'uploads/',
  filename: (_req, file, cb) => {
    const unique = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
    cb(null, unique + path.extname(file.originalname));
  },
});

const upload = multer({ storage, limits: { fileSize: 10 * 1024 * 1024 } }); // 10MB limit

const router = Router();

router.post('/analyze', upload.single('attachment'), analyzeIntake);

export default router;
