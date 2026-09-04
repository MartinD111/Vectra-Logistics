import {
  IsaEnvelope,
  GsEnvelope,
  StEnvelope,
  B2Segment,
  B2aSegment,
  L11Segment,
  G62Segment,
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
  B3Segment,
  C3Segment,
  N7Segment,
  L5Segment,
  L0Segment,
  L1Segment,
  Edi210LineItemLoop,
} from './edi.types';

export interface EnvelopeOptions {
  senderId?: string;
  senderQualifier?: string;
  receiverId?: string;
  receiverQualifier?: string;
  controlNumber?: string | number;
  testFlag?: boolean;
}

export class EdiSerializer {
  private elementSep = '*';
  private segmentTerm = '~';
  private componentSep = ':';

  /**
   * Format a single segment with tag, elements, and segment terminator.
   * Strips trailing undefined/null/empty elements.
   */
  formatSegment(tag: string, elements: (string | number | undefined | null)[]): string {
    const stringElements = elements.map((e) => (e !== undefined && e !== null ? String(e) : ''));
    // Pop trailing empty elements
    while (stringElements.length > 0 && stringElements[stringElements.length - 1] === '') {
      stringElements.pop();
    }
    return [tag, ...stringElements].join(this.elementSep) + this.segmentTerm;
  }

