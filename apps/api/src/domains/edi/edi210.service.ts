import { randomUUID } from 'node:crypto';
import { AppError } from '../../core/errors/AppError';
import { recordsRepository } from '../records/records.repository';
import { billingRepository } from '../billing/billing.repository';
import { evaluateVat, toIso2 } from '../billing/vat.service';
import { ediParser } from './edi.parser';
import { ediSerializer } from './edi.serializer';
import { ediRepository } from './edi.repository';
import {
  Generate210Dto,
  Edi210ParsedDocument,
  EdiValidationResult,
  PartyEntity,
  B3Segment,
  C3Segment,
  N7Segment,
  L5Segment,
  L0Segment,
  L1Segment,
  Edi210LineItemLoop,
  L11Segment,
  G62Segment,
  L3Segment,
  AccessorialChargeInput,
} from './edi.types';
import { CollectionRecordRow } from '../records/records.types';

export class Edi210Service {
  /**
   * Generate outbound ANSI ASC X12 210 Freight Details & Invoice for a delivered load
   */
  async generateOutbound210(
    companyId: string,
    loadId: string,
    options: Generate210Dto = {}
  ) {
    const load = await recordsRepository.findRecord(loadId, companyId);
    if (!load) {
      throw new AppError(404, `Load ${loadId} not found`);
    }

    const loadProps = (load.props as Record<string, unknown>) || {};
    const status = String(loadProps.status || '').toLowerCase();

    if (status !== 'delivered' && status !== 'completed') {
      throw new AppError(
        400,
        `Cannot generate freight invoice for load with status '${status}'. Load must be delivered or completed.`
      );
    }

    const loadNumber =
      (loadProps.load_number as string) || `LD-${load.id.slice(0, 8).toUpperCase()}`;

    // 1. Resolve Carrier SCAC
    let carrierScac = options.carrierScac;
    if (!carrierScac && loadProps.carrier) {
      const carrierRecord = await recordsRepository.findRecord(
        String(loadProps.carrier),
        companyId
      );
      if (carrierRecord && carrierRecord.props) {
        carrierScac =
          (carrierRecord.props.scac as string) || (carrierRecord.props.mc_number as string);
      }
    }
    if (!carrierScac) {
      carrierScac = (loadProps.tender_carrier_scac as string) || 'VECT';
    }

    // 2. Resolve Vehicle Equipment / Plate
    const vehiclePlate = (loadProps.vehicle_plate as string) || 'KP-TR-882';

    // 3. Fetch linked shipments
    const shipmentIds = Array.isArray(loadProps.shipments) ? (loadProps.shipments as string[]) : [];
    let primaryShipmentRef = `SH-${loadNumber}`;
    let shipperName = 'Origin Shipper Facility';
    let consigneeName = 'Destination Receiver Facility';
    let shipperCity = 'Koper';
    let shipperCountry = 'SVN';
    let consigneeCity = 'Munich';
    let consigneeCountry = 'DEU';
    let clientId: string | null = (options.billToId as string) || null;
    let totalWeight = 24000;
    let totalPallets = 33;

    if (shipmentIds.length > 0) {
      const sh = await recordsRepository.findRecord(shipmentIds[0], companyId);
      if (sh && sh.props) {
        primaryShipmentRef = (sh.props.reference as string) || primaryShipmentRef;
        if (sh.props.origin) shipperCity = String(sh.props.origin).split(',')[0].trim();
        if (sh.props.destination) consigneeCity = String(sh.props.destination).split(',')[0].trim();
        if (sh.props.client && !clientId) clientId = String(sh.props.client);
        if (sh.props.weight) totalWeight = Number(sh.props.weight) || totalWeight;
        if (sh.props.pallets) totalPallets = Number(sh.props.pallets) || totalPallets;
      }
    }

    if (!clientId && loadProps.client) {
      clientId = String(loadProps.client);
    }

    // 4. Resolve Bill-To Client
    let billToName = 'Acme Logistics B.V.';
    let billToAddress = 'Industriestrasse 12';
    let billToCity = consigneeCity;
    let billToCountry = consigneeCountry;
    let billToVatId: string | null = null;
    let clientDefaultRate: number | null = null;

    if (clientId) {
      const client = await billingRepository.findClient(clientId, companyId);
      if (client) {
        billToName = client.name || billToName;
        billToAddress = client.notes || billToAddress;
        billToCountry = toIso2(client.country, 'DE');
        billToVatId = client.vat_id;
        clientDefaultRate = client.default_rate_eur;
      }
    }

    // 5. Rate and Charge Computations
    const baseFreightRate = Number(
      options.freightRate ??
        loadProps.agreed_rate ??
        clientDefaultRate ??
        1500.00
    );

    const fuelSurchargePct = Number(
      options.fuelSurchargePercent ?? loadProps.fuel_surcharge_pct ?? 12.0
    );
    const fuelSurchargeAmount = Math.round(baseFreightRate * (fuelSurchargePct / 100) * 100) / 100;

    // Accessorials
    const accessorials: AccessorialChargeInput[] = [];
    if (options.accessorials && options.accessorials.length > 0) {
      accessorials.push(...options.accessorials);
    } else {
      if (loadProps.detention_fee && Number(loadProps.detention_fee) > 0) {
        accessorials.push({
          code: 'DET',
          name: 'Facility Detention Surcharge',
          amount: Number(loadProps.detention_fee),
          note: 'Detention exceeding free time',
        });
      }
      if (loadProps.tolls_fee && Number(loadProps.tolls_fee) > 0) {
        accessorials.push({
          code: 'TOL',
          name: 'Highway Toll Surcharge',
          amount: Number(loadProps.tolls_fee),
        });
      }
      if (loadProps.layover_fee && Number(loadProps.layover_fee) > 0) {
        accessorials.push({
          code: 'LGO',
          name: 'Driver Layover Surcharge',
          amount: Number(loadProps.layover_fee),
        });
      }
      if (loadProps.other_accessorial_fees && Number(loadProps.other_accessorial_fees) > 0) {
        accessorials.push({
          code: 'MSC',
          name: 'Miscellaneous Accessorial',
          amount: Number(loadProps.other_accessorial_fees),
        });
      }
    }

    const accessorialTotal = accessorials.reduce((sum, a) => sum + (Number(a.amount) || 0), 0);
    const netAmount = Math.round((baseFreightRate + fuelSurchargeAmount + accessorialTotal) * 100) / 100;

    // 6. European Smart-VAT Place of Supply
    const vatMatrix = evaluateVat({
      supplier_country: 'SI',
      client_country: toIso2(billToCountry, 'DE'),
      client_vat_id: billToVatId,
    });

    const vatTreatment = options.vatTreatment || vatMatrix.treatment;
    const vatRate = options.vatRate !== undefined ? options.vatRate : vatMatrix.rate;
    const vatAmount = Math.round(netAmount * (vatRate / 100) * 100) / 100;
    const totalAmount = Math.round((netAmount + vatAmount) * 100) / 100;

    // 7. Dates & Control Numbers
    const now = new Date();
    const invoiceDateStr =
      now.toISOString().slice(0, 10).replace(/-/g, ''); // CCYYMMDD
    const deliveryDateStr = invoiceDateStr;

    const invoiceNumber = options.invoiceNumber || (await billingRepository.nextNumber(companyId));
    const controlNum = Math.floor(100000 + Math.random() * 900000).toString();
    const setControlNum = '0001';

    // 8. Construct EDI 210 Segments
    const b3: B3Segment = {
      shipmentQualifier: '',
      invoiceNumber,
      shipmentId: loadNumber,
      paymentMethod: 'PP',
      weightUnit: 'K',
      invoiceDate: invoiceDateStr,
      netAmountDue: netAmount,
      deliveryDate: deliveryDateStr,
      dateTimeQualifier: '035',
      scac: carrierScac,
    };

    const c3: C3Segment = {
      currencyCode: options.currency || 'EUR',
    };

    const references: L11Segment[] = [
      { refId: loadNumber, refQualifier: 'SI', description: 'Load Number' },
      { refId: primaryShipmentRef, refQualifier: 'BM', description: 'Bill of Lading' },
    ];

    const dates: G62Segment[] = [
      { dateQualifier: '11', date: invoiceDateStr },
      { dateQualifier: '35', date: deliveryDateStr },
    ];

    const entities: PartyEntity[] = [
      {
        n1: { entityIdentifier: 'SH', name: shipperName },
        n4: { city: shipperCity, country: shipperCountry },
      },
      {
        n1: { entityIdentifier: 'CN', name: consigneeName },
        n4: { city: consigneeCity, country: consigneeCountry },
      },
      {
        n1: {
          entityIdentifier: 'BT',
          name: billToName,
          idQualifier: billToVatId ? 'TX' : undefined,
          id: billToVatId || undefined,
        },
        n3: { address1: billToAddress },
        n4: { city: billToCity, country: billToCountry },
      },
    ];

    const equipment: N7Segment = {
      equipmentInitial: 'TR',
      equipmentNumber: vehiclePlate,
      equipmentDescCode: 'TL',
    };

    // 9. Construct Line Items Loop (LX, L5, L0, L1)
    const lineItems: Edi210LineItemLoop[] = [];

    // Line 1: Base Linehaul Freight
    lineItems.push({
      lx: 1,
      l5: {
        sequenceNumber: 1,
        description: 'Linehaul Freight Transport',
        commodityCode: 'FAK',
        commodityCodeQualifier: 'N',
      },
      l0: {
        sequenceNumber: 1,
        billedWeight: totalWeight,
        weightQualifier: 'G',
        grossWeight: totalWeight,
        grossWeightQualifier: 'G',
        ladingQuantity: totalPallets,
        packagingCode: 'PL',
        weightUnit: 'K',
      },
      l1: {
        sequenceNumber: 1,
        freightRate: baseFreightRate,
        rateQualifier: 'FR',
        chargeAmount: baseFreightRate,
        specialChargeCode: '400',
        specialChargeDesc: 'Linehaul Base Freight',
      },
    });

    // Line 2: Fuel Surcharge (FSC)
    lineItems.push({
      lx: 2,
      l5: {
        sequenceNumber: 2,
        description: `Fuel Surcharge (${fuelSurchargePct}%)`,
        commodityCode: 'FSC',
        commodityCodeQualifier: 'ZZ',
      },
      l1: {
        sequenceNumber: 2,
        freightRate: fuelSurchargePct,
        rateQualifier: 'FR',
        chargeAmount: fuelSurchargeAmount,
        specialChargeCode: 'FSC',
        specialChargeDesc: `Fuel Surcharge ${fuelSurchargePct}%`,
      },
    });

    // Subsequent lines: Accessorials
    let nextLx = 3;
    for (const acc of accessorials) {
      lineItems.push({
        lx: nextLx,
        l5: {
          sequenceNumber: nextLx,
          description: acc.name,
          commodityCode: acc.code,
          commodityCodeQualifier: 'ZZ',
        },
        l1: {
          sequenceNumber: nextLx,
          freightRate: acc.amount,
          rateQualifier: 'FR',
          chargeAmount: acc.amount,
          specialChargeCode: acc.code,
          specialChargeDesc: acc.note || acc.name,
        },
      });
      nextLx++;
    }

    const l3: L3Segment = {
      grossWeight: totalWeight,
      weightQualifier: 'G',
      chargeAmount: netAmount,
      freightRate: baseFreightRate,
      rateQualifier: 'FR',
    };

    // 10. Format ANSI ASC X12 Document Lines
    const setSegments: string[] = [];
    setSegments.push(ediSerializer.formatSt({ transactionSetId: '210', controlNumber: setControlNum }));
    setSegments.push(ediSerializer.formatB3(b3));
    setSegments.push(ediSerializer.formatC3(c3));

    for (const ref of references) {
      setSegments.push(ediSerializer.formatL11(ref));
    }
    for (const d of dates) {
      setSegments.push(ediSerializer.formatG62(d));
    }
    for (const ent of entities) {
      setSegments.push(...ediSerializer.formatPartyEntity(ent));
    }
    setSegments.push(ediSerializer.formatN7(equipment));

    for (const item of lineItems) {
      setSegments.push(...ediSerializer.format210LineItem(item));
    }

    // Format L3
    setSegments.push(
      ediSerializer.formatSegment('L3', [
        totalWeight,
        'G',
        '',
        '',
        netAmount.toFixed(2),
        '',
        netAmount.toFixed(2),
        '',
        '',
        '',
        'K',
      ])
    );

    // SE trailer (count includes ST and SE)
    const segmentCount = setSegments.length + 1;
    setSegments.push(ediSerializer.formatSe(segmentCount, setControlNum));

    // 11. Wrap in Interchange
    const rawEdi = ediSerializer.buildInterchange(
      [{ setSegments, controlNumber: setControlNum, functionalCode: 'IM' }],
      {
        senderId: options.senderId || 'VECTRAPLATFORM',
        receiverId: options.receiverId || carrierScac,
        controlNumber: controlNum,
        testFlag: options.testFlag,
      }
    );

    // 12. Create Invoice in invoices table
    const invoiceRecord = await billingRepository.createInvoice({
      companyId,
      clientId,
      podRequestId: null,
      number: invoiceNumber,
      description: `Freight Invoice for Load ${loadNumber} (${shipperCity} -> ${consigneeCity})`,
      amountNet: netAmount,
      vatTreatment,
      vatRate,
      vatAmount,
      amountTotal: totalAmount,
      vatNote: vatMatrix.note,
      podUrl: null,
      dueAt: new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString().slice(0, 10),
      loadId,
      ediTransactionId: null,
      freightCharge: baseFreightRate,
      fuelSurcharge: fuelSurchargeAmount,
      accessorialCharges: accessorials,
      lineItems,
      carrierScac,
      billToName,
      billToAddress,
      paymentTerms: 'PP',
    });

    // 13. Audit in edi_transactions
    const transaction = await ediRepository.createTransaction({
      company_id: companyId,
      transaction_type: '210',
      direction: 'outbound',
      status: 'generated',
      control_number: controlNum,
      sender_id: options.senderId || 'VECTRAPLATFORM',
      receiver_id: options.receiverId || carrierScac,
      carrier_scac: carrierScac,
      load_id: loadId,
      raw_edi: rawEdi,
      parsed_payload: {
        invoiceNumber,
        loadNumber,
        netAmount,
        vatAmount,
        totalAmount,
        lineItemsCount: lineItems.length,
      },
    });

    // Link transaction ID to invoice record if possible
    try {
      await billingRepository.transition(invoiceRecord.id, companyId, 'draft', 'draft', 'approved_at');
    } catch {
      // ignore status transition if same
    }

    // 14. Update Load collection record
    await recordsRepository.updateRecord(loadId, companyId, {
      props: {
        ...loadProps,
        agreed_rate: baseFreightRate,
        fuel_surcharge_pct: fuelSurchargePct,
        fuel_surcharge_amount: fuelSurchargeAmount,
        total_freight_amount: totalAmount,
        invoice_id: invoiceRecord.id,
        invoice_number: invoiceNumber,
        invoice_date: invoiceDateStr,
        invoice_status: 'invoiced',
        edi_210_status: 'generated',
        edi_210_control_number: controlNum,
      },
    });

    const parsed = ediParser.parse210(rawEdi);

    return {
      success: true,
      invoice: invoiceRecord,
      transaction,
      rawEdi,
      document: parsed.document,
      validation: parsed.validation,
    };
  }

