import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ediParser } from './edi.parser';
import { ediSerializer } from './edi.serializer';

describe('EdiParser & EdiSerializer', () => {
  const sample204 = [
    'ISA*00*          *00*          *ZZ*VECTRAPLATFORM *ZZ*CARRIER123     *260904*1200*U*00401*000000001*0*P*:~',
    'GS*SM*VECTRAPLATFORM*CARRIER123*20260904*1200*1*X*004010~',
    'ST*204*0001~',
    'B2**VECT**LD-1049**PP~',
    'B2A*00*LT~',
    'L11*PO-9912*PO~',
    'G62*10*20260904*I*0800~',
    'N1*SH*Acme European Shipper*93*SH-01~',
    'N3*Port Terminal 1~',
    'N4*Koper**6000*SVN~',
    'S5*1*LD*24000*K*33*PL~',
    'G62*10*20260904*U*0900~',
    'N1*SF*Koper Warehouse 4~',
    'N3*Vojkovo Nabrezje 38~',
    'N4*Koper**6000*SVN~',
    'OID*ORD-1001**24000*K*33*PL~',
    'S5*2*UL*24000*K*33*PL~',
    'G62*68*20260905*U*1400~',
    'N1*ST*Munich Logistics Depot~',
    'N3*Industriestrasse 12~',
    'N4*Munich*BY*80331*DEU~',
    'L3*24000*G***2850.00~',
    'SE*20*0001~',
    'GE*1*1~',
    'IEA*1*000000001~',
  ].join('\n');

  const sample990Accept = [
    'ISA*00*          *00*          *ZZ*CARRIER123     *ZZ*VECTRAPLATFORM *260904*1230*U*00401*000000002*0*P*:~',
    'GS*GF*CARRIER123*VECTRAPLATFORM*20260904*1230*2*X*004010~',
    'ST*990*0001~',
    'B1*VECT*LD-1049*20260904*A~',
    'N9*CN*CR-88219~',
    'K1*Load accepted. Equipment reserved.~',
    'SE*6*0001~',
    'GE*1*2~',
    'IEA*1*000000002~',
  ].join('\n');

  const sample990Decline = [
    'ISA*00*          *00*          *ZZ*CARRIER123     *ZZ*VECTRAPLATFORM *260904*1230*U*00401*000000003*0*P*:~',
    'GS*GF*CARRIER123*VECTRAPLATFORM*20260904*1230*3*X*004010~',
    'ST*990*0001~',
    'B1*VECT*LD-1049*20260904*D~',
    'K1*Declined: No available trucks for requested pickup date.~',
    'SE*5*0001~',
    'GE*1*3~',
    'IEA*1*000000003~',
  ].join('\n');

  describe('detectDelimiters & tokenize', () => {
    it('detects standard ANSI X12 delimiters from ISA header', () => {
      const delims = ediParser.detectDelimiters(sample204);
      assert.equal(delims.element, '*');
      assert.equal(delims.segment, '~');
      assert.equal(delims.component, ':');
    });

    it('tokenizes lines into segments and elements', () => {
      const { segments } = ediParser.tokenize(sample204);
      assert.equal(segments.length, 25);
      assert.equal(segments[0][0], 'ISA');
      assert.equal(segments[2][0], 'ST');
      assert.equal(segments[2][1], '204');
    });
  });

  describe('parse204', () => {
    it('parses complete EDI 204 document with stops, facilities, and references', () => {
      const { document, validation } = ediParser.parse204(sample204);

      assert.equal(validation.valid, true);
      assert.equal(validation.errors.length, 0);

      // ISA checks
      assert.equal(document.isa.senderId, 'VECTRAPLATFORM');
      assert.equal(document.isa.receiverId, 'CARRIER123');

      // ST & B2 checks
      assert.equal(document.st.transactionSetId, '204');
      assert.equal(document.b2.scac, 'VECT');
      assert.equal(document.b2.shipmentId, 'LD-1049');
      assert.equal(document.b2.paymentMethod, 'PP');

      // Stops checks
      assert.equal(document.stops.length, 2);

      // Stop 1 (Pickup)
      const stop1 = document.stops[0];
      assert.equal(stop1.s5.sequenceNumber, 1);
      assert.equal(stop1.s5.reasonCode, 'LD');
      assert.equal(stop1.s5.weight, 24000);
      assert.equal(stop1.facility?.n1.name, 'Koper Warehouse 4');
      assert.equal(stop1.facility?.n4?.city, 'Koper');
      assert.equal(stop1.oid?.orderNumber, 'ORD-1001');

      // Stop 2 (Delivery)
      const stop2 = document.stops[1];
      assert.equal(stop2.s5.sequenceNumber, 2);
      assert.equal(stop2.s5.reasonCode, 'UL');
      assert.equal(stop2.facility?.n1.name, 'Munich Logistics Depot');
      assert.equal(stop2.facility?.n4?.city, 'Munich');

      // L3 segment
      assert.equal(document.l3?.grossWeight, 24000);
      assert.equal(document.l3?.chargeAmount, 2850.0);
    });

    it('flags validation error on missing B2 segment or control number mismatch', () => {
      const malformed = 'ST*204*0001~L11*REF*PO~SE*2*0002~';
      const { validation } = ediParser.parse204(malformed);
      assert.equal(validation.valid, false);
      assert.ok(validation.errors.some((e) => e.includes('control number')));
      assert.ok(validation.errors.some((e) => e.includes('B2')));
    });
  });

  describe('parse990', () => {
    it('parses carrier acceptance 990 document', () => {
      const { document, validation } = ediParser.parse990(sample990Accept);

      assert.equal(validation.valid, true);
      assert.equal(validation.errors.length, 0);
      assert.equal(document.b1.scac, 'VECT');
      assert.equal(document.b1.shipmentId, 'LD-1049');
      assert.equal(document.b1.actionCode, 'A');
      assert.equal(document.remarks.length, 1);
      assert.ok(document.remarks[0].includes('accepted'));
    });

    it('parses carrier decline 990 document with rejection reason', () => {
      const { document, validation } = ediParser.parse990(sample990Decline);

      assert.equal(validation.valid, true);
      assert.equal(document.b1.actionCode, 'D');
      assert.ok(document.remarks[0].includes('No available trucks'));
    });
  });

  describe('ediSerializer', () => {
    it('formats strict 106-character ISA header', () => {
      const isa = ediSerializer.formatIsa({
        senderId: 'VECTRA',
        receiverId: 'CARRIER',
        controlNumber: '1',
      });
      assert.equal(isa.length, 106);
      assert.ok(isa.startsWith('ISA*00*'));
      assert.ok(isa.endsWith(':~'));
    });

    it('serializes a complete 204 interchange round-trip', () => {
      const st = ediSerializer.formatSt({ transactionSetId: '204', controlNumber: '0001' });
      const b2 = ediSerializer.formatB2({ scac: 'VECT', shipmentId: 'LD-99', paymentMethod: 'PP' });
      const b2a = ediSerializer.formatB2a({ purposeCode: '00', operationCode: 'LT' });
      const s1 = ediSerializer.formatStop({ sequenceNumber: 1, reasonCode: 'LD', weight: 10000 });
      const s2 = ediSerializer.formatStop({ sequenceNumber: 2, reasonCode: 'UL', weight: 10000 });
      const l3 = ediSerializer.formatL3({ grossWeight: 10000, chargeAmount: 1500 });
      const inner = [st, b2, b2a, ...s1, ...s2, l3];
      const se = ediSerializer.formatSe(inner.length + 1, '0001');
      inner.push(se);

      const fullEdi = ediSerializer.buildInterchange([
        {
          setSegments: inner,
          controlNumber: '0001',
          functionalCode: 'SM',
        },
      ]);

      assert.ok(fullEdi.includes('ISA*'));
      assert.ok(fullEdi.includes('GS*SM*'));
      assert.ok(fullEdi.includes('ST*204*0001~'));
      assert.ok(fullEdi.includes('B2**VECT**LD-99**PP~'));
      assert.ok(fullEdi.includes('GE*1*1~'));
      assert.ok(fullEdi.includes('IEA*1*000000001~'));

      // Validate parsed
      const { document, validation } = ediParser.parse204(fullEdi);
      assert.equal(validation.valid, true);
      assert.equal(document.b2.shipmentId, 'LD-99');
      assert.equal(document.stops.length, 2);
    });
  });
});
