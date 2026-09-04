import { Router } from 'express';
import { authenticateToken } from '../../core/auth/middleware';
import {
  generate204Handler,
  validate204Handler,
  import204Handler,
  process990Handler,
  generate990Handler,
  generate214Handler,
  validate214Handler,
  import214Handler,
  getLoadMilestonesHandler,
  generate210Handler,
  validate210Handler,
  import210Handler,
  getLoadInvoiceHandler,
  listTransactionsHandler,
  getTransactionHandler,
  downloadTransactionHandler,
} from './edi.controller';

const router = Router();

// All EDI endpoints require authenticated JWT
router.use(authenticateToken);

// EDI 204 Load Tender Endpoints
router.post('/loads/:loadId/tender/204', generate204Handler);
router.post('/tender/204/validate', validate204Handler);
router.post('/tender/204/import', import204Handler);

// EDI 990 Tender Response Endpoints
router.post('/tender/990/response', process990Handler);
router.post('/loads/:loadId/tender/990', generate990Handler);

// EDI 214 Shipment Status Endpoints
router.post('/loads/:loadId/status/214', generate214Handler);
router.post('/status/214/validate', validate214Handler);
router.post('/status/214/import', import214Handler);
router.get('/loads/:loadId/milestones', getLoadMilestonesHandler);

// EDI 210 Freight Invoicing Endpoints
router.post('/loads/:loadId/invoice/210', generate210Handler);
router.get('/loads/:loadId/invoice', getLoadInvoiceHandler);
router.post('/invoice/210/validate', validate210Handler);
router.post('/invoice/210/import', import210Handler);

// EDI Audit & Transaction Log Endpoints
router.get('/transactions', listTransactionsHandler);
router.get('/transactions/:id', getTransactionHandler);
router.get('/transactions/:id/download', downloadTransactionHandler);

export default router;
