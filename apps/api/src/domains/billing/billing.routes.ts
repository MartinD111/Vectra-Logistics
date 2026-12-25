import { Router } from 'express';
import { authenticateToken, requireRole } from '../../core/auth/middleware';
import { requireCapability } from '../../core/capabilities';
import {
  listClients, createClient, updateClient, evaluateVat,
  listInvoices, approveInvoice, markInvoicePaid, waiveInvoice,
} from './billing.controller';

const router = Router();
router.use(authenticateToken);

router.get('/clients', requireCapability('record.read'), listClients);
router.post('/clients', requireCapability('record.write'), createClient);
router.patch('/clients/:id', requireCapability('record.write'), updateClient);

router.post('/vat/evaluate', requireCapability('record.read'), evaluateVat);

router.get('/invoices', requireCapability('record.read'), listInvoices);
router.post('/invoices/:id/approve', requireCapability('finance.manage'), approveInvoice);
router.post('/invoices/:id/pay', requireCapability('finance.manage'), markInvoicePaid);
router.post('/invoices/:id/waive', requireRole(['admin']), waiveInvoice);

export default router;
