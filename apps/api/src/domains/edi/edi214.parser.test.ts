import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ediParser } from './edi.parser';
import { ediSerializer } from './edi.serializer';
import { Edi214MilestoneLoop } from './edi.types';

describe('EDI 214 Parser & Serializer Unit Tests', () => {
  const sample214Departure = [
    'ISA*00*          *00*          *ZZ*CARRIER123     *ZZ*VECTRAPLATFORM *260904*1030*U*00401*000000010*0*P*:~',
    'GS*QM*CARRIER123*VECTRAPLATFORM*20260904*1030*10*X*004010~',
    'ST*214*0001~',
    'B10*LD-1049*SH-901*VECT~',
    'L11*PO-9912*PO~',
    'N1*SH*Acme Logistics~',
    'LX*1~',
    'AT7*AF*NS***20260904*1030*LT~',
    'MS1*Koper**SVN~',
    'MS2*VECT*KP-TR-882~',
    'SE*9*0001~',
    'GE*1*10~',
    'IEA*1*000000010~',
  ].join('\n');

  const sample214Exception = [
    'ISA*00*          *00*          *ZZ*CARRIER123     *ZZ*VECTRAPLATFORM *260904*1430*U*00401*000000011*0*P*:~',
    'GS*QM*CARRIER123*VECTRAPLATFORM*20260904*1430*11*X*004010~',
    'ST*214*0002~',
    'B10*LD-1049*SH-901*VECT~',
    'LX*1~',
    'AT7*SD*TC***20260904*1430*LT~',
    'MS1*Ljubljana**SVN~',
    'MS2*VECT*KP-TR-882~',
    'K1*Severe traffic congestion on A1 motorway towards Austria.~',
    'SE*9*0002~',
    'GE*1*11~',
    'IEA*1*000000011~',
  ].join('\n');

  const sample214MultiMilestone = [
    'ISA*00*          *00*          *ZZ*CARRIER123     *ZZ*VECTRAPLATFORM *260904*1800*U*00401*000000012*0*P*:~',
    'GS*QM*CARRIER123*VECTRAPLATFORM*20260904*1800*12*X*004010~',
    'ST*214*0003~',
    'B10*LD-1049*SH-901*VECT~',
    'LX*1~',
    'AT7*X3*NS***20260904*0900*LT~',
    'MS1*Koper**SVN~',
    'LX*2~',
    'AT7*AF*NS***20260904*1030*LT~',
    'MS1*Koper**SVN~',
    'LX*3~',
    'AT7*X6*NS***20260904*1400*LT~',
    'MS1*Salzburg**AUT~',
    'LX*4~',
    'AT7*D1*NS***20260905*1100*LT~',
    'MS1*Munich*BY*DEU~',
    'SE*16*0003~',
    'GE*1*12~',
    'IEA*1*000000012~',
  ].join('\n');

  describe('parse214', () => {
    it('parses valid single milestone departure EDI 214', () => {
      const { document, validation } = ediParser.parse214(sample214Departure);

      assert.equal(validation.valid, true);
      assert.equal(validation.errors.length, 0);
      assert.equal(document.b10.referenceId, 'LD-1049');
      assert.equal(document.b10.shipmentId, 'SH-901');
      assert.equal(document.b10.scac, 'VECT');

      assert.equal(document.milestones.length, 1);
      const m1 = document.milestones[0];
      assert.equal(m1.lx, 1);
      assert.equal(m1.at7.statusCode, 'AF');
      assert.equal(m1.at7.statusReasonCode, 'NS');
      assert.equal(m1.at7.date, '20260904');
      assert.equal(m1.at7.time, '1030');
      assert.equal(m1.ms1?.city, 'Koper');
      assert.equal(m1.ms1?.country, 'SVN');
      assert.equal(m1.ms2?.scac, 'VECT');
      assert.equal(m1.ms2?.equipmentNumber, 'KP-TR-882');
    });

    it('parses exception reporting EDI 214 with reason code and remarks', () => {
      const { document, validation } = ediParser.parse214(sample214Exception);

      assert.equal(validation.valid, true);
      assert.equal(document.b10.referenceId, 'LD-1049');
      assert.equal(document.milestones.length, 1);

      const m = document.milestones[0];
      assert.equal(m.at7.statusCode, 'SD');
      assert.equal(m.at7.statusReasonCode, 'TC');
      assert.equal(m.ms1?.city, 'Ljubljana');
      assert.ok(m.remarks && m.remarks.length > 0);
      assert.ok(m.remarks[0].includes('Severe traffic congestion'));
    });

    it('parses multi-milestone shipment tracking EDI 214', () => {
      const { document, validation } = ediParser.parse214(sample214MultiMilestone);

      assert.equal(validation.valid, true);
      assert.equal(document.milestones.length, 4);

      assert.equal(document.milestones[0].at7.statusCode, 'X3');
      assert.equal(document.milestones[1].at7.statusCode, 'AF');
      assert.equal(document.milestones[2].at7.statusCode, 'X6');
      assert.equal(document.milestones[2].ms1?.city, 'Salzburg');
      assert.equal(document.milestones[3].at7.statusCode, 'D1');
      assert.equal(document.milestones[3].ms1?.city, 'Munich');
    });

    it('reports validation error on missing B10 segment or missing AT7 segment', () => {
      const invalidNoB10 = [
        'ISA*00*          *00*          *ZZ*CARRIER123     *ZZ*VECTRAPLATFORM *260904*1030*U*00401*000000010*0*P*:~',
        'GS*QM*CARRIER123*VECTRAPLATFORM*20260904*1030*10*X*004010~',
        'ST*214*0001~',
        'LX*1~',
        'AT7*AF*NS***20260904*1030*LT~',
        'SE*4*0001~',
        'GE*1*10~',
        'IEA*1*000000010~',
      ].join('\n');

      const { validation } = ediParser.parse214(invalidNoB10);
      assert.equal(validation.valid, false);
      assert.ok(validation.errors.some((e) => e.includes('Missing mandatory B10')));
    });

    it('reports validation error when transaction set ID is not 214', () => {
      const invalidSetId = [
        'ISA*00*          *00*          *ZZ*CARRIER123     *ZZ*VECTRAPLATFORM *260904*1030*U*00401*000000010*0*P*:~',
        'GS*QM*CARRIER123*VECTRAPLATFORM*20260904*1030*10*X*004010~',
        'ST*999*0001~',
        'B10*LD-1049*SH-901*VECT~',
        'AT7*AF*NS***20260904*1030*LT~',
        'SE*4*0001~',
        'GE*1*10~',
        'IEA*1*000000010~',
      ].join('\n');

      const { validation } = ediParser.parse214(invalidSetId);
      assert.equal(validation.valid, false);
      assert.ok(validation.errors.some((e) => e.includes('Invalid transaction set ID')));
    });
  });

  describe('ediSerializer for 214', () => {
    it('formats B10 segment correctly', () => {
      const b10 = ediSerializer.formatB10({
        referenceId: 'LD-9921',
        shipmentId: 'SH-441',
        scac: 'VECT',
      });
      assert.equal(b10, 'B10*LD-9921*SH-441*VECT~');
    });

    it('formats AT7 segment correctly', () => {
      const at7 = ediSerializer.formatAt7({
        statusCode: 'AF',
        statusReasonCode: 'NS',
        date: '20260904',
        time: '0830',
        timeCode: 'LT',
      });
      assert.equal(at7, 'AT7*AF*NS***20260904*0830*LT~');
    });

    it('formats 214 milestone loop correctly', () => {
      const milestone: Edi214MilestoneLoop = {
        lx: 1,
        at7: {
          statusCode: 'D1',
          statusReasonCode: 'NS',
          date: '20260905',
          time: '1400',
        },
        ms1: {
          city: 'Munich',
          state: 'BY',
          country: 'DEU',
        },
        ms2: {
          scac: 'VECT',
          equipmentNumber: 'TR-100',
        },
        remarks: ['Delivered safely'],
      };

      const lines = ediSerializer.format214Milestone(milestone);
      assert.equal(lines.length, 5);
      assert.equal(lines[0], 'LX*1~');
      assert.equal(lines[1], 'AT7*D1*NS***20260905*1400*LT~');
      assert.equal(lines[2], 'MS1*Munich*BY*DEU~');
      assert.equal(lines[3], 'MS2*VECT*TR-100~');
      assert.equal(lines[4], 'K1*Delivered safely~');
    });

    it('builds full 214 interchange with QM functional group', () => {
      const setSegments = [
        ediSerializer.formatSt({ transactionSetId: '214', controlNumber: '0001' }),
        ediSerializer.formatB10({ referenceId: 'LD-1', shipmentId: 'SH-1', scac: 'VECT' }),
        ...ediSerializer.format214Milestone({
          lx: 1,
          at7: { statusCode: 'AF', date: '20260904', time: '1000' },
          ms1: { city: 'Koper', country: 'SVN' },
        }),
        ediSerializer.formatSe(6, '0001'),
      ];

      const fullEdi = ediSerializer.buildInterchange(
        [{ setSegments, controlNumber: '0001', functionalCode: 'QM' }],
        { senderId: 'VECTRA', receiverId: 'CARRIER', controlNumber: '1' }
      );

      assert.ok(fullEdi.includes('GS*QM*VECTRA*CARRIER*'));
      assert.ok(fullEdi.includes('ST*214*0001~'));
      assert.ok(fullEdi.includes('B10*LD-1*SH-1*VECT~'));
      assert.ok(fullEdi.includes('AT7*AF****20260904*1000*LT~'));
      assert.ok(fullEdi.includes('SE*6*0001~'));
    });
  });
});
