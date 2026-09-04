import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ediParser } from './edi.parser';
import { ediSerializer } from './edi.serializer';
import { Edi210LineItemLoop } from './edi.types';

describe('EDI 210 Parser & Serializer Unit Tests', () => {
  const sample210Standard = [
    'ISA*00*          *00*          *ZZ*CARRIER123     *ZZ*VECTRAPLATFORM *260904*1030*U*00401*000000010*0*P*:~',
    'GS*IM*CARRIER123*VECTRAPLATFORM*20260904*1030*10*X*004010~',
    'ST*210*0001~',
    'B3*B*INV-2026-0001*LD-1049*PP*K*20260904*1915.00**20260905*035*VECT~',
    'C3*EUR~',
    'L11*PO-9912*PO~',
    'G62*11*20260904~',
    'G62*35*20260905~',
    'N1*SH*Origin Shipper Koper~',
    'N3*Vojkovo Nabrezje 38~',
    'N4*Koper**6000*SVN~',
    'N1*CN*Munich Retail Distribution~',
    'N3*Industriestrasse 12~',
    'N4*Munich*BY*80331*DEU~',
    'N1*BT*Acme Corporation*TX*DE811907980~',
    'N3*Hauptstrasse 45~',
    'N4*Berlin**10115*DEU~',
    'N7*TR*KP-TR-882~',
    'LX*1~',
    'L5*1*Linehaul Freight Transport*FAK*N~',
    'L0*1*24000*K*24000*G***33*PL~',
    'L1*1*1500.00*FR*1500.00****400*Linehaul Freight Rate~',
    'LX*2~',
    'L5*2*Fuel Surcharge (12%)*FAK*N~',
    'L1*2*180.00*FR*180.00****FSC*Fuel Surcharge (12%)~',
    'LX*3~',
    'L5*3*Facility Detention (2.0 hrs)*FAK*N~',
    'L1*3*75.00*HR*150.00****DET*Facility Detention~',
    'LX*4~',
    'L5*4*Highway Tolls*FAK*N~',
    'L1*4*85.00*FR*85.00****TOL*Highway Toll Surcharge~',
    'L3*24000*G***1915.00**1915.00~',
    'SE*32*0001~',
    'GE*1*10~',
    'IEA*1*000000010~',
  ].join('\n');

  const sample210ArithmeticMismatch = [
    'ISA*00*          *00*          *ZZ*CARRIER123     *ZZ*VECTRAPLATFORM *260904*1030*U*00401*000000011*0*P*:~',
    'GS*IM*CARRIER123*VECTRAPLATFORM*20260904*1030*11*X*004010~',
    'ST*210*0002~',
    'B3*B*INV-2026-0002*LD-1050*PP*K*20260904*2000.00**20260905*035*VECT~',
    'C3*EUR~',
    'LX*1~',
    'L5*1*Freight Line Item*FAK*N~',
    'L1*1*1200.00*FR*1200.00****400~',
    'L3*20000*G***2500.00**2500.00~',
    'SE*9*0002~',
    'GE*1*11~',
    'IEA*1*000000011~',
  ].join('\n');

  describe('parse210', () => {
    it('parses valid EDI 210 freight invoice with linehaul, FSC, detention, and tolls', () => {
      const { document, validation } = ediParser.parse210(sample210Standard);

      assert.equal(validation.valid, true);
      assert.equal(validation.errors.length, 0);
      assert.equal(document.b3.invoiceNumber, 'INV-2026-0001');
      assert.equal(document.b3.shipmentId, 'LD-1049');
      assert.equal(document.b3.paymentMethod, 'PP');
      assert.equal(document.b3.scac, 'VECT');
      assert.equal(document.b3.deliveryDate, '20260905');
      assert.equal(document.b3.netAmountDue, 1915.00);

      assert.ok(document.c3);
      assert.equal(document.c3.currencyCode, 'EUR');

      // Parties: SH, CN, BT
      assert.equal(document.entities.length, 3);
      const bt = document.entities.find((e) => e.n1.entityIdentifier === 'BT');
      assert.ok(bt);
      assert.equal(bt.n1.name, 'Acme Corporation');
      assert.equal(bt.n1.id, 'DE811907980');

      // Equipment
      assert.ok(document.equipment);
      assert.equal(document.equipment.equipmentNumber, 'KP-TR-882');

      // Line items: 4 loops
      assert.equal(document.lineItems.length, 4);
      const [li1, li2, li3, li4] = document.lineItems;

      assert.equal(li1.lx, 1);
      assert.equal(li1.l1.chargeAmount, 1500.00);
      assert.equal(li1.l1.specialChargeCode, '400');

      assert.equal(li2.lx, 2);
      assert.equal(li2.l1.chargeAmount, 180.00);
      assert.equal(li2.l1.specialChargeCode, 'FSC');

      assert.equal(li3.lx, 3);
      assert.equal(li3.l1.chargeAmount, 150.00);
      assert.equal(li3.l1.specialChargeCode, 'DET');

      assert.equal(li4.lx, 4);
      assert.equal(li4.l1.chargeAmount, 85.00);
      assert.equal(li4.l1.specialChargeCode, 'TOL');

      // Summary L3
      assert.equal(document.l3.chargeAmount, 1915.00);
    });

    it('detects arithmetic discrepancies between line items and totals', () => {
      const { validation } = ediParser.parse210(sample210ArithmeticMismatch);
      assert.ok(validation.warnings.length > 0);
      const hasArithmeticWarning = validation.warnings.some((w) => w.includes('Arithmetic discrepancy'));
      assert.equal(hasArithmeticWarning, true);
    });

    it('rejects invalid or empty EDI 210 documents', () => {
      const emptyResult = ediParser.parse210('');
      assert.equal(emptyResult.validation.valid, false);
      assert.equal(emptyResult.validation.errors[0], 'Empty EDI content');

      const missingB3 = [
        'ISA*00*          *00*          *ZZ*CARRIER123     *ZZ*VECTRAPLATFORM *260904*1030*U*00401*000000010*0*P*:~',
        'GS*IM*CARRIER123*VECTRAPLATFORM*20260904*1030*10*X*004010~',
        'ST*210*0001~',
        'SE*4*0001~',
        'GE*1*10~',
        'IEA*1*000000010~',
      ].join('\n');

      const res = ediParser.parse210(missingB3);
      assert.equal(res.validation.valid, false);
      assert.ok(res.validation.errors.some((e) => e.includes('Missing mandatory B302')));
    });
  });

  describe('ediSerializer 210 formatting', () => {
    it('formats B3 segment correctly', () => {
      const b3Str = ediSerializer.formatB3({
        invoiceNumber: 'INV-2026-0001',
        shipmentId: 'LD-1049',
        paymentMethod: 'PP',
        weightUnit: 'K',
        invoiceDate: '20260904',
        netAmountDue: 1915.00,
        deliveryDate: '20260905',
        dateTimeQualifier: '035',
        scac: 'VECT',
      });
      assert.equal(b3Str, 'B3**INV-2026-0001*LD-1049*PP*K*20260904*1915.00**20260905*035*VECT~');
    });

    it('formats C3 and N7 segments correctly', () => {
      const c3Str = ediSerializer.formatC3({ currencyCode: 'EUR' });
      assert.equal(c3Str, 'C3*EUR~');

      const n7Str = ediSerializer.formatN7({
        equipmentInitial: 'TR',
        equipmentNumber: 'KP-TR-882',
        equipmentDescCode: 'TL',
      });
      assert.equal(n7Str, 'N7*TR*KP-TR-882*********TL~');
    });

    it('formats line item loop (LX, L5, L0, L1) correctly', () => {
      const item: Edi210LineItemLoop = {
        lx: 1,
        l5: { sequenceNumber: 1, description: 'Linehaul Freight Transport', commodityCode: 'FAK', commodityCodeQualifier: 'N' },
        l0: { sequenceNumber: 1, billedWeight: 24000, weightQualifier: 'G', grossWeight: 24000, grossWeightQualifier: 'G', ladingQuantity: 33, packagingCode: 'PL', weightUnit: 'K' },
        l1: { sequenceNumber: 1, freightRate: 1500.00, rateQualifier: 'FR', chargeAmount: 1500.00, specialChargeCode: '400', specialChargeDesc: 'Base Rate' },
      };

      const lines = ediSerializer.format210LineItem(item);
      assert.equal(lines.length, 4);
      assert.equal(lines[0], 'LX*1~');
      assert.equal(lines[1], 'L5*1*Linehaul Freight Transport*FAK*N~');
      assert.equal(lines[2], 'L0*1*24000*G*24000*G***33*PL**K~');
      assert.equal(lines[3], 'L1*1*1500.00*FR*1500.00****400****Base Rate~');
    });
  });
});
