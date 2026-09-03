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
