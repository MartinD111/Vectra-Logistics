import { Response } from 'express';
import { AuthRequest } from '../../core/auth/middleware';
import { AppError } from '../../core/errors/AppError';
import { asyncHandler } from '../../core/errors/asyncHandler';
import { carrierRankingService } from './carrier-ranking.service';
import { marginService } from './margin.service';
import { dispatchPacketService } from './dispatch-packet.service';
import { waterfallTenderingService } from './waterfall.service';
import { RankCarriersSchema } from './dto/rank-carriers.dto';
import { StartWaterfallSchema } from './dto/waterfall.dto';

const requireCompany = (req: AuthRequest): string => {
  const companyId = req.user?.company_id;
  if (!companyId) throw new AppError(403, 'No company associated');
  return companyId;
};

export const rankCarriers = asyncHandler(async (req: AuthRequest, res: Response) => {
  const parsed = RankCarriersSchema.safeParse(req.body);
  if (!parsed.success) {
    throw new AppError(400, `Validation failed: ${parsed.error.issues[0]?.message}`);
  }
  const result = await carrierRankingService.rankCarriersForLoad(
    requireCompany(req),
    parsed.data
  );
  res.status(200).json(result);
});

export const invalidateCache = asyncHandler(async (req: AuthRequest, res: Response) => {
  const companyId = requireCompany(req);
  const carrierScac = req.body?.carrierScac || req.body?.carrierId;
  await carrierRankingService.invalidateCarrierCache(companyId, carrierScac);
  res.status(200).json({ success: true, message: 'Carrier ranking cache invalidated' });
});

export const evaluateMargin = asyncHandler(async (req: AuthRequest, res: Response) => {
  const companyId = requireCompany(req);
  const loadId = req.params.loadId;
  const threshold = req.body?.threshold !== undefined ? Number(req.body.threshold) : undefined;
  const result = await marginService.evaluateLoadMargin(companyId, loadId, threshold);
  res.status(200).json(result);
});

export const approveMargin = asyncHandler(async (req: AuthRequest, res: Response) => {
  const companyId = requireCompany(req);
  const loadId = req.params.loadId;
  const userId = req.user?.id ?? null;
  const note = req.body?.note ? String(req.body.note) : undefined;
  const updated = await marginService.approveLoadMargin(companyId, loadId, userId, note);
  res.status(200).json({ success: true, load: updated });
});

export const getReviewQueue = asyncHandler(async (req: AuthRequest, res: Response) => {
  const companyId = requireCompany(req);
  const queue = await marginService.listReviewQueue(companyId);
  res.status(200).json({ loads: queue, count: queue.length });
});

export const resendDispatchPacket = asyncHandler(async (req: AuthRequest, res: Response) => {
  const companyId = requireCompany(req);
  const loadId = req.params.loadId;
  const carrierScac = req.body?.carrierScac ? String(req.body.carrierScac) : undefined;
  const recipientEmail = req.body?.recipientEmail ? String(req.body.recipientEmail) : undefined;

  const result = await dispatchPacketService.generateAndTransmitPacket(
    companyId,
    loadId,
    carrierScac,
    recipientEmail
  );
  res.status(200).json({ success: true, ...result });
});

export const getDispatchPacket = asyncHandler(async (req: AuthRequest, res: Response) => {
  const companyId = requireCompany(req);
  const loadId = req.params.loadId;
  const packet = await dispatchPacketService.getDispatchPacket(companyId, loadId);
  if (!packet) {
    throw new AppError(404, `No dispatch packet found for load or packet ID ${loadId}`);
  }
  res.status(200).json({ success: true, packet });
});

export const startWaterfall = asyncHandler(async (req: AuthRequest, res: Response) => {
  const companyId = requireCompany(req);
  const loadId = req.params.loadId;
  const parsed = StartWaterfallSchema.safeParse(req.body);
  if (!parsed.success) {
    throw new AppError(400, `Validation failed: ${parsed.error.issues[0]?.message}`);
  }
  const result = await waterfallTenderingService.startWaterfall(companyId, loadId, parsed.data);
  res.status(200).json({ success: true, ...result });
});

export const acceptTender = asyncHandler(async (req: AuthRequest, res: Response) => {
  const companyId = requireCompany(req);
  const tenderId = req.params.tenderId;
  const tender = await waterfallTenderingService.acceptTender(companyId, tenderId);
  res.status(200).json({ success: true, tender });
});

export const rejectTender = asyncHandler(async (req: AuthRequest, res: Response) => {
  const companyId = requireCompany(req);
  const tenderId = req.params.tenderId;
  const reason = req.body?.reason ? String(req.body.reason) : undefined;
  const tender = await waterfallTenderingService.rejectTender(companyId, tenderId, reason);
  res.status(200).json({ success: true, tender });
});

export const getLoadTenders = asyncHandler(async (req: AuthRequest, res: Response) => {
  const companyId = requireCompany(req);
  const loadId = req.params.loadId;
  const tenders = await waterfallTenderingService.listLoadTenders(companyId, loadId);
  res.status(200).json({ success: true, tenders, count: tenders.length });
});

export const getControlTowerFunnel = asyncHandler(async (req: AuthRequest, res: Response) => {
  const companyId = requireCompany(req);
  const funnel = await waterfallTenderingService.getControlTowerFunnel(companyId);
  res.status(200).json({ success: true, ...funnel });
});

export const forceTimeout = asyncHandler(async (req: AuthRequest, res: Response) => {
  const companyId = requireCompany(req);
  const tenderId = req.params.tenderId;
  const result = await waterfallTenderingService.forceTimeout(companyId, tenderId);
  res.status(200).json(result);
});

export const withdrawTender = asyncHandler(async (req: AuthRequest, res: Response) => {
  const companyId = requireCompany(req);
  const loadId = req.params.loadId;
  const reason = req.body?.reason ? String(req.body.reason) : undefined;
  const result = await waterfallTenderingService.withdrawTender(companyId, loadId, { reason });
  res.status(200).json(result);
});

export const extendTimeout = asyncHandler(async (req: AuthRequest, res: Response) => {
  const companyId = requireCompany(req);
  const tenderId = req.params.tenderId;
  const extensionMinutes = Number(req.body?.extensionMinutes) || 15;
  const tender = await waterfallTenderingService.extendTimeout(companyId, tenderId, {
    extensionMinutes,
  });
  res.status(200).json({ success: true, tender });
});




