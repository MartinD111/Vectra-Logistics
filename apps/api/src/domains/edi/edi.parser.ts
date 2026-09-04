import {
  Edi204ParsedDocument,
  Edi990ParsedDocument,
  EdiValidationResult,
  IsaEnvelope,
  GsEnvelope,
  StEnvelope,
  B2Segment,
  B2aSegment,
  L11Segment,
  G62Segment,
  N1Segment,
  N3Segment,
  N4Segment,
  PartyEntity,
  S5Segment,
  OidSegment,
  L3Segment,
  B1Segment,
  B10Segment,
  At7Segment,
  Ms1Segment,
  Ms2Segment,
  Edi214MilestoneLoop,
  Edi214ParsedDocument,
  EdiParsedStop,
} from './edi.types';

export interface Delimiters {
  element: string;
  segment: string;
  component: string;
}

export class EdiParser {
  /**
   * Detect delimiters from raw ANSI X12 text.
   * Standard: ISA element delimiter at pos 3, component at 104, segment at 105.
   */
  detectDelimiters(rawEdi: string): Delimiters {
    const trimmed = rawEdi.trim();
    if (trimmed.startsWith('ISA') && trimmed.length >= 106) {
      return {
        element: trimmed.charAt(3),
        component: trimmed.charAt(104),
        segment: trimmed.charAt(105),
      };
    }

    // Default fallback delimiters
    return {
      element: '*',
      segment: '~',
      component: ':',
    };
  }

  /**
   * Tokenize raw EDI text into segment arrays: [[TAG, elem1, elem2, ...], ...]
   */
  tokenize(rawEdi: string): { segments: string[][]; delimiters: Delimiters } {
    const delimiters = this.detectDelimiters(rawEdi);
    const rawSegments = rawEdi.split(delimiters.segment);

    const segments: string[][] = [];
    for (const rawSeg of rawSegments) {
      const cleanSeg = rawSeg.replace(/[\r\n]+/g, '').trim();
      if (!cleanSeg) continue;
      const elements = cleanSeg.split(delimiters.element);
      segments.push(elements);
    }

    return { segments, delimiters };
  }

  /**
   * Parse an ISA envelope segment
   */
  parseIsa(elements: string[]): IsaEnvelope {
    return {
      authQualifier: elements[1] || '00',
      authInfo: elements[2] || '',
      securityQualifier: elements[3] || '00',
      securityInfo: elements[4] || '',
      senderQualifier: elements[5] || 'ZZ',
      senderId: (elements[6] || '').trim(),
      receiverQualifier: elements[7] || 'ZZ',
      receiverId: (elements[8] || '').trim(),
      date: elements[9] || '',
      time: elements[10] || '',
      repetitionSeparator: elements[11] || 'U',
      controlVersion: elements[12] || '00401',
      controlNumber: elements[13] || '000000001',
      ackRequested: elements[14] || '0',
      usageIndicator: (elements[15] as 'P' | 'T') || 'P',
      componentSeparator: elements[16] || ':',
    };
  }

  /**
   * Parse a GS envelope segment
   */
  parseGs(elements: string[]): GsEnvelope {
    return {
      functionalCode: elements[1] || '',
      senderCode: elements[2] || '',
      receiverCode: elements[3] || '',
      date: elements[4] || '',
      time: elements[5] || '',
      groupControlNumber: elements[6] || '',
      responsibleAgency: elements[7] || 'X',
      version: elements[8] || '004010',
    };
  }

  /**
   * Parse an ST transaction set header
   */
  parseSt(elements: string[]): StEnvelope {
    return {
      transactionSetId: elements[1] || '',
      controlNumber: elements[2] || '',
    };
  }

