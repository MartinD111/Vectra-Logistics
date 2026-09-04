import { describe, it, mock, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { edi210Service } from './edi210.service';
import { recordsRepository } from '../records/records.repository';
import { billingRepository } from '../billing/billing.repository';
import { ediRepository } from './edi.repository';
import type { CollectionRecordRow, DataCollectionRow } from '../records/records.types';
import type { EdiTransactionRow } from './edi.types';
import type { InvoiceRecord, ClientRecord } from '../billing/billing.repository';

function createMockRecord(
  id: string,
  collectionId: string,
  props: Record<string, unknown> = {}
): CollectionRecordRow {
  return {
    id,
    company_id: 'comp-1',
    collection_id: collectionId,
    parent_record_id: null,
    props,
    body: { version: 1, blocks: [] },
    sort_order: 0,
    created_by: 'user-1',
    created_at: new Date(),
    updated_at: new Date(),
  };
}

describe('Edi210Service', () => {
  afterEach(() => {
    mock.restoreAll();
  });

  const validSample210 = [
    'ISA*00*          *00*          *ZZ*CARRIER123     *ZZ*VECTRAPLATFORM *260904*1200*U*00401*000000020*0*P*:~',
    'GS*IM*CARRIER123*VECTRAPLATFORM*20260904*1200*20*X*004010~',
    'ST*210*0001~',
    'B3**INV-2026-901*LD-1049*PP**20260904*1780.00**20260904*035*VECT~',
    'C3*EUR~',
    'N1*BT*Acme Logistics B.V.*TX*DE123456789~',
    'N3*Industriestrasse 12~',
    'N4*Munich**DEU~',
    'N7*TR*KP-TR-882*TL~',
    'LX*1~',
    'L5*1*Linehaul Freight Transport*FAK*N~',
    'L0*1*24000*G*24000*G*33*PL***K~',
    'L1*1*1500.00*FR*1500.00*400*Linehaul Base Freight~',
    'LX*2~',
    'L5*2*Fuel Surcharge (12%)*FSC*ZZ~',
    'L1*2*12.00*FR*180.00*FSC*Fuel Surcharge 12%~',
    'LX*3~',
    'L5*3*Facility Detention Surcharge*DET*ZZ~',
    'L1*3*100.00*FR*100.00*DET*Detention exceeding 2h~',
    'L3*24000*G***1780.00**1780.00****K~',
    'SE*19*0001~',
    'GE*1*20~',
    'IEA*1*000000020~',
  ].join('\n');

  describe('generateOutbound210', () => {
    it('generates compliant outbound 210 for delivered load with fuel surcharge, accessorials, and reverse-charge VAT', async () => {
      const mockLoad = createMockRecord('load-1', 'col-loads', {
        load_number: 'LD-1049',
        status: 'delivered',
        agreed_rate: 1500.0,
        fuel_surcharge_pct: 12.0,
        detention_fee: 100.0,
        tolls_fee: 50.0,
        carrier: 'carrier-1',
        tender_carrier_scac: 'VECT',
        vehicle_plate: 'KP-TR-882',
        client: 'client-1',
        shipments: ['ship-1'],
      });

      const mockShipment = createMockRecord('ship-1', 'col-ships', {
        reference: 'SH-901',
        origin: 'Koper, SVN',
        destination: 'Munich, DEU',
        weight: 24000,
        pallets: 33,
        client: 'client-1',
      });

      const mockClient: ClientRecord = {
        id: 'client-1',
        company_id: 'comp-1',
        name: 'Acme Logistics GmbH',
        notes: 'Industriestrasse 12',
        country: 'DE',
        vat_id: 'DE123456789',
        credit_limit: 50000,
        outstanding_balance: 0,
        default_rate_eur: 1500,
        email: 'hans@acme.de',
        created_at: new Date(),
        updated_at: new Date(),
      };

      mock.method(recordsRepository, 'findRecord', async (id: string) => {
        if (id === 'load-1') return mockLoad;
        if (id === 'ship-1') return mockShipment;
        return null;
      });

      mock.method(billingRepository, 'findClient', async (clientId: string) => {
        if (clientId === 'client-1') return mockClient;
        return null;
      });

      mock.method(billingRepository, 'nextNumber', async () => 'INV-2026-0042');

      let createdInvoiceInput: any = null;
      mock.method(billingRepository, 'createInvoice', async (input: any) => {
        createdInvoiceInput = input;
        return {
          id: 'inv-42',
          ...input,
          status: 'draft',
          paid_amount: 0,
          created_at: new Date(),
          updated_at: new Date(),
        } as unknown as InvoiceRecord;
      });

      let updatedLoadProps: any = null;
      mock.method(recordsRepository, 'updateRecord', async (id: string, companyId: string, patch: any) => {
        updatedLoadProps = patch.props || patch;
        return createMockRecord(id, 'col-loads', updatedLoadProps);
      });

      let createdTxInput: any = null;
      mock.method(ediRepository, 'createTransaction', async (input: any) => {
        createdTxInput = input;
        return {
          id: 'tx-210-1',
          ...input,
          created_at: new Date(),
          updated_at: new Date(),
        } as EdiTransactionRow;
      });

      const result = await edi210Service.generateOutbound210('comp-1', 'load-1', {
        carrierScac: 'VECT',
      });

      assert.equal(result.success, true);
      assert.ok(result.rawEdi.includes('GS*IM*'));
      assert.ok(result.rawEdi.includes('ST*210*0001~'));
      assert.ok(result.rawEdi.includes('B3**INV-2026-0042*LD-1049*PP*'));
      assert.ok(result.rawEdi.includes('C3*EUR~'));
      assert.ok(result.rawEdi.includes('N1*BT*Acme Logistics GmbH*TX*DE123456789~'));
      assert.ok(result.rawEdi.includes('N7*TR*KP-TR-882'));

      // Linehaul: 1500, FSC: 12% of 1500 = 180, Detention: 100, Tolls: 50 -> Net = 1830.00
      assert.equal(createdInvoiceInput.amountNet, 1830);
      assert.equal(createdInvoiceInput.freightCharge, 1500);
      assert.equal(createdInvoiceInput.fuelSurcharge, 180);
      assert.equal(createdInvoiceInput.vatTreatment, 'reverse_charge');
      assert.equal(createdInvoiceInput.vatRate, 0);
      assert.equal(createdInvoiceInput.amountTotal, 1830);

      // Verify load updated
      assert.equal(updatedLoadProps.invoice_status, 'invoiced');
      assert.equal(updatedLoadProps.invoice_number, 'INV-2026-0042');
      assert.equal(updatedLoadProps.edi_210_status, 'generated');
      assert.equal(updatedLoadProps.total_freight_amount, 1830);

      // Verify transaction recorded
      assert.equal(createdTxInput.transaction_type, '210');
      assert.equal(createdTxInput.direction, 'outbound');
      assert.equal(createdTxInput.carrier_scac, 'VECT');
    });

    it('rejects invoice generation if load status is not delivered or completed', async () => {
      const mockLoad = createMockRecord('load-1', 'col-loads', {
        load_number: 'LD-1049',
        status: 'dispatched',
      });

      mock.method(recordsRepository, 'findRecord', async () => mockLoad);

      await assert.rejects(
        async () => {
          await edi210Service.generateOutbound210('comp-1', 'load-1');
        },
        {
          name: 'AppError',
          message: "Cannot generate freight invoice for load with status 'dispatched'. Load must be delivered or completed.",
        }
      );
    });

    it('rejects invoice generation if load is not found', async () => {
      mock.method(recordsRepository, 'findRecord', async () => null);

      await assert.rejects(
        async () => {
          await edi210Service.generateOutbound210('comp-1', 'load-missing');
        },
        {
          name: 'AppError',
          message: 'Load load-missing not found',
        }
      );
    });
  });

  describe('validate210', () => {
    it('validates a compliant EDI 210 payload successfully', () => {
      const result = edi210Service.validate210(validSample210);
      assert.equal(result.valid, true);
      assert.equal(result.errors.length, 0);
      assert.ok(result.document);
      assert.equal(result.document.b3.invoiceNumber, 'INV-2026-901');
      assert.equal(result.document.b3.netAmountDue, 1780.0);
      assert.equal(result.document.lineItems.length, 3);
    });

    it('detects invalid segment structure or missing required segments', () => {
      const badEdi = [
        'ISA*00*          *00*          *ZZ*CARRIER        *ZZ*RECEIVER       *260904*1200*U*00401*000000001*0*P*:~',
        'GS*IM*CARRIER*RECEIVER*20260904*1200*1*X*004010~',
        'ST*210*0001~',
        'C3*EUR~',
        'SE*3*0001~',
        'GE*1*1~',
        'IEA*1*000000001~',
      ].join('\n');

      const result = edi210Service.validate210(badEdi);
      assert.equal(result.valid, false);
      assert.ok(result.errors.some((e) => e.includes('Missing mandatory B302 Invoice Number')));
    });
  });

  describe('importInbound210', () => {
    it('ingests carrier EDI 210, matches existing load, creates invoice record and inbound transaction', async () => {
      const mockLoad = createMockRecord('load-1', 'col-loads', {
        load_number: 'LD-1049',
        status: 'delivered',
      });

      const mockCollections: DataCollectionRow[] = [
        {
          id: 'col-loads',
          company_id: 'comp-1',
          name: 'Loads',
          schema: [],
          project_id: null,
          folder_id: null,
          created_by: null,
          archived_at: null,
          created_at: new Date(),
          updated_at: new Date(),
        },
      ];

      mock.method(recordsRepository, 'listCollections', async () => mockCollections);
      mock.method(recordsRepository, 'listRecords', async () => [mockLoad]);

      let createdInvoice: any = null;
      mock.method(billingRepository, 'createInvoice', async (input: any) => {
        createdInvoice = input;
        return {
          id: 'inv-carrier-901',
          ...input,
        } as unknown as InvoiceRecord;
      });

      let createdTx: any = null;
      mock.method(ediRepository, 'createTransaction', async (input: any) => {
        createdTx = input;
        return {
          id: 'tx-inbound-210',
          ...input,
        } as EdiTransactionRow;
      });

      let updatedLoad: any = null;
      mock.method(recordsRepository, 'updateRecord', async (id: string, companyId: string, patch: any) => {
        updatedLoad = patch.props || patch;
        return createMockRecord(id, 'col-loads', updatedLoad);
      });

      const result = await edi210Service.importInbound210('comp-1', validSample210);

      assert.equal(result.success, true);
      assert.equal(result.loadId, 'load-1');
      assert.equal(result.invoiceId, 'inv-carrier-901');
      assert.equal(result.transactionId, 'tx-inbound-210');

      assert.equal(createdTx.direction, 'inbound');
      assert.equal(createdTx.transaction_type, '210');
      assert.equal(createdInvoice.number, 'INV-2026-901');
      assert.equal(createdInvoice.amountNet, 1780.0);
      assert.equal(updatedLoad.invoice_status, 'invoiced');
      assert.equal(updatedLoad.edi_210_status, 'processed');
    });

    it('rejects inbound import with malformed EDI content', async () => {
      await assert.rejects(
        async () => {
          await edi210Service.importInbound210('comp-1', 'NOT REAL EDI CONTENT');
        },
        {
          name: 'AppError',
          status: 400,
        }
      );
    });
  });

  describe('getLoadInvoice', () => {
    it('retrieves invoice for a given load', async () => {
      const mockInvoice: Partial<InvoiceRecord> = {
        id: 'inv-42',
        company_id: 'comp-1',
        load_id: 'load-1',
        number: 'INV-2026-0042',
        amount_net: 1830,
        amount_total: 1830,
      };

      mock.method(billingRepository, 'findInvoiceByLoad', async (loadId: string) => {
        if (loadId === 'load-1') return mockInvoice as InvoiceRecord;
        return null;
      });

      const result = await edi210Service.getLoadInvoice('comp-1', 'load-1');
      assert.ok(result.invoice);
      assert.equal(result.invoice.number, 'INV-2026-0042');
    });
  });
});