  /**
   * Format strict ANSI X12 ISA header (exactly 106 characters).
   */
  formatIsa(envelope: Partial<IsaEnvelope>): string {
    const authQual = (envelope.authQualifier || '00').padEnd(2, ' ').slice(0, 2);
    const authInfo = (envelope.authInfo || '').padEnd(10, ' ').slice(0, 10);
    const secQual = (envelope.securityQualifier || '00').padEnd(2, ' ').slice(0, 2);
    const secInfo = (envelope.securityInfo || '').padEnd(10, ' ').slice(0, 10);
    const senderQual = (envelope.senderQualifier || 'ZZ').padEnd(2, ' ').slice(0, 2);
    const senderId = (envelope.senderId || 'VECTRA').padEnd(15, ' ').slice(0, 15);
    const recQual = (envelope.receiverQualifier || 'ZZ').padEnd(2, ' ').slice(0, 2);
    const recId = (envelope.receiverId || 'CARRIER').padEnd(15, ' ').slice(0, 15);

    const now = new Date();
    const yy = String(now.getUTCFullYear()).slice(-2);
    const mm = String(now.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(now.getUTCDate()).padStart(2, '0');
    const date = envelope.date || `${yy}${mm}${dd}`;

    const hh = String(now.getUTCHours()).padStart(2, '0');
    const min = String(now.getUTCMinutes()).padStart(2, '0');
    const time = envelope.time || `${hh}${min}`;

    const repSep = envelope.repetitionSeparator || 'U';
    const version = (envelope.controlVersion || '00401').padEnd(5, ' ').slice(0, 5);
    const ctrlNum = String(envelope.controlNumber || '1').padStart(9, '0').slice(-9);
    const ack = envelope.ackRequested || '0';
    const usage = envelope.usageIndicator || 'P';
    const compSep = envelope.componentSeparator || this.componentSep;

    const parts = [
      'ISA',
      authQual,
      authInfo,
      secQual,
      secInfo,
      senderQual,
      senderId,
      recQual,
      recId,
      date,
      time,
      repSep,
      version,
      ctrlNum,
      ack,
      usage,
      compSep,
    ];

    return parts.join(this.elementSep) + this.segmentTerm;
  }

  /**
   * Format GS Functional Group Header
   */
  formatGs(envelope: Partial<GsEnvelope>): string {
    const now = new Date();
    const yyyy = String(now.getUTCFullYear());
    const mm = String(now.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(now.getUTCDate()).padStart(2, '0');
    const date = envelope.date || `${yyyy}${mm}${dd}`;

    const hh = String(now.getUTCHours()).padStart(2, '0');
    const min = String(now.getUTCMinutes()).padStart(2, '0');
    const time = envelope.time || `${hh}${min}`;

    const ctrlNum = String(envelope.groupControlNumber || '1');

    return this.formatSegment('GS', [
      envelope.functionalCode || 'SM',
      envelope.senderCode || 'VECTRA',
      envelope.receiverCode || 'CARRIER',
      date,
      time,
      ctrlNum,
      envelope.responsibleAgency || 'X',
      envelope.version || '004010',
    ]);
  }

  /**
   * Format ST Transaction Set Header
   */
  formatSt(envelope: StEnvelope): string {
    return this.formatSegment('ST', [envelope.transactionSetId, envelope.controlNumber]);
  }

  /**
   * Format SE Transaction Set Trailer
   */
  formatSe(segmentCount: number, controlNumber: string): string {
    return this.formatSegment('SE', [segmentCount, controlNumber]);
  }

  /**
   * Format GE Functional Group Trailer
   */
  formatGe(transactionCount: number, groupControlNumber: string): string {
    return this.formatSegment('GE', [transactionCount, groupControlNumber]);
  }

  /**
   * Format IEA Interchange Control Trailer
   */
  formatIea(groupCount: number, interchangeControlNumber: string): string {
    const ctrlNum = String(interchangeControlNumber).padStart(9, '0').slice(-9);
    return this.formatSegment('IEA', [groupCount, ctrlNum]);
  }

  /**
   * Format B2 Beginning Segment for Shipping Instructions
   */
  formatB2(b2: B2Segment): string {
    return this.formatSegment('B2', [
      b2.tariffAgencyCode || '',
      b2.scac,
      '',
      b2.shipmentId,
      '',
      b2.paymentMethod || 'PP',
    ]);
  }

  /**
   * Format B2A Set Purpose
   */
  formatB2a(b2a: B2aSegment): string {
    return this.formatSegment('B2A', [b2a.purposeCode || '00', b2a.operationCode || 'LT']);
  }

  /**
   * Format L11 Reference Identification
   */
  formatL11(l11: L11Segment): string {
    return this.formatSegment('L11', [l11.refId, l11.refQualifier, l11.description || '']);
  }

  /**
   * Format G62 Date/Time
   */
  formatG62(g62: G62Segment): string {
    return this.formatSegment('G62', [
      g62.dateQualifier,
      g62.date,
      g62.timeQualifier || '',
      g62.time || '',
    ]);
  }

  /**
   * Format Party Entity Loop (N1, N3, N4)
   */
  formatPartyEntity(entity: PartyEntity): string[] {
    const lines: string[] = [];
    lines.push(
      this.formatSegment('N1', [
        entity.n1.entityIdentifier,
        entity.n1.name,
        entity.n1.idQualifier || '',
        entity.n1.id || '',
      ])
    );
    if (entity.n3) {
      lines.push(this.formatSegment('N3', [entity.n3.address1, entity.n3.address2 || '']));
    }
    if (entity.n4) {
      lines.push(
        this.formatSegment('N4', [
          entity.n4.city,
          entity.n4.state || '',
          entity.n4.postalCode || '',
          entity.n4.country || '',
        ])
      );
    }
    return lines;
  }

  /**
   * Format S5 Stop-off Details Loop
   */
  formatStop(
    s5: S5Segment,
    g62?: G62Segment,
    facility?: PartyEntity,
    oid?: OidSegment,
    references?: L11Segment[]
  ): string[] {
    const lines: string[] = [];
    lines.push(
      this.formatSegment('S5', [
        s5.sequenceNumber,
        s5.reasonCode,
        s5.weight !== undefined ? s5.weight : '',
        s5.weightUnit || 'K',
        s5.units !== undefined ? s5.units : '',
        s5.unitQualifier || 'PL',
      ])
    );

    if (g62) {
      lines.push(this.formatG62(g62));
    }

    if (facility) {
      lines.push(...this.formatPartyEntity(facility));
    }

    if (oid) {
      lines.push(
        this.formatSegment('OID', [
          oid.orderNumber,
          oid.unit || '',
          oid.weight !== undefined ? oid.weight : '',
          oid.weightUnit || 'K',
          oid.quantity !== undefined ? oid.quantity : '',
          oid.packagingCode || 'PL',
        ])
      );
    }

    if (references) {
      for (const ref of references) {
        lines.push(this.formatL11(ref));
      }
    }

    return lines;
  }

  /**
   * Format L3 Total Weight and Charges
   */
  formatL3(l3: L3Segment): string {
    return this.formatSegment('L3', [
      l3.grossWeight !== undefined ? l3.grossWeight : '',
      l3.weightQualifier || 'G',
      l3.freightRate !== undefined ? l3.freightRate : '',
      l3.rateQualifier || '',
      l3.chargeAmount !== undefined ? l3.chargeAmount : '',
    ]);
  }

  /**
   * Format B1 Beginning Segment for 990 Response
   */
  formatB1(b1: B1Segment): string {
    return this.formatSegment('B1', [b1.scac, b1.shipmentId, b1.date, b1.actionCode]);
  }

  /**
   * Format B10 Beginning Segment for 214 Shipment Status Message
   */
  formatB10(b10: B10Segment): string {
    return this.formatSegment('B10', [
      b10.referenceId,
      b10.shipmentId,
      b10.scac,
      b10.inquiringPartyRef || '',
    ]);
  }

  /**
   * Format AT7 Shipment Status Details Segment
   */
  formatAt7(at7: At7Segment): string {
    return this.formatSegment('AT7', [
      at7.statusCode,
      at7.statusReasonCode || '',
      at7.appointmentStatusCode || '',
      at7.appointmentReasonCode || '',
      at7.date,
      at7.time,
      at7.timeCode || 'LT',
    ]);
  }

  /**
   * Format MS1 Location Details Segment
   */
  formatMs1(ms1: Ms1Segment): string {
    return this.formatSegment('MS1', [ms1.city, ms1.state || '', ms1.country || '']);
  }

  /**
   * Format MS2 Equipment Details Segment
   */
  formatMs2(ms2: Ms2Segment): string {
    return this.formatSegment('MS2', [ms2.scac, ms2.equipmentNumber]);
  }

  /**
   * Format EDI 214 Milestone Loop (LX, AT7, MS1, MS2, K1, L11)
   */
  format214Milestone(milestone: Edi214MilestoneLoop): string[] {
    const lines: string[] = [];
    lines.push(this.formatSegment('LX', [milestone.lx]));
    lines.push(this.formatAt7(milestone.at7));

    if (milestone.ms1) {
      lines.push(this.formatMs1(milestone.ms1));
    }

    if (milestone.ms2) {
      lines.push(this.formatMs2(milestone.ms2));
    }

    if (milestone.remarks) {
      for (const remark of milestone.remarks) {
        if (remark) {
          lines.push(this.formatSegment('K1', [remark]));
        }
      }
    }

    if (milestone.references) {
      for (const ref of milestone.references) {
        lines.push(this.formatL11(ref));
      }
    }

    return lines;
  }

  /**
   * Format B3 Beginning Segment for Carrier's Invoice
   */
  formatB3(b3: B3Segment): string {
    const netDue = b3.netAmountDue !== undefined ? Number(b3.netAmountDue).toFixed(2) : '';
    return this.formatSegment('B3', [
      b3.shipmentQualifier || '',
      b3.invoiceNumber,
      b3.shipmentId,
      b3.paymentMethod || 'PP',
      b3.weightUnit || 'K',
      b3.invoiceDate,
      netDue,
      b3.correctionIndicator || '',
      b3.deliveryDate || '',
      b3.dateTimeQualifier || (b3.deliveryDate ? '035' : ''),
      b3.scac,
      b3.pickupDate || '',
    ]);
  }

  /**
   * Format C3 Currency Segment
   */
  formatC3(c3: C3Segment): string {
    return this.formatSegment('C3', [c3.currencyCode]);
  }

  /**
   * Format N7 Equipment Details Segment
   */
  formatN7(n7: N7Segment): string {
    return this.formatSegment('N7', [
      n7.equipmentInitial || '',
      n7.equipmentNumber,
      n7.weight !== undefined ? n7.weight : '',
      n7.weightQualifier || '',
      '',
      '',
      '',
      '',
      '',
      '',
      n7.equipmentDescCode || 'TL',
    ]);
  }

  /**
   * Format L5 Description, Marks and Numbers Segment
   */
  formatL5(l5: L5Segment): string {
    return this.formatSegment('L5', [
      l5.sequenceNumber,
      l5.description,
      l5.commodityCode || 'FAK',
      l5.commodityCodeQualifier || 'N',
    ]);
  }

  /**
   * Format L0 Line Item - Quantity and Weight Segment
   */
  formatL0(l0: L0Segment): string {
    return this.formatSegment('L0', [
      l0.sequenceNumber,
      l0.billedWeight !== undefined ? l0.billedWeight : '',
      l0.weightQualifier || 'G',
      l0.grossWeight !== undefined ? l0.grossWeight : '',
      l0.grossWeightQualifier || 'G',
      l0.volume !== undefined ? l0.volume : '',
      l0.volumeUnit || '',
      l0.ladingQuantity !== undefined ? l0.ladingQuantity : '',
      l0.packagingCode || 'PL',
      '',
      l0.weightUnit || 'K',
    ]);
  }

  /**
   * Format L1 Rates and Charges Segment
   */
  formatL1(l1: L1Segment): string {
    const rate = l1.freightRate !== undefined ? Number(l1.freightRate).toFixed(2) : '';
    const charge = l1.chargeAmount !== undefined ? Number(l1.chargeAmount).toFixed(2) : '';
    return this.formatSegment('L1', [
      l1.sequenceNumber,
      rate,
      l1.rateQualifier || 'FR',
      charge,
      '',
      '',
      '',
      l1.specialChargeCode || '',
      '',
      '',
      '',
      l1.specialChargeDesc || '',
    ]);
  }

  /**
   * Format EDI 210 Line Item Loop (LX, L5, L0, L1)
   */
  format210LineItem(item: Edi210LineItemLoop): string[] {
    const lines: string[] = [];
    lines.push(this.formatSegment('LX', [item.lx]));
    lines.push(this.formatL5(item.l5));
    if (item.l0) {
      lines.push(this.formatL0(item.l0));
    }
    lines.push(this.formatL1(item.l1));
    return lines;
  }

  /**
   * Build complete ANSI ASC X12 document wrapped in ISA/GS and GE/IEA envelopes.
   * `innerSegments` are the segments between ST and SE inclusive.
   */
  buildInterchange(
    transactionSets: { setSegments: string[]; controlNumber: string; functionalCode: string }[],
    options: EnvelopeOptions = {}
  ): string {
    const ctrlNum = String(options.controlNumber || '1');
    const isaCtrl = ctrlNum.padStart(9, '0').slice(-9);

    const isa = this.formatIsa({
      senderId: options.senderId || 'VECTRA',
      senderQualifier: options.senderQualifier || 'ZZ',
      receiverId: options.receiverId || 'CARRIER',
      receiverQualifier: options.receiverQualifier || 'ZZ',
      controlNumber: isaCtrl,
      usageIndicator: options.testFlag ? 'T' : 'P',
    });

    const functionalCode = transactionSets[0]?.functionalCode || 'SM';
    const gs = this.formatGs({
      functionalCode,
      senderCode: options.senderId || 'VECTRA',
      receiverCode: options.receiverId || 'CARRIER',
      groupControlNumber: ctrlNum,
    });

    const transactionLines: string[] = [];
    for (const ts of transactionSets) {
      transactionLines.push(...ts.setSegments);
    }

    const ge = this.formatGe(transactionSets.length, ctrlNum);
    const iea = this.formatIea(1, isaCtrl);

    return [isa, gs, ...transactionLines, ge, iea].join('\n');
  }
}

export const ediSerializer = new EdiSerializer();