  /**
   * Parse an ANSI X12 204 Motor Carrier Load Tender document
   */
  parse204(rawEdi: string): { document: Edi204ParsedDocument; validation: EdiValidationResult } {
    const { segments } = this.tokenize(rawEdi);
    const errors: string[] = [];
    const warnings: string[] = [];

    let isa: IsaEnvelope = {
      authQualifier: '00',
      authInfo: '',
      securityQualifier: '00',
      securityInfo: '',
      senderQualifier: 'ZZ',
      senderId: 'UNKNOWN',
      receiverQualifier: 'ZZ',
      receiverId: 'UNKNOWN',
      date: '',
      time: '',
      repetitionSeparator: 'U',
      controlVersion: '00401',
      controlNumber: '000000001',
      ackRequested: '0',
      usageIndicator: 'P',
      componentSeparator: ':',
    };

    let gs: GsEnvelope = {
      functionalCode: 'SM',
      senderCode: 'UNKNOWN',
      receiverCode: 'UNKNOWN',
      date: '',
      time: '',
      groupControlNumber: '1',
      responsibleAgency: 'X',
      version: '004010',
    };

    let st: StEnvelope = {
      transactionSetId: '204',
      controlNumber: '0001',
    };

    let b2: B2Segment = {
      scac: '',
      shipmentId: '',
      paymentMethod: 'PP',
    };

    let b2a: B2aSegment | undefined;
    const references: L11Segment[] = [];
    const dates: G62Segment[] = [];
    const entities: PartyEntity[] = [];
    const stops: EdiParsedStop[] = [];
    let l3: L3Segment | undefined;

    let currentEntity: PartyEntity | null = null;
    let currentStop: EdiParsedStop | null = null;
    let currentStopEntity: PartyEntity | null = null;
    let stIndex = -1;
    let seIndex = -1;

    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      const tag = seg[0].toUpperCase();

      switch (tag) {
        case 'ISA':
          isa = this.parseIsa(seg);
          break;

        case 'GS':
          gs = this.parseGs(seg);
          if (gs.functionalCode !== 'SM') {
            warnings.push(`Expected GS functional identifier 'SM' for EDI 204, received '${gs.functionalCode}'`);
          }
          break;

        case 'ST':
          stIndex = i;
          st = this.parseSt(seg);
          if (st.transactionSetId !== '204') {
            errors.push(`Expected ST transaction set ID '204', received '${st.transactionSetId}'`);
          }
          break;

        case 'B2':
          b2 = {
            tariffAgencyCode: seg[1] || undefined,
            scac: seg[2] || '',
            shipmentId: seg[4] || seg[3] || '',
            paymentMethod: (seg[6] as 'CC' | 'PP' | 'TP') || 'PP',
          };
          break;

        case 'B2A':
          b2a = {
            purposeCode: (seg[1] as '00' | '04' | '01') || '00',
            operationCode: seg[2] || 'LT',
          };
          break;

        case 'L11': {
          const l11: L11Segment = {
            refId: seg[1] || '',
            refQualifier: seg[2] || 'PO',
            description: seg[3] || undefined,
          };
          if (currentStop) {
            currentStop.references.push(l11);
          } else {
            references.push(l11);
          }
          break;
        }

        case 'G62': {
          const g62: G62Segment = {
            dateQualifier: seg[1] || '10',
            date: seg[2] || '',
            timeQualifier: seg[3] || undefined,
            time: seg[4] || undefined,
          };
          if (currentStop) {
            currentStop.g62 = g62;
          } else {
            dates.push(g62);
          }
          break;
        }

        case 'N1': {
          const entity: PartyEntity = {
            n1: {
              entityIdentifier: (seg[1] as any) || 'SH',
              name: seg[2] || '',
              idQualifier: seg[3] || undefined,
              id: seg[4] || undefined,
            },
          };
          if (currentStop) {
            currentStopEntity = entity;
            currentStop.facility = entity;
          } else {
            currentEntity = entity;
            entities.push(entity);
          }
          break;
        }

        case 'N3': {
          const n3: N3Segment = {
            address1: seg[1] || '',
            address2: seg[2] || undefined,
          };
          if (currentStop && currentStopEntity) {
            currentStopEntity.n3 = n3;
          } else if (currentEntity) {
            currentEntity.n3 = n3;
          }
          break;
        }

        case 'N4': {
          const n4: N4Segment = {
            city: seg[1] || '',
            state: seg[2] || undefined,
            postalCode: seg[3] || undefined,
            country: seg[4] || undefined,
          };
          if (currentStop && currentStopEntity) {
            currentStopEntity.n4 = n4;
          } else if (currentEntity) {
            currentEntity.n4 = n4;
          }
          break;
        }

        case 'S5': {
          currentStopEntity = null;
          const s5: S5Segment = {
            sequenceNumber: parseInt(seg[1], 10) || stops.length + 1,
            reasonCode: (seg[2] as 'LD' | 'UL' | 'CL' | 'CU') || 'LD',
            weight: seg[3] ? parseFloat(seg[3]) : undefined,
            weightUnit: (seg[4] as 'K' | 'L') || 'K',
            units: seg[5] ? parseInt(seg[5], 10) : undefined,
            unitQualifier: seg[6] || 'PL',
          };
          currentStop = {
            s5,
            references: [],
          };
          stops.push(currentStop);
          break;
        }

        case 'OID': {
          if (currentStop) {
            currentStop.oid = {
              orderNumber: seg[1] || '',
              unit: seg[2] || undefined,
              weight: seg[3] ? parseFloat(seg[3]) : undefined,
              weightUnit: (seg[4] as 'K' | 'L') || 'K',
              quantity: seg[5] ? parseInt(seg[5], 10) : undefined,
              packagingCode: seg[6] || 'PL',
            };
          }
          break;
        }

        case 'L3': {
          l3 = {
            grossWeight: seg[1] ? parseFloat(seg[1]) : undefined,
            weightQualifier: seg[2] || 'G',
            freightRate: seg[3] ? parseFloat(seg[3]) : undefined,
            rateQualifier: seg[4] || undefined,
            chargeAmount: seg[5] ? parseFloat(seg[5]) : undefined,
          };
          break;
        }

        case 'SE': {
          seIndex = i;
          const expectedCount = parseInt(seg[1], 10);
          const actualCount = stIndex >= 0 ? seIndex - stIndex + 1 : segments.length;
          if (expectedCount !== actualCount) {
            warnings.push(`SE segment count mismatch: declared ${expectedCount}, actual ${actualCount}`);
          }
          if (seg[2] !== st.controlNumber) {
            errors.push(`SE control number '${seg[2]}' does not match ST control number '${st.controlNumber}'`);
          }
          break;
        }
      }
    }

