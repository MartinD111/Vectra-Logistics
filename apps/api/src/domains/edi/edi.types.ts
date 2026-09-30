export type EdiTransactionType = '204' | '990' | '214' | '210';
export type EdiDirection = 'inbound' | 'outbound';
export type EdiTransactionStatus =
  | 'draft'
  | 'generated'
  | 'sent'
  | 'received'
  | 'processed'
  | 'accepted'
  | 'declined'
  | 'error';
export type EdiAckStatus = 'none' | 'pending' | 'accepted' | 'declined';

export type LoadTenderStatus = 'none' | 'tendered' | 'accepted' | 'declined' | 'cancelled';

export interface IsaEnvelope {
  authQualifier: string;
  authInfo: string;
  securityQualifier: string;
  securityInfo: string;
  senderQualifier: string;
  senderId: string;
  receiverQualifier: string;
  receiverId: string;
  date: string; // YYMMDD
  time: string; // HHMM
  repetitionSeparator: string;
  controlVersion: string; // '00401'
  controlNumber: string; // 9 digits
  ackRequested: string; // '0' or '1'
  usageIndicator: 'P' | 'T';
  componentSeparator: string; // ':' or '>'
}

export interface GsEnvelope {
  functionalCode: string; // 'SM' for 204, 'GF' for 990
  senderCode: string;
  receiverCode: string;
  date: string; // CCYYMMDD
  time: string; // HHMM
  groupControlNumber: string;
  responsibleAgency: string; // 'X'
  version: string; // '004010'
}

export interface StEnvelope {
  transactionSetId: string; // '204' | '990'
  controlNumber: string;
}

export interface B2Segment {
  tariffAgencyCode?: string;
  scac: string;
  shipmentId: string;
  paymentMethod: 'CC' | 'PP' | 'TP';
}

export interface B2aSegment {
  purposeCode: '00' | '04' | '01'; // 00=Original, 04=Change, 01=Cancel
  operationCode?: string; // 'LT'
}

export interface L11Segment {
  refId: string;
  refQualifier: string; // 'PO', 'BM', 'SI', 'CR', 'CN'
  description?: string;
}

export interface G62Segment {
  dateQualifier: string; // '10' Pickup, '68' Delivery, '86' Actual
  date: string; // CCYYMMDD
  timeQualifier?: string; // 'I' Earliest, 'U' Scheduled, 'K' Latest
  time?: string; // HHMM
}

export interface N1Segment {
  entityIdentifier: 'SH' | 'CN' | 'CA' | 'BT' | 'SF' | 'ST';
  name: string;
  idQualifier?: string;
  id?: string;
}

export interface N3Segment {
  address1: string;
  address2?: string;
}

export interface N4Segment {
  city: string;
  state?: string;
  postalCode?: string;
  country?: string;
}

export interface PartyEntity {
  n1: N1Segment;
  n3?: N3Segment;
  n4?: N4Segment;
}

export interface S5Segment {
  sequenceNumber: number;
  reasonCode: 'LD' | 'UL' | 'CL' | 'CU'; // LD=Load, UL=Unload
  weight?: number;
  weightUnit?: 'K' | 'L';
  units?: number;
  unitQualifier?: string; // 'PL', 'CT', 'PC'
}

export interface OidSegment {
  orderNumber: string;
  unit?: string;
  weight?: number;
  weightUnit?: 'K' | 'L';
  quantity?: number;
  packagingCode?: string;
}

export interface L3Segment {
  grossWeight?: number;
  weightQualifier?: string; // 'G'
  freightRate?: number;
  rateQualifier?: string;
  chargeAmount?: number;
}

export interface B1Segment {
  scac: string;
  shipmentId: string;
  date: string;
  actionCode: 'A' | 'D' | 'C'; // 'A' Accepted, 'D' Declined
}

export interface EdiParsedStop {
  s5: S5Segment;
  g62?: G62Segment;
  facility?: PartyEntity;
  oid?: OidSegment;
  references: L11Segment[];
}

