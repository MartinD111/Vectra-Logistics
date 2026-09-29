import { test, describe, mock, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import jwt from 'jsonwebtoken';
import telematicsIngressRouter from './telematics-ingress.routes';
import { telematicsIngressService } from './telematics-ingress.service';
import { db } from '../../core/db';

process.env.ENCRYPTION_KEY = 'a'.repeat(64);
process.env.DEPLOYMENT_MODE = process.env.DEPLOYMENT_MODE || 'cloud';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'a'.repeat(32);

describe('Telematics Ingress Routes HTTP Integration Tests', () => {
  afterEach(() => {
    mock.restoreAll();
  });

  test('POST /:provider returns 401 when no secret or token is provided', async () => {
    const app = express();
    app.use(express.json());
    app.use('/api/v1/telematics/ingress', telematicsIngressRouter);

    const server = app.listen(0);
    const address = server.address();
    const port = typeof address === 'object' && address !== null ? address.port : 0;

    try {
      const res = await fetch(`http://localhost:${port}/api/v1/telematics/ingress/teltonika`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ test: 'payload' }),
      });

      assert.equal(res.status, 401);
      const json = await res.json();
      assert.ok(json.error.includes('x-telematics-secret'));
    } finally {
      server.close();
    }
  });

  test('POST /:provider processes valid payload when x-telematics-secret is supplied', async () => {
    const testCompanyId = '11111111-1111-1111-1111-111111111111';

    // Mock DB company lookup
    mock.method(db, 'query', async (queryText: string) => {
      if (queryText.includes('companies')) {
        return { rows: [{ id: testCompanyId }] };
      }
      return { rows: [] };
    });

    mock.method(telematicsIngressService, 'handleIngress', async () => {
      return {
        success: true,
        recordsProcessed: 1,
        mappedVehicles: ['veh-123'],
        unmappedDevices: [],
      };
    });

    const app = express();
    app.use(express.json());
    app.use('/api/v1/telematics/ingress', telematicsIngressRouter);

    const server = app.listen(0);
    const address = server.address();
    const port = typeof address === 'object' && address !== null ? address.port : 0;

    try {
      const res = await fetch(`http://localhost:${port}/api/v1/telematics/ingress/json`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-telematics-secret': testCompanyId,
        },
        body: JSON.stringify({
          imei: '865001002003004',
          speed: 82,
          rpm: 1800,
        }),
      });

      assert.equal(res.status, 200);
      const json = await res.json();
      assert.equal(json.success, true);
      assert.equal(json.companyId, testCompanyId);
      assert.equal(json.recordsProcessed, 1);
    } finally {
      server.close();
    }
  });

  test('GET /health returns 401 without JWT and 200 with JWT', async () => {
    const testCompanyId = '11111111-1111-1111-1111-111111111111';

    mock.method(telematicsIngressService, 'getIngressHealth', async () => {
      return {
        throughput: { last_1h_pings: 50, last_24h_pings: 1200, pings_per_minute: 0.83 },
        packet_integrity: { crc_failures: 0, sequence_gaps: 0, valid_packets: 50, health_ratio: 100 },
        device_roster: { active: 2, delayed: 0, offline: 1, total: 3 },
        devices: [],
      };
    });

    const app = express();
    app.use(express.json());
    app.use('/api/v1/telematics/ingress', telematicsIngressRouter);

    const server = app.listen(0);
    const address = server.address();
    const port = typeof address === 'object' && address !== null ? address.port : 0;

    try {
      // 1. Without JWT
      const resNoAuth = await fetch(`http://localhost:${port}/api/v1/telematics/ingress/health`);
      assert.equal(resNoAuth.status, 401);

      // 2. With valid JWT
      const token = jwt.sign(
        { id: 'user-1', email: 'dispatch@vectra.test', role: 'dispatcher', company_id: testCompanyId },
        process.env.JWT_SECRET as string
      );

      const resAuth = await fetch(`http://localhost:${port}/api/v1/telematics/ingress/health`, {
        headers: { Authorization: `Bearer ${token}` },
      });

      assert.equal(resAuth.status, 200);
      const diagnostics = await resAuth.json();
      assert.equal(diagnostics.throughput.last_1h_pings, 50);
      assert.equal(diagnostics.device_roster.total, 3);
    } finally {
      server.close();
    }
  });

  test('POST /auto-approve requires JWT and triggers auto-approval sweeper', async () => {
    const testCompanyId = '11111111-1111-1111-1111-111111111111';
    mock.method(telematicsIngressService, 'checkAndAutoApproveStaleStops', async () => {
      return { approvedArrivals: 2, approvedDepartures: 1 };
    });

    const app = express();
    app.use(express.json());
    app.use('/api/v1/telematics/ingress', telematicsIngressRouter);

    const server = app.listen(0);
    const address = server.address();
    const port = typeof address === 'object' && address !== null ? address.port : 0;

    try {
      // 1. Without auth
      const resNoAuth = await fetch(`http://localhost:${port}/api/v1/telematics/ingress/auto-approve`, {
        method: 'POST',
      });
      assert.equal(resNoAuth.status, 401);

      // 2. With valid JWT
      const token = jwt.sign(
        { id: 'user-1', email: 'dispatch@vectra.test', role: 'dispatcher', company_id: testCompanyId },
        process.env.JWT_SECRET as string
      );

      const resAuth = await fetch(`http://localhost:${port}/api/v1/telematics/ingress/auto-approve`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ timeoutMs: 1800000 }),
      });

      assert.equal(resAuth.status, 200);
      const data = await resAuth.json();
      assert.equal(data.success, true);
      assert.equal(data.approvedArrivals, 2);
      assert.equal(data.approvedDepartures, 1);
    } finally {
      server.close();
    }
  });
});
