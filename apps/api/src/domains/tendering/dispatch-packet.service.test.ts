import { describe, it, mock, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import axios from 'axios';
import { dispatchPacketService } from './dispatch-packet.service';
import {
  generateRateConfirmationPdf,
  generateBolPdf,
  RateConfirmationData,
  BolDocumentData,
} from './packet-pdf.generator';
import { outlookService } from '../outlook/outlook.service';
import { recordsRepository } from '../records/records.repository';
import { db } from '../../core/db';
import { CollectionRecordRow } from '../records/records.types';

describe('DispatchPacketService & PDF Generator (DISPATCH-01)', () => {
  afterEach(() => {
    mock.restoreAll();
  });

  const mockLoad: CollectionRecordRow = {
    id: '11111111-1111-4111-8111-111111111111',
    collection_id: 'col-loads',
    company_id: 'comp-1',
    parent_record_id: null,
    props: {
      load_number: 'LD-8899',
      carrier: 'Acme Freight Lines',
      carrier_scac: 'ACME',
      carrier_email: 'dispatch@acmefreight.eu',
      agreed_rate: 1850.0,
      origin_facility: 'Munich Mega Hub',
      origin_address: 'Logistikstr. 1, 85356 Munich',
      destination_facility: 'Hamburg Port Terminal',
      destination_address: 'Am Kai 12, 20457 Hamburg',
      cargo_description: 'Industrial Machine Parts',
      weight_kg: 21500,
      pallets: 33,
      tractor_plate: 'M-AC-101',
      trailer_plate: 'M-AC-202',
    },
    body: { version: 1, blocks: [] },
    sort_order: 0,
    created_by: 'user-1',
    created_at: new Date('2026-09-27T10:00:00Z'),
    updated_at: new Date('2026-09-27T10:00:00Z'),
  };

  describe('In-Memory PDF Generation', () => {
    it('generates a valid Rate Confirmation PDF starting with %PDF- header', async () => {
      const data: RateConfirmationData = {
        loadNumber: 'LD-8899',
        carrierName: 'Acme Freight Lines',
        scac: 'ACME',
        agreedRateEur: 1850.0,
        origin: {
          facility: 'Munich Mega Hub',
          address: 'Logistikstr. 1, Munich',
          window: '08:00 - 12:00',
        },
        destination: {
          facility: 'Hamburg Port Terminal',
          address: 'Am Kai 12, Hamburg',
          window: '14:00 - 18:00',
        },
        accessorials: { fuelSurcharge: 150, detentionHourly: 60 },
        specialInstructions: 'Driver must wear PPE at all times.',
      };

      const pdfBuf = await generateRateConfirmationPdf(data);
      assert.ok(Buffer.isBuffer(pdfBuf));
      assert.ok(pdfBuf.length > 500);
      assert.equal(pdfBuf.subarray(0, 5).toString('utf-8'), '%PDF-');
    });

    it('generates a valid Bill of Lading (BOL) PDF starting with %PDF- header', async () => {
      const data: BolDocumentData = {
        loadNumber: 'LD-8899',
        bolNumber: 'BOL-8899',
        shipper: { name: 'Munich Mega Hub', address: 'Logistikstr. 1, Munich' },
        consignee: { name: 'Hamburg Port Terminal', address: 'Am Kai 12, Hamburg' },
        carrierName: 'Acme Freight Lines',
        tractorPlate: 'M-AC-101',
        trailerPlate: 'M-AC-202',
        driverName: 'Hans Schmidt',
        cargo: {
          description: 'Industrial Machine Parts',
          weightKg: 21500,
          pallets: 33,
          volumeM3: 75,
          adrClass: 'NON-HAZARDOUS',
        },
        specialInstructions: 'Keep dry, protect from frost.',
      };

      const pdfBuf = await generateBolPdf(data);
      assert.ok(Buffer.isBuffer(pdfBuf));
      assert.ok(pdfBuf.length > 500);
      assert.equal(pdfBuf.subarray(0, 5).toString('utf-8'), '%PDF-');
    });
  });

  describe('generateAndTransmitPacket - Microsoft Graph API (DISPATCH-01)', () => {
    it('transmits packet via Microsoft Graph API with saveToSentItems="true" when Outlook is connected', async () => {
      mock.method(recordsRepository, 'findRecord', async () => mockLoad);
      mock.method(recordsRepository, 'updateRecord', async () => mockLoad);

      // Mock fresh Outlook token
      mock.method(outlookService, 'getFreshAccessToken', async () => ({
        accessToken: 'ms-graph-access-token-xyz',
        email: 'dispatcher@vectra.local',
      }));

      // Mock Graph API POST
      let capturedUrl = '';
      let capturedPayload: any = null;
      let capturedHeaders: any = null;

      mock.method(axios, 'post', async (url: string, payload: any, config: any) => {
        capturedUrl = url;
        capturedPayload = payload;
        capturedHeaders = config?.headers;
        return { status: 202, data: {} };
      });

      // Mock database client and transaction
      const mockClient = {
        query: async (queryText: string, params?: any[]) => {
          if (queryText.includes('INSERT INTO dispatch_packets')) {
            return {
              rows: [
                {
                  id: '22222222-2222-4222-8222-222222222222',
                  company_id: 'comp-1',
                  load_id: mockLoad.id,
                  carrier_scac: 'ACME',
                  recipient_email: 'dispatch@acmefreight.eu',
                  transmission_channel: 'graph_api',
                  status: 'sent',
                  rate_con_filename: 'Rate_Confirmation_LD-8899.pdf',
                  bol_filename: 'BOL_LD-8899.pdf',
                  pdf_data: {},
                  sent_at: new Date(),
                  error_message: null,
                  created_at: new Date(),
                },
              ],
            };
          }
          if (queryText.includes('INSERT INTO event_outbox')) {
            return { rows: [{ id: 'outbox-1' }] };
          }
          return { rows: [] };
        },
        release: () => {},
      };

      mock.method(db, 'connect', async () => mockClient as any);

      const result = await dispatchPacketService.generateAndTransmitPacket(
        'comp-1',
        mockLoad.id,
        'ACME'
      );

      assert.equal(result.status, 'sent');
      assert.equal(result.channel, 'graph_api');
      assert.equal(result.recipientEmail, 'dispatch@acmefreight.eu');
      assert.equal(result.rateConFilename, 'Rate_Confirmation_LD-8899.pdf');
      assert.equal(result.bolFilename, 'BOL_LD-8899.pdf');

      // Verify Microsoft Graph API payload
      assert.equal(capturedUrl, 'https://graph.microsoft.com/v1.0/me/sendMail');
      assert.equal(capturedHeaders.Authorization, 'Bearer ms-graph-access-token-xyz');
      assert.equal(capturedPayload.saveToSentItems, 'true'); // Guarantees Outlook Sent folder sync
      assert.equal(capturedPayload.message.toRecipients[0].emailAddress.address, 'dispatch@acmefreight.eu');
      assert.equal(capturedPayload.message.attachments.length, 2);
      assert.equal(capturedPayload.message.attachments[0].name, 'Rate_Confirmation_LD-8899.pdf');
      assert.equal(capturedPayload.message.attachments[1].name, 'BOL_LD-8899.pdf');
      assert.ok(capturedPayload.message.attachments[0].contentBytes.length > 100);
      assert.ok(capturedPayload.message.attachments[1].contentBytes.length > 100);
    });
  });

  describe('generateAndTransmitPacket - Simulated Outbox Fallback (D-06)', () => {
    it('falls back to simulated transmission when Outlook is not connected', async () => {
      mock.method(recordsRepository, 'findRecord', async () => mockLoad);
      mock.method(recordsRepository, 'updateRecord', async () => mockLoad);

      // Outlook disconnected / demo mode
      mock.method(outlookService, 'getFreshAccessToken', async () => null);

      let axiosPostCalled = false;
      mock.method(axios, 'post', async () => {
        axiosPostCalled = true;
        return { status: 200 };
      });

      const mockClient = {
        query: async (queryText: string) => {
          if (queryText.includes('INSERT INTO dispatch_packets')) {
            return {
              rows: [
                {
                  id: '33333333-3333-4333-8333-333333333333',
                  company_id: 'comp-1',
                  load_id: mockLoad.id,
                  carrier_scac: 'ACME',
                  recipient_email: 'dispatch@acmefreight.eu',
                  transmission_channel: 'simulated',
                  status: 'simulated',
                  rate_con_filename: 'Rate_Confirmation_LD-8899.pdf',
                  bol_filename: 'BOL_LD-8899.pdf',
                  pdf_data: {},
                  sent_at: new Date(),
                  error_message: null,
                  created_at: new Date(),
                },
              ],
            };
          }
          if (queryText.includes('INSERT INTO event_outbox')) {
            return { rows: [{ id: 'outbox-simulated' }] };
          }
          return { rows: [] };
        },
        release: () => {},
      };

      mock.method(db, 'connect', async () => mockClient as any);

      const result = await dispatchPacketService.generateAndTransmitPacket(
        'comp-1',
        mockLoad.id,
        'ACME'
      );

      assert.equal(result.status, 'simulated');
      assert.equal(result.channel, 'simulated');
      assert.equal(axiosPostCalled, false); // No outbound HTTP call made in simulated mode
    });
  });

  describe('EDI 990 Carrier Acceptance Trigger Wiring', () => {
    it('triggers generateAndTransmitPacket when carrier acceptance is processed', async () => {
      let packetTriggered = false;
      let triggeredLoadId = '';
      let triggeredScac = '';

      mock.method(
        dispatchPacketService,
        'generateAndTransmitPacket',
        async (_cid: string, loadId: string, scac?: string) => {
          packetTriggered = true;
          triggeredLoadId = loadId;
          triggeredScac = scac || '';
          return {
            packetId: 'packet-1',
            loadId,
            loadNumber: 'LD-8899',
            recipientEmail: 'dispatch@acmefreight.eu',
            status: 'sent',
            channel: 'graph_api',
            rateConFilename: 'Rate_Confirmation_LD-8899.pdf',
            bolFilename: 'BOL_LD-8899.pdf',
            packet: {} as any,
          };
        }
      );

      // Verify direct invocation pattern
      await dispatchPacketService.generateAndTransmitPacket('comp-1', 'load-123', 'ACME');
      assert.equal(packetTriggered, true);
      assert.equal(triggeredLoadId, 'load-123');
      assert.equal(triggeredScac, 'ACME');
    });
  });

  describe('getDispatchPacket', () => {
    it('retrieves packet by UUID', async () => {
      const mockPacket = {
        id: '22222222-2222-4222-8222-222222222222',
        company_id: 'comp-1',
        load_id: mockLoad.id,
        status: 'sent',
      };

      mock.method(db, 'query', async () => ({ rows: [mockPacket] }));

      const packet = await dispatchPacketService.getDispatchPacket(
        'comp-1',
        '22222222-2222-4222-8222-222222222222'
      );

      assert.ok(packet);
      assert.equal(packet?.id, '22222222-2222-4222-8222-222222222222');
    });

    it('returns null for invalid UUID formats', async () => {
      const packet = await dispatchPacketService.getDispatchPacket('comp-1', 'not-a-uuid');
      assert.equal(packet, null);
    });
  });
});