export interface Edi204ParsedDocument {
  isa: IsaEnvelope;
  gs: GsEnvelope;
  st: StEnvelope;
  b2: B2Segment;
  b2a?: B2aSegment;
  references: L11Segment[];
  dates: G62Segment[];
  entities: PartyEntity[];
  stops: EdiParsedStop[];
  l3?: L3Segment;
  segmentCount: number;
  controlNumber: string;
}

export interface Edi990ParsedDocument {
  isa: IsaEnvelope;
  gs: GsEnvelope;
  st: StEnvelope;
  b1: B1Segment;
  references: L11Segment[];
  remarks: string[];
  segmentCount: number;
  controlNumber: string;
}

export interface EdiValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
  segmentCount: number;
  transactionType?: string;
}

export interface EdiTransactionRow {
  id: string;
  company_id: string;
  transaction_type: EdiTransactionType;
  direction: EdiDirection;
  status: EdiTransactionStatus;
  control_number: string;
  sender_id: string | null;
  receiver_id: string | null;
  carrier_scac: string | null;
  load_id: string | null;
  raw_edi: string;
  parsed_payload: Record<string, unknown>;
  ack_status: EdiAckStatus;
  errors: unknown[];
  created_at: Date;
  updated_at: Date;
}

export interface CreateEdiTransactionInput {
  company_id: string;
  transaction_type: EdiTransactionType;
  direction: EdiDirection;
  status: EdiTransactionStatus;
  control_number: string;
  sender_id?: string;
  receiver_id?: string;
  carrier_scac?: string;
  load_id?: string;
  raw_edi: string;
  parsed_payload?: Record<string, unknown>;
  ack_status?: EdiAckStatus;
  errors?: unknown[];
}

export interface EdiTransactionFilters {
  transaction_type?: EdiTransactionType;
  direction?: EdiDirection;
  status?: EdiTransactionStatus;
  load_id?: string;
  limit?: number;
  offset?: number;
}

export interface Generate204Dto {
  carrierScac?: string;
  senderId?: string;
  receiverId?: string;
  paymentMethod?: 'CC' | 'PP' | 'TP';
  testFlag?: boolean;
  purposeCode?: '00' | '01' | '04'; // 00=Original, 01=Cancellation, 04=Change
}

export interface Import204Dto {
  rawEdi: string;
}

export interface Process990Dto {
  rawEdi: string;
}

export interface Generate990Dto {
  loadId: string;
  action: 'A' | 'D';
  reason?: string;
  scac?: string;
  senderId?: string;
  receiverId?: string;
  testFlag?: boolean;
}

export interface B10Segment {
  referenceId: string; // B1001 Reference Identification (e.g. Load Number or BOL)
  shipmentId: string; // B1002 Shipment Identification Number
  scac: string; // B1003 Standard Carrier Alpha Code
  inquiringPartyRef?: string; // B1004
}

export interface At7Segment {
  statusCode: string; // AT701: 'AF' | 'X3' | 'X1' | 'D1' | 'X6' | 'AG' | 'SD' | 'CD' | string
  statusReasonCode?: string; // AT702: 'NS' | 'NA' | 'TC' | 'MD' | 'WO' | 'HB' | 'A1' | string
  appointmentStatusCode?: string; // AT703
  appointmentReasonCode?: string; // AT704
  date: string; // AT705: CCYYMMDD
  time: string; // AT706: HHMM
  timeCode?: string; // AT707: 'LT' | 'UT'
}

export interface Ms1Segment {
  city: string; // MS101
  state?: string; // MS102
  country?: string; // MS103
}

export interface Ms2Segment {
  scac: string; // MS201
  equipmentNumber: string; // MS202
}

export interface Edi214MilestoneLoop {
  lx: number;
  at7: At7Segment;
  ms1?: Ms1Segment;
  ms2?: Ms2Segment;
  remarks?: string[];
  references?: L11Segment[];
}

export interface Edi214ParsedDocument {
  isa: IsaEnvelope;
  gs: GsEnvelope;
  st: StEnvelope;
  b10: B10Segment;
  references: L11Segment[];
  entities: PartyEntity[];
  milestones: Edi214MilestoneLoop[];
  segmentCount: number;
  controlNumber: string;
}

