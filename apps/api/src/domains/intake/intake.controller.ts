import { Request, Response } from 'express';
import { asyncHandler } from '../../core/errors/asyncHandler';
import { intakeService } from './intake.service';

export const analyzeIntake = asyncHandler(async (req: Request, res: Response) => {
  const { text, parsedData } = req.body;
  const file = (req as Request & { file?: Express.Multer.File }).file;

  let parsed = parsedData;
  if (typeof parsedData === 'string') {
    try {
      parsed = JSON.parse(parsedData);
    } catch {
      parsed = parsedData;
    }
  }

  const result = await intakeService.analyzeIntake(
    text || '',
    parsed,
    file?.buffer || (file ? require('fs').readFileSync(file.path) : undefined),
    file?.originalname
  );

  res.json({
    success: true,
    data: result,
  });
});