    // Validation checks
    if (!b2.shipmentId && !b2.scac) {
      errors.push('Missing mandatory B2 segment or shipment identification');
    }
    if (stops.length < 2) {
      warnings.push(`Load tender typically requires at least 2 stops (pickup & delivery), found ${stops.length}`);
    }

    const hasPickup = stops.some((s) => s.s5.reasonCode === 'LD' || s.s5.reasonCode === 'CL');
    const hasDelivery = stops.some((s) => s.s5.reasonCode === 'UL' || s.s5.reasonCode === 'CU');
    if (stops.length >= 2 && (!hasPickup || !hasDelivery)) {
      warnings.push('Stops should include at least one Pickup (LD) and one Delivery (UL) reason code');
    }

    const document: Edi204ParsedDocument = {
      isa,
      gs,
      st,
      b2,
      b2a,
      references,
      dates,
      entities,
      stops,
      l3,
      segmentCount: stIndex >= 0 && seIndex >= 0 ? seIndex - stIndex + 1 : segments.length,
      controlNumber: st.controlNumber,
    };

    const validation: EdiValidationResult = {
      valid: errors.length === 0,
      errors,
      warnings,
      segmentCount: document.segmentCount,
      transactionType: '204',
    };

    return { document, validation };
  }

  /**
   * Parse an ANSI X12 990 Response to a Load Tender document
   */
  parse990(rawEdi: string): { document: Edi990ParsedDocument; validation: EdiValidationResult } {
    const { segments } = this.tokenize(rawEdi);
    const errors: string[] = [];
    const warnings: string[] = [];

    let isa: IsaEnvelope = {
      authQualifier: '00',
      authInfo: '',
      securityQualifier: '00',
      securityInfo: '',
      senderQualifier: 'ZZ',
      senderId: 'UNKNOWN',
      receiverQualifier: 'ZZ',
      receiverId: 'UNKNOWN',
      date: '',
      time: '',
      repetitionSeparator: 'U',
      controlVersion: '00401',
      controlNumber: '000000001',
      ackRequested: '0',
      usageIndicator: 'P',
      componentSeparator: ':',
    };

    let gs: GsEnvelope = {
      functionalCode: 'GF',
      senderCode: 'UNKNOWN',
      receiverCode: 'UNKNOWN',
      date: '',
      time: '',
      groupControlNumber: '1',
      responsibleAgency: 'X',
      version: '004010',
    };

    let st: StEnvelope = {
      transactionSetId: '990',
      controlNumber: '0001',
    };

    let b1: B1Segment = {
      scac: '',
      shipmentId: '',
      date: '',
      actionCode: 'A',
    };

    const references: L11Segment[] = [];
    const remarks: string[] = [];
    let stIndex = -1;
    let seIndex = -1;

    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      const tag = seg[0].toUpperCase();

      switch (tag) {
        case 'ISA':
          isa = this.parseIsa(seg);
          break;

        case 'GS':
          gs = this.parseGs(seg);
          if (gs.functionalCode !== 'GF') {
            warnings.push(`Expected GS functional identifier 'GF' for EDI 990, received '${gs.functionalCode}'`);
          }
          break;

        case 'ST':
          stIndex = i;
          st = this.parseSt(seg);
          if (st.transactionSetId !== '990') {
            errors.push(`Expected ST transaction set ID '990', received '${st.transactionSetId}'`);
          }
          break;

        case 'B1':
          b1 = {
            scac: seg[1] || '',
            shipmentId: seg[2] || '',
            date: seg[3] || '',
            actionCode: (seg[4] as 'A' | 'D' | 'C') || 'A',
          };
          break;

        case 'N9':
        case 'L11':
          references.push({
            refId: seg[2] || seg[1] || '',
            refQualifier: seg[1] || 'CN',
          });
          break;

        case 'K1':
          if (seg[1]) remarks.push(seg[1]);
          if (seg[2]) remarks.push(seg[2]);
          break;

        case 'SE': {
          seIndex = i;
          const expectedCount = parseInt(seg[1], 10);
          const actualCount = stIndex >= 0 ? seIndex - stIndex + 1 : segments.length;
          if (expectedCount !== actualCount) {
            warnings.push(`SE segment count mismatch: declared ${expectedCount}, actual ${actualCount}`);
          }
          if (seg[2] !== st.controlNumber) {
            errors.push(`SE control number '${seg[2]}' does not match ST control number '${st.controlNumber}'`);
          }
          break;
        }
      }
    }

    if (!b1.scac || !b1.shipmentId) {
      errors.push('Missing mandatory B1 segment elements (SCAC or Shipment ID)');
    }
    if (!['A', 'D', 'C'].includes(b1.actionCode)) {
      errors.push(`Invalid B104 reservation action code: '${b1.actionCode}'. Must be 'A' (Accept) or 'D' (Decline)`);
    }

    const document: Edi990ParsedDocument = {
      isa,
      gs,
      st,
      b1,
      references,
      remarks,
      segmentCount: stIndex >= 0 && seIndex >= 0 ? seIndex - stIndex + 1 : segments.length,
      controlNumber: st.controlNumber,
    };

    const validation: EdiValidationResult = {
      valid: errors.length === 0,
      errors,
      warnings,
      segmentCount: document.segmentCount,
      transactionType: '990',
    };

    return { document, validation };
  }

  /**
   * Parse a B10 beginning segment for 214 Shipment Status
   */
  parseB10(elements: string[]): B10Segment {
    return {
      referenceId: elements[1] || '',
      shipmentId: elements[2] || '',
      scac: elements[3] || '',
      inquiringPartyRef: elements[4] || undefined,
    };
  }

  /**
   * Parse an AT7 shipment status details segment
   */
  parseAt7(elements: string[]): At7Segment {
    return {
      statusCode: elements[1] || '',
      statusReasonCode: elements[2] || undefined,
      appointmentStatusCode: elements[3] || undefined,
      appointmentReasonCode: elements[4] || undefined,
      date: elements[5] || '',
      time: elements[6] || '',
      timeCode: elements[7] || 'LT',
    };
  }

  /**
   * Parse an MS1 location details segment
   */
  parseMs1(elements: string[]): Ms1Segment {
    return {
      city: elements[1] || '',
      state: elements[2] || undefined,
      country: elements[3] || undefined,
    };
  }

  /**
   * Parse an MS2 equipment details segment
   */
  parseMs2(elements: string[]): Ms2Segment {
    return {
      scac: elements[1] || '',
      equipmentNumber: elements[2] || '',
    };
  }

  /**
   * Parse an ANSI ASC X12 214 Transportation Carrier Shipment Status Message document
   */
  parse214(rawEdi: string): { document: Edi214ParsedDocument; validation: EdiValidationResult } {
    const { segments } = this.tokenize(rawEdi);
    const errors: string[] = [];
    const warnings: string[] = [];

    let isa: IsaEnvelope = {
      authQualifier: '00',
      authInfo: '',
      securityQualifier: '00',
      securityInfo: '',
      senderQualifier: 'ZZ',
      senderId: 'UNKNOWN',
      receiverQualifier: 'ZZ',
      receiverId: 'UNKNOWN',
      date: '',
      time: '',
      repetitionSeparator: 'U',
      controlVersion: '00401',
      controlNumber: '000000001',
      ackRequested: '0',
      usageIndicator: 'P',
      componentSeparator: ':',
    };

    let gs: GsEnvelope = {
      functionalCode: 'QM',
      senderCode: 'UNKNOWN',
      receiverCode: 'UNKNOWN',
      date: '',
      time: '',
      groupControlNumber: '1',
      responsibleAgency: 'X',
      version: '004010',
    };

    let st: StEnvelope = {
      transactionSetId: '214',
      controlNumber: '0001',
    };

    let b10: B10Segment = {
      referenceId: '',
      shipmentId: '',
      scac: '',
    };

    const references: L11Segment[] = [];
    const entities: PartyEntity[] = [];
    const milestones: Edi214MilestoneLoop[] = [];

    let currentEntity: PartyEntity | null = null;
    let currentMilestone: Edi214MilestoneLoop | null = null;
    let stIndex = -1;
    let seIndex = -1;

    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      const tag = seg[0].toUpperCase();

      switch (tag) {
        case 'ISA':
          isa = this.parseIsa(seg);
          break;

        case 'GS':
          gs = this.parseGs(seg);
          if (gs.functionalCode !== 'QM') {
            warnings.push(`Expected GS functional identifier 'QM' for EDI 214, received '${gs.functionalCode}'`);
          }
          break;

        case 'ST':
          stIndex = i;
          st = this.parseSt(seg);
          if (st.transactionSetId !== '214') {
            errors.push(`Invalid transaction set ID: '${st.transactionSetId}'. Expected 214`);
          }
          break;

        case 'B10':
          b10 = this.parseB10(seg);
          break;

        case 'L11':
        case 'N9': {
          const ref: L11Segment = {
            refId: seg[2] || seg[1] || '',
            refQualifier: seg[1] || 'PO',
            description: seg[3] || undefined,
          };
          if (currentMilestone) {
            currentMilestone.references = currentMilestone.references || [];
            currentMilestone.references.push(ref);
          } else {
            references.push(ref);
          }
          break;
        }

        case 'N1':
          if (currentEntity) {
            entities.push(currentEntity);
          }
          currentEntity = {
            n1: {
              entityIdentifier: (seg[1] as any) || 'SH',
              name: seg[2] || '',
              idQualifier: seg[3] || undefined,
              id: seg[4] || undefined,
            },
          };
          break;

        case 'N3':
          if (currentEntity) {
            currentEntity.n3 = {
              address1: seg[1] || '',
              address2: seg[2] || undefined,
            };
          }
          break;

        case 'N4':
          if (currentEntity) {
            currentEntity.n4 = {
              city: seg[1] || '',
              state: seg[2] || undefined,
              postalCode: seg[3] || undefined,
              country: seg[4] || undefined,
            };
            entities.push(currentEntity);
            currentEntity = null;
          }
          break;

        case 'LX':
          if (currentMilestone) {
            milestones.push(currentMilestone);
          }
          currentMilestone = {
            lx: parseInt(seg[1], 10) || (milestones.length + 1),
            at7: {
              statusCode: '',
              date: '',
              time: '',
            },
            remarks: [],
            references: [],
          };
          break;

        case 'AT7':
          if (!currentMilestone) {
            currentMilestone = {
              lx: milestones.length + 1,
              at7: this.parseAt7(seg),
              remarks: [],
              references: [],
            };
          } else {
            currentMilestone.at7 = this.parseAt7(seg);
          }
          break;

        case 'MS1':
          if (currentMilestone) {
            currentMilestone.ms1 = this.parseMs1(seg);
          }
          break;

        case 'MS2':
          if (currentMilestone) {
            currentMilestone.ms2 = this.parseMs2(seg);
          }
          break;

        case 'K1':
        case 'CD':
          if (currentMilestone) {
            currentMilestone.remarks = currentMilestone.remarks || [];
            if (seg[1]) currentMilestone.remarks.push(seg[1]);
            if (seg[2]) currentMilestone.remarks.push(seg[2]);
          }
          break;

        case 'SE': {
          seIndex = i;
          if (currentEntity) {
            entities.push(currentEntity);
            currentEntity = null;
          }
          if (currentMilestone) {
            milestones.push(currentMilestone);
            currentMilestone = null;
          }
          const expectedCount = parseInt(seg[1], 10);
          const actualCount = stIndex >= 0 ? seIndex - stIndex + 1 : segments.length;
          if (expectedCount !== actualCount) {
            warnings.push(`SE segment count mismatch: declared ${expectedCount}, actual ${actualCount}`);
          }
          if (seg[2] !== st.controlNumber) {
            errors.push(`SE control number '${seg[2]}' does not match ST control number '${st.controlNumber}'`);
          }
          break;
        }
      }
    }

    if (currentMilestone) {
      milestones.push(currentMilestone);
    }

    if (!b10.referenceId && !b10.shipmentId) {
      errors.push('Missing mandatory B10 segment elements (Reference ID or Shipment ID)');
    }
    if (!b10.scac) {
      errors.push('Missing mandatory B1003 carrier SCAC');
    }
    if (milestones.length === 0 || !milestones.some((m) => m.at7 && m.at7.statusCode)) {
      errors.push('Missing mandatory AT7 shipment status segment');
    }

    const document: Edi214ParsedDocument = {
      isa,
      gs,
      st,
      b10,
      references,
      entities,
      milestones,
      segmentCount: stIndex >= 0 && seIndex >= 0 ? seIndex - stIndex + 1 : segments.length,
      controlNumber: st.controlNumber,
    };

    const validation: EdiValidationResult = {
      valid: errors.length === 0,
      errors,
      warnings,
      segmentCount: document.segmentCount,
      transactionType: '214',
    };

    return { document, validation };
  }
}

export const ediParser = new EdiParser();