export interface Generate214Dto {
  loadId?: string;
  stopId?: string;
  statusCode: string; // 'AF' | 'X3' | 'X1' | 'D1' | 'X6' | 'SD' | string
  reasonCode?: string; // 'NS' | 'TC' | 'MD' | 'WO' | 'HB' | string
  city?: string;
  country?: string;
  remarks?: string;
  timestamp?: string; // ISO string
  senderId?: string;
  receiverId?: string;
  carrierScac?: string;
  testFlag?: boolean;
}

export interface Import214Dto {
  rawEdi: string;
}

export interface Validate214Dto {
  rawEdi: string;
}

export interface TrackingMilestone {
  id: string;
  code: string;
  description: string;
  timestamp: string;
  location?: string;
  exception: boolean;
  reason?: string;
  source: string;
}

export interface B3Segment {
  shipmentQualifier?: string; // B301
  invoiceNumber: string; // B302
  shipmentId: string; // B303 (Load Number or BOL)
  paymentMethod: 'PP' | 'CC' | 'TP'; // B304
  weightUnit?: 'K' | 'L'; // B305
  invoiceDate: string; // B306: CCYYMMDD
  netAmountDue: number; // B307: Total net charges
  correctionIndicator?: string; // B308
  deliveryDate?: string; // B309: CCYYMMDD
  dateTimeQualifier?: string; // B310: '035' = Delivered
  scac: string; // B311
  pickupDate?: string; // B312
}

export interface C3Segment {
  currencyCode: string; // C301: 'EUR' | 'USD'
}

export interface N7Segment {
  equipmentInitial?: string; // N701
  equipmentNumber: string; // N702 (Vehicle Plate or Trailer Number)
  weight?: number; // N703
  weightQualifier?: string; // N704
  equipmentDescCode?: string; // N711: 'TL' | 'TT'
}

export interface L5Segment {
  sequenceNumber: number; // L501
  description: string; // L502
  commodityCode?: string; // L503 (e.g. 'FAK')
  commodityCodeQualifier?: string; // L504 (e.g. 'N')
}

export interface L0Segment {
  sequenceNumber: number; // L001
  billedWeight?: number; // L002
  weightQualifier?: string; // L003 ('G')
  grossWeight?: number; // L004
  grossWeightQualifier?: string; // L005 ('G')
  volume?: number; // L006
  volumeUnit?: string; // L007
  ladingQuantity?: number; // L008
  packagingCode?: string; // L009 ('PL')
  weightUnit?: string; // L011 ('K' | 'L')
}

export interface L1Segment {
  sequenceNumber: number; // L101
  freightRate: number; // L102
  rateQualifier: string; // L103 ('FR' | 'PM' | 'HR')
  chargeAmount: number; // L104
  specialChargeCode?: string; // L108 ('400' | 'FSC' | 'DET' | 'TOL' | 'LGO' | 'STO' | string)
  specialChargeDesc?: string; // L112
}

export interface Edi210LineItemLoop {
  lx: number;
  l5: L5Segment;
  l0?: L0Segment;
  l1: L1Segment;
}

export interface Edi210ParsedDocument {
  isa: IsaEnvelope;
  gs: GsEnvelope;
  st: StEnvelope;
  b3: B3Segment;
  c3?: C3Segment;
  references: L11Segment[];
  dates: G62Segment[];
  entities: PartyEntity[];
  equipment?: N7Segment;
  lineItems: Edi210LineItemLoop[];
  l3: L3Segment;
  segmentCount: number;
  controlNumber: string;
}

export interface AccessorialChargeInput {
  code: string;
  name: string;
  amount: number;
  note?: string;
}

export interface Generate210Dto {
  loadId?: string;
  invoiceNumber?: string;
  freightRate?: number;
  fuelSurchargePercent?: number;
  accessorials?: AccessorialChargeInput[];
  currency?: string;
  vatTreatment?: string;
  vatRate?: number;
  carrierScac?: string;
  billToId?: string;
  senderId?: string;
  receiverId?: string;
  testFlag?: boolean;
}

export interface Import210Dto {
  rawEdi: string;
}

export interface Validate210Dto {
  rawEdi: string;
}


