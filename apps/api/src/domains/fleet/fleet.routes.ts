import { Router } from 'express';
import { authenticateToken, requireRole } from '../../core/auth/middleware';
import {
  getDispatchToday, getDispatchTower, getFleetOverview, getDrivers, getDriver, createDriver, updateDriver, deleteDriver,
  getVehicles, getVehicle, createVehicle, updateVehicle, deleteVehicle,
} from './fleet.controller';
import {
  getTelematics, getDriversCompliance, getDriverCompliance,
  getFuelAndIdleStatsHandler, getSafetyLeaderboardHandler, getDtcFaultLogHandler,
  calculateSpotQuote, listQuoteCities,
  listExceptions, createException, simulateException, resolveException,
} from './dispatcher.controller';
import {
  reorderStopsHandler,
  updateStopStatusHandler,
  transitionLoadStatusHandler,
  assignEquipmentHandler,
  reportExceptionHandler,
  listWebhooksHandler,
  createWebhookHandler,
  updateWebhookHandler,
  deleteWebhookHandler,
  listWebhookLogsHandler,
  listOutboxEventsHandler,
  attachShipmentHandler, detachShipmentHandler, addDispatchStopHandler, deleteDispatchStopHandler,
} from './dispatch.controller';

const router = Router();

router.use(authenticateToken, requireRole(['carrier', 'admin', 'dispatcher', 'shipper']));

// Must precede parameterised entity routes; this is the sole overview authority.
router.get('/overview', getFleetOverview);

// Dispatch operations (Phase 64 & Phase 71)
router.get('/dispatch/today', getDispatchToday);
router.get('/dispatch/tower', getDispatchTower);
router.post('/loads/:loadId/stops/reorder', reorderStopsHandler);
router.post('/loads/:loadId/stops', addDispatchStopHandler);
router.delete('/loads/:loadId/stops/:stopId', deleteDispatchStopHandler);
router.post('/loads/:loadId/shipments/:shipmentId', attachShipmentHandler);
router.delete('/loads/:loadId/shipments/:shipmentId', detachShipmentHandler);
router.patch('/stops/:stopId/status', updateStopStatusHandler);
router.patch('/loads/:loadId/status', transitionLoadStatusHandler);
router.post('/loads/:loadId/assign-equipment', assignEquipmentHandler);
router.post('/loads/:loadId/exception', reportExceptionHandler);

// Dispatch Outbox & Webhooks (Phase 71)
router.get('/dispatch/webhooks', listWebhooksHandler);
router.post('/dispatch/webhooks', createWebhookHandler);
router.put('/dispatch/webhooks/:id', updateWebhookHandler);
router.delete('/dispatch/webhooks/:id', deleteWebhookHandler);
router.get('/dispatch/webhooks/logs', listWebhookLogsHandler);
router.get('/dispatch/outbox', listOutboxEventsHandler);

// Dispatcher widgets (Phase 2 & Phase 66)
router.get('/telematics', getTelematics);
router.get('/telematics/compliance', getDriversCompliance);
router.get('/telematics/compliance/:driverId', getDriverCompliance);
router.get('/telematics/fuel-idle', getFuelAndIdleStatsHandler);
router.get('/telematics/safety-leaderboard', getSafetyLeaderboardHandler);
router.get('/telematics/dtc-faults', getDtcFaultLogHandler);
router.get('/spot-quote/cities', listQuoteCities);
router.post('/spot-quote', calculateSpotQuote);
router.get('/exceptions', listExceptions);
router.post('/exceptions', createException);
router.post('/exceptions/simulate', simulateException);
router.patch('/exceptions/:id/resolve', resolveException);

router.get('/drivers', getDrivers);
router.get('/drivers/:id', getDriver);
router.post('/drivers', createDriver);
router.put('/drivers/:id', updateDriver);
router.delete('/drivers/:id', deleteDriver);

router.get('/vehicles', getVehicles);
router.get('/vehicles/:id', getVehicle);
router.post('/vehicles', createVehicle);
router.put('/vehicles/:id', updateVehicle);
router.delete('/vehicles/:id', deleteVehicle);

export default router;
