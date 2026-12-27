import { createReadStream } from 'node:fs';
import type { Response } from 'express';
import { AuthRequest } from '../../core/auth/middleware';
import { requireCompanyId, requireRequestContext } from '../../core/auth/request-context';
import { asyncHandler } from '../../core/errors/asyncHandler';
import { cmrService } from './cmr.service';

function buildContentDisposition(fileName: string): string {
  const asciiFallback =
    fileName.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_') || 'cmr-document.pdf';
  return `attachment; filename="${asciiFallback}"; filename*=UTF-8''${encodeURIComponent(fileName)}`;
}

export const listCmrDocuments = asyncHandler(async (req: AuthRequest, res: Response) => {
  const companyId = requireCompanyId(req);
  const documents = await cmrService.listDocuments(companyId, req.query);
  res.status(200).json({ documents });
});

export const uploadCmrDocument = asyncHandler(async (req: AuthRequest, res: Response) => {
  const ctx = requireRequestContext(req);
  const companyId = requireCompanyId(ctx);
  const document = await cmrService.uploadDocument(
    companyId,
    ctx.user?.id ?? null,
    req.body,
    req.file,
  );
  res.status(201).json({ document });
});

export const downloadCmrDocument = asyncHandler(async (req: AuthRequest, res: Response) => {
  const companyId = requireCompanyId(req);
  const { document, filePath, sizeBytes } = await cmrService.getDocumentDownload(
    req.params.id,
    companyId,
  );

  res.set({
    'Content-Type': 'application/pdf',
    'Content-Length': String(sizeBytes),
    'Content-Disposition': buildContentDisposition(document.file_name),
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'private, no-store',
  });

  await new Promise<void>((resolve, reject) => {
    let settled = false;
    const finish = () => {
      if (!settled) {
        settled = true;
        resolve();
      }
    };

    const stream = createReadStream(filePath);
    stream.on('error', (err) => {
      if (!stream.destroyed) stream.destroy();
      if (!settled) {
        settled = true;
        if (res.headersSent) {
          res.destroy(err);
          resolve();
        } else {
          reject(err);
        }
      }
    });

    res.on('finish', finish);
    res.on('close', () => {
      if (!stream.destroyed) stream.destroy();
      finish();
    });

    stream.pipe(res);
  });
});

export const deleteCmrDocument = asyncHandler(async (req: AuthRequest, res: Response) => {
  const ctx = requireRequestContext(req);
  await cmrService.deleteDocument(req.params.id, requireCompanyId(ctx), ctx.user?.id ?? null);
  res.status(204).send();
});

export const allocateNextCmrNumber = asyncHandler(async (req: AuthRequest, res: Response) => {
  const companyId = requireCompanyId(req);
  const result = await cmrService.allocateNextNumber(companyId, req.body);
  res.status(200).json(result);
});