  /**
   * Validate raw EDI 210 document syntax, segments, and arithmetic
   */
  validate210(rawEdi: string): {
    valid: boolean;
    errors: string[];
    warnings: string[];
    document: Edi210ParsedDocument | null;
  } {
    const { document, validation } = ediParser.parse210(rawEdi);
    return {
      valid: validation.valid,
      errors: validation.errors,
      warnings: validation.warnings,
      document: validation.valid ? document : null,
    };
  }

  /**
   * Ingest and process an inbound carrier EDI 210 Freight Bill
   */
  async importInbound210(companyId: string, rawEdi: string) {
    const { document, validation } = ediParser.parse210(rawEdi);
    if (!validation.valid) {
      throw new AppError(400, `Invalid EDI 210: ${validation.errors.join('; ')}`);
    }

    const invoiceNumber = document.b3.invoiceNumber;
    const shipmentOrLoadId = document.b3.shipmentId;
    const carrierScac = document.b3.scac || 'CARRIER';
    const netAmount = document.b3.netAmountDue || (document.l3 ? document.l3.chargeAmount || 0 : 0);

    // 1. Attempt to match load in the tenant workspace
    let matchedLoad: CollectionRecordRow | null = null;
    const collections = await recordsRepository.listCollections(companyId);
    const loadsCol = collections.find((c) => c.name.toLowerCase() === 'loads');

    if (loadsCol) {
      const allLoads = await recordsRepository.listRecords(loadsCol.id, companyId);
      matchedLoad =
        allLoads.find((l) => {
          const lp = (l.props as Record<string, unknown>) || {};
          return (
            lp.load_number === shipmentOrLoadId ||
            lp.invoice_number === invoiceNumber ||
            l.id === shipmentOrLoadId
          );
        }) || null;
    }

    // 2. Audit inbound EDI 210 transaction
    const transaction = await ediRepository.createTransaction({
      company_id: companyId,
      transaction_type: '210',
      direction: 'inbound',
      status: 'processed',
      control_number: document.controlNumber || '0001',
      sender_id: document.isa.senderId,
      receiver_id: document.isa.receiverId,
      carrier_scac: carrierScac,
      load_id: matchedLoad ? matchedLoad.id : undefined,
      raw_edi: rawEdi,
      parsed_payload: {
        invoiceNumber,
        shipmentOrLoadId,
        netAmount,
        lineItemsCount: document.lineItems.length,
        warnings: validation.warnings,
      },
    });

    // 3. Create or link draft invoice
    const billToParty = document.entities.find((e) => e.n1.entityIdentifier === 'BT');
    const invoiceRecord = await billingRepository.createInvoice({
      companyId,
      clientId: null,
      podRequestId: null,
      number: invoiceNumber,
      description: `Carrier Freight Bill ${invoiceNumber} (${carrierScac})`,
      amountNet: netAmount,
      vatTreatment: 'reverse_charge',
      vatRate: 0,
      vatAmount: 0,
      amountTotal: netAmount,
      vatNote: 'Carrier Freight Bill - Reverse charge',
      podUrl: null,
      dueAt: new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString().slice(0, 10),
      loadId: matchedLoad ? matchedLoad.id : null,
      ediTransactionId: transaction.id,
      freightCharge: netAmount,
      fuelSurcharge: 0,
      accessorialCharges: [],
      lineItems: document.lineItems,
      carrierScac,
      billToName: billToParty?.n1.name || 'Vectra Logistics',
      billToAddress: billToParty?.n3?.address1 || null,
      paymentTerms: document.b3.paymentMethod || 'PP',
    });

    // 4. Update matched load if found
    if (matchedLoad) {
      const lp = (matchedLoad.props as Record<string, unknown>) || {};
      await recordsRepository.updateRecord(matchedLoad.id, companyId, {
        props: {
          ...lp,
          invoice_id: invoiceRecord.id,
          invoice_number: invoiceNumber,
          invoice_date: document.b3.invoiceDate,
          invoice_status: 'invoiced',
          edi_210_status: 'processed',
          edi_210_control_number: document.controlNumber,
        },
      });
    }

    return {
      success: true,
      invoiceId: invoiceRecord.id,
      loadId: matchedLoad ? matchedLoad.id : null,
      transactionId: transaction.id,
      warnings: validation.warnings,
    };
  }

  /**
   * Get freight invoice details for a load
   */
  async getLoadInvoice(companyId: string, loadId: string) {
    const invoice = await billingRepository.findInvoiceByLoad(loadId, companyId);
    return { invoice };
  }
}

export const edi210Service = new Edi210Service();
