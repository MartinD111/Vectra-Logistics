import { Response } from 'express';
import { AuthRequest } from '../../core/auth/middleware';
import { AppError } from '../../core/errors/AppError';
import { asyncHandler } from '../../core/errors/asyncHandler';
import { edi204Service } from './edi204.service';
import { edi990Service } from './edi990.service';
import { edi214Service } from './edi214.service';
import { edi210Service } from './edi210.service';
import { ediRepository } from './edi.repository';
import { EdiTransactionFilters } from './edi.types';

const requireCompany = (req: AuthRequest): string => {
  const companyId = req.user?.company_id;
  if (!companyId) throw new AppError(403, 'No company associated');
  return companyId;
};

export const generate204Handler = asyncHandler(async (req: AuthRequest, res: Response) => {
  const companyId = requireCompany(req);
  const { loadId } = req.params;
  const result = await edi204Service.generateOutbound204(companyId, loadId, req.body);
  res.status(200).json(result);
});

export const validate204Handler = asyncHandler(async (req: AuthRequest, res: Response) => {
  requireCompany(req);
  const { rawEdi } = req.body;
  if (!rawEdi || typeof rawEdi !== 'string') {
    throw new AppError(400, 'rawEdi string is required');
  }
  const result = edi204Service.validate204(rawEdi);
  res.status(200).json(result);
});

export const import204Handler = asyncHandler(async (req: AuthRequest, res: Response) => {
  const companyId = requireCompany(req);
  const { rawEdi } = req.body;
  if (!rawEdi || typeof rawEdi !== 'string') {
    throw new AppError(400, 'rawEdi string is required');
  }
  const result = await edi204Service.parseAndImport204(companyId, rawEdi);
  res.status(201).json(result);
});

export const process990Handler = asyncHandler(async (req: AuthRequest, res: Response) => {
  const companyId = requireCompany(req);
  const { rawEdi } = req.body;
  if (!rawEdi || typeof rawEdi !== 'string') {
    throw new AppError(400, 'rawEdi string is required');
  }
  const result = await edi990Service.processInbound990(companyId, rawEdi);
  res.status(200).json(result);
});

export const generate990Handler = asyncHandler(async (req: AuthRequest, res: Response) => {
  const companyId = requireCompany(req);
  const { loadId } = req.params;
  const { action, reason, scac, senderId, receiverId, testFlag } = req.body;
  if (!action || !['A', 'D'].includes(action)) {
    throw new AppError(400, "action must be 'A' (Accept) or 'D' (Decline)");
  }
  const result = await edi990Service.generateOutbound990(companyId, {
    loadId,
    action,
    reason,
    scac,
    senderId,
    receiverId,
    testFlag,
  });
  res.status(200).json(result);
});

export const generate214Handler = asyncHandler(async (req: AuthRequest, res: Response) => {
  const companyId = requireCompany(req);
  const { loadId } = req.params;
  const result = await edi214Service.generateOutbound214(companyId, loadId, req.body);
  res.status(200).json(result);
});

export const validate214Handler = asyncHandler(async (req: AuthRequest, res: Response) => {
  requireCompany(req);
  const { rawEdi } = req.body;
  if (!rawEdi || typeof rawEdi !== 'string') {
    throw new AppError(400, 'rawEdi string is required');
  }
  const result = edi214Service.validate214(rawEdi);
  res.status(200).json(result);
});

export const import214Handler = asyncHandler(async (req: AuthRequest, res: Response) => {
  const companyId = requireCompany(req);
  const { rawEdi } = req.body;
  if (!rawEdi || typeof rawEdi !== 'string') {
    throw new AppError(400, 'rawEdi string is required');
  }
  const result = await edi214Service.processInbound214(companyId, rawEdi);
  res.status(200).json(result);
});

export const getLoadMilestonesHandler = asyncHandler(async (req: AuthRequest, res: Response) => {
  const companyId = requireCompany(req);
  const { loadId } = req.params;
  const result = await edi214Service.getLoadMilestones(companyId, loadId);
  res.status(200).json(result);
});

export const generate210Handler = asyncHandler(async (req: AuthRequest, res: Response) => {
  const companyId = requireCompany(req);
  const { loadId } = req.params;
  const result = await edi210Service.generateOutbound210(companyId, loadId, req.body);
  res.status(200).json(result);
});

export const validate210Handler = asyncHandler(async (req: AuthRequest, res: Response) => {
  requireCompany(req);
  const { rawEdi } = req.body;
  if (!rawEdi || typeof rawEdi !== 'string') {
    throw new AppError(400, 'rawEdi string is required');
  }
  const result = edi210Service.validate210(rawEdi);
  res.status(200).json(result);
});

export const import210Handler = asyncHandler(async (req: AuthRequest, res: Response) => {
  const companyId = requireCompany(req);
  const { rawEdi } = req.body;
  if (!rawEdi || typeof rawEdi !== 'string') {
    throw new AppError(400, 'rawEdi string is required');
  }
  const result = await edi210Service.importInbound210(companyId, rawEdi);
  res.status(201).json(result);
});

export const getLoadInvoiceHandler = asyncHandler(async (req: AuthRequest, res: Response) => {
  const companyId = requireCompany(req);
  const { loadId } = req.params;
  const result = await edi210Service.getLoadInvoice(companyId, loadId);
  res.status(200).json(result);
});


export const listTransactionsHandler = asyncHandler(async (req: AuthRequest, res: Response) => {
  const companyId = requireCompany(req);
  const filters: EdiTransactionFilters = {
    transaction_type: req.query.transaction_type as any,
    direction: req.query.direction as any,
    status: req.query.status as any,
    load_id: req.query.load_id as string,
    limit: req.query.limit ? parseInt(req.query.limit as string, 10) : 50,
    offset: req.query.offset ? parseInt(req.query.offset as string, 10) : 0,
  };
  const result = await ediRepository.listTransactions(companyId, filters);
  res.status(200).json(result);
});

export const getTransactionHandler = asyncHandler(async (req: AuthRequest, res: Response) => {
  const companyId = requireCompany(req);
  const { id } = req.params;
  const transaction = await ediRepository.findTransactionById(id, companyId);
  if (!transaction) {
    throw new AppError(404, `EDI transaction ${id} not found`);
  }
  res.status(200).json({ transaction });
});

export const downloadTransactionHandler = asyncHandler(async (req: AuthRequest, res: Response) => {
  const companyId = requireCompany(req);
  const { id } = req.params;
  const transaction = await ediRepository.findTransactionById(id, companyId);
  if (!transaction) {
    throw new AppError(404, `EDI transaction ${id} not found`);
  }
  const filename = `EDI_${transaction.transaction_type}_${transaction.control_number || id.slice(0, 8)}.x12`;
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.status(200).send(transaction.raw_edi);
});
