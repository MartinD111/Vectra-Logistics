import PDFDocument from 'pdfkit';

export interface RateConfirmationStop {
  facility: string;
  address: string;
  window?: string;
  reference?: string;
}

export interface RateConfirmationData {
  loadNumber: string;
  carrierName: string;
  scac?: string;
  agreedRateEur: number;
  currency?: string;
  origin: RateConfirmationStop;
  destination: RateConfirmationStop;
  accessorials?: {
    fuelSurcharge?: number;
    detentionHourly?: number;
    tolls?: number;
  };
  specialInstructions?: string;
  orderDate?: string;
  companyName?: string;
  contactEmail?: string;
}

export interface BolFacility {
  name: string;
  address: string;
  contact?: string;
}

export interface BolCargoItem {
  description: string;
  weightKg: number;
  pallets?: number;
  volumeM3?: number;
  adrClass?: string;
  tempRegime?: string;
}

export interface BolDocumentData {
  loadNumber: string;
  bolNumber: string;
  shipper: BolFacility;
  consignee: BolFacility;
  carrierName: string;
  tractorPlate?: string;
  trailerPlate?: string;
  driverName?: string;
  cargo: BolCargoItem;
  specialInstructions?: string;
  orderDate?: string;
}

function streamToBuffer(doc: PDFKit.PDFDocument): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    doc.on('data', (chunk) => {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    });
    doc.on('end', () => {
      resolve(Buffer.concat(chunks));
    });
    doc.on('error', (err) => {
      reject(err);
    });
  });
}

/**
 * Generates an in-memory Rate Confirmation PDF document.
 */
export async function generateRateConfirmationPdf(data: RateConfirmationData): Promise<Buffer> {
  const doc = new PDFDocument({ margin: 40, size: 'A4' });
  const bufferPromise = streamToBuffer(doc);

  const currency = data.currency || 'EUR';
  const currencySymbol = currency === 'EUR' ? '€' : currency;
  const orderDate = data.orderDate || new Date().toISOString().slice(0, 10);
  const companyName = data.companyName || 'Vectra Logistics Platform';

  // Header
  doc.fontSize(18).font('Helvetica-Bold').text('CARRIER RATE CONFIRMATION', { align: 'center' });
  doc.moveDown(0.3);
  doc.fontSize(10).font('Helvetica').text(`${companyName} | Freight Brokerage & Dispatch`, { align: 'center' });
  doc.text(`Issued Date: ${orderDate} | Load Reference: ${data.loadNumber}`, { align: 'center' });
  doc.moveDown(1);

  // Divider
  doc.strokeColor('#cccccc').lineWidth(1).moveTo(40, doc.y).lineTo(555, doc.y).stroke();
  doc.moveDown(0.8);

  // Carrier & Financial Highlights Box
  const startY = doc.y;
  doc.rect(40, startY, 515, 75).fillAndStroke('#f8fafc', '#cbd5e1');
  
  doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(11);
  doc.text('CARRIER DETAILS', 55, startY + 10);
  doc.font('Helvetica').fontSize(10);
  doc.text(`Name: ${data.carrierName}`, 55, startY + 26);
  doc.text(`SCAC: ${data.scac || 'N/A'}`, 55, startY + 42);

  doc.font('Helvetica-Bold').fontSize(11);
  doc.text('AGREED RATE', 340, startY + 10);
  doc.fontSize(14).fillColor('#16a34a');
  doc.text(`${currencySymbol}${data.agreedRateEur.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${currency}`, 340, startY + 26);
  doc.fontSize(9).fillColor('#64748b').font('Helvetica');
  doc.text('All-inclusive linehaul rate', 340, startY + 46);

  doc.y = startY + 90;

  // Stops & Schedule Section
  doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(12).text('ROUTING & APPOINTMENT SCHEDULE');
  doc.moveDown(0.5);

  // Stop 1: Pickup
  doc.fontSize(10).font('Helvetica-Bold').fillColor('#2563eb').text('1. ORIGIN (PICKUP)');
  doc.font('Helvetica').fillColor('#1e293b');
  doc.text(`Facility: ${data.origin.facility || 'Direct Shipper'}`);
  doc.text(`Address: ${data.origin.address || 'Address on file'}`);
  if (data.origin.window) doc.text(`Appointment Window: ${data.origin.window}`);
  if (data.origin.reference) doc.text(`Shipper Ref / PO: ${data.origin.reference}`);
  doc.moveDown(0.8);

  // Stop 2: Delivery
  doc.fontSize(10).font('Helvetica-Bold').fillColor('#16a34a').text('2. DESTINATION (DELIVERY)');
  doc.font('Helvetica').fillColor('#1e293b');
  doc.text(`Facility: ${data.destination.facility || 'Consignee'}`);
  doc.text(`Address: ${data.destination.address || 'Address on file'}`);
  if (data.destination.window) doc.text(`Appointment Window: ${data.destination.window}`);
  if (data.destination.reference) doc.text(`Consignee Ref / DO: ${data.destination.reference}`);
  doc.moveDown(1);

  // Financial Terms & Accessorials
  doc.font('Helvetica-Bold').fontSize(11).fillColor('#0f172a').text('ACCESSORIAL SCHEDULE & TERMS');
  doc.font('Helvetica').fontSize(9).fillColor('#334155');
  const fuel = data.accessorials?.fuelSurcharge ? `${currencySymbol}${data.accessorials.fuelSurcharge}` : 'Included';
  const detention = data.accessorials?.detentionHourly ? `${currencySymbol}${data.accessorials.detentionHourly}/hr after 2 hrs free` : `${currencySymbol}50/hr after 2 hrs free`;
  doc.text(`• Fuel Surcharge: ${fuel}`);
  doc.text(`• Detention Rate: ${detention}`);
  doc.text('• Standard Payment Terms: Net 30 days upon receipt of clean signed Proof of Delivery (POD).');
  doc.moveDown(1);

  // Special Instructions
  if (data.specialInstructions) {
    doc.font('Helvetica-Bold').fontSize(10).fillColor('#b91c1c').text('SPECIAL INSTRUCTIONS / HANDLING:');
    doc.font('Helvetica').fontSize(9).fillColor('#1e293b').text(data.specialInstructions);
    doc.moveDown(1);
  }

  // Carrier Acceptance & Signature
  doc.moveDown(1);
  doc.strokeColor('#cccccc').lineWidth(1).moveTo(40, doc.y).lineTo(555, doc.y).stroke();
  doc.moveDown(0.8);
  doc.font('Helvetica-Bold').fontSize(10).fillColor('#0f172a').text('CARRIER CONFIRMATION & ACCEPTANCE');
  doc.font('Helvetica').fontSize(8).fillColor('#64748b').text(
    'By accepting this rate confirmation, carrier agrees to all terms, service requirements, safety regulations, and agreed charges.'
  );
  doc.moveDown(1.5);

  const sigY = doc.y;
  doc.text('Carrier Signature: ___________________________', 40, sigY);
  doc.text('Printed Name: ___________________________', 240, sigY);
  doc.text('Date: ____________', 450, sigY);

  doc.end();
  return bufferPromise;
}

/**
 * Generates an in-memory Bill of Lading (BOL / CMR) PDF document.
 */
export async function generateBolPdf(data: BolDocumentData): Promise<Buffer> {
  const doc = new PDFDocument({ margin: 40, size: 'A4' });
  const bufferPromise = streamToBuffer(doc);

  const orderDate = data.orderDate || new Date().toISOString().slice(0, 10);

  // Header
  doc.fontSize(16).font('Helvetica-Bold').text('STRAIGHT BILL OF LADING / FREIGHT WAYBILL', { align: 'center' });
  doc.moveDown(0.3);
  doc.fontSize(10).font('Helvetica').text('STANDARD FREIGHT CARRIAGE CONTRACT (CMR COMPLIANT)', { align: 'center' });
  doc.text(`BOL Number: ${data.bolNumber} | Load ID: ${data.loadNumber} | Date: ${orderDate}`, { align: 'center' });
  doc.moveDown(1);

  // Divider
  doc.strokeColor('#94a3b8').lineWidth(1).moveTo(40, doc.y).lineTo(555, doc.y).stroke();
  doc.moveDown(0.8);

  // Parties Grid (Shipper and Consignee side-by-side)
  const partyY = doc.y;
  
  // Shipper box
  doc.rect(40, partyY, 250, 75).stroke('#cbd5e1');
  doc.font('Helvetica-Bold').fontSize(10).fillColor('#0f172a').text('SHIPPER / CONSIGNOR', 48, partyY + 8);
  doc.font('Helvetica').fontSize(9).fillColor('#334155');
  doc.text(`Facility: ${data.shipper.name}`, 48, partyY + 24);
  doc.text(`Address: ${data.shipper.address}`, 48, partyY + 38);
  if (data.shipper.contact) doc.text(`Contact: ${data.shipper.contact}`, 48, partyY + 52);

  // Consignee box
  doc.rect(305, partyY, 250, 75).stroke('#cbd5e1');
  doc.font('Helvetica-Bold').fontSize(10).fillColor('#0f172a').text('CONSIGNEE / DELIVERY RECIPIENT', 313, partyY + 8);
  doc.font('Helvetica').fontSize(9).fillColor('#334155');
  doc.text(`Facility: ${data.consignee.name}`, 313, partyY + 24);
  doc.text(`Address: ${data.consignee.address}`, 313, partyY + 38);
  if (data.consignee.contact) doc.text(`Contact: ${data.consignee.contact}`, 313, partyY + 52);

  doc.y = partyY + 88;

  // Carrier & Equipment Details
  doc.rect(40, doc.y, 515, 45).fillAndStroke('#f1f5f9', '#cbd5e1');
  const eqY = doc.y + 8;
  doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(9);
  doc.text(`CARRIER: ${data.carrierName}`, 48, eqY);
  doc.font('Helvetica').fontSize(9).fillColor('#334155');
  doc.text(`Tractor Plate: ${data.tractorPlate || 'TBD'}`, 48, eqY + 16);
  doc.text(`Trailer Plate: ${data.trailerPlate || 'TBD'}`, 240, eqY + 16);
  doc.text(`Driver Name: ${data.driverName || 'Designated Driver'}`, 400, eqY + 16);

  doc.y = partyY + 145;

  // Cargo Line Items Table
  doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(11).text('CARGO SPECIFICATIONS & LINE ITEMS');
  doc.moveDown(0.5);

  const tableTop = doc.y;
  doc.rect(40, tableTop, 515, 20).fill('#e2e8f0');
  doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(8);
  doc.text('DESCRIPTION', 48, tableTop + 6);
  doc.text('PALLETS', 230, tableTop + 6);
  doc.text('WEIGHT (KG)', 300, tableTop + 6);
  doc.text('VOLUME (M³)', 380, tableTop + 6);
  doc.text('ADR / DANGEROUS', 450, tableTop + 6);

  const rowY = tableTop + 24;
  doc.font('Helvetica').fontSize(9).fillColor('#1e293b');
  doc.text(data.cargo.description, 48, rowY);
  doc.text(String(data.cargo.pallets ?? '-'), 230, rowY);
  doc.text(`${data.cargo.weightKg.toLocaleString()} kg`, 300, rowY);
  doc.text(data.cargo.volumeM3 ? `${data.cargo.volumeM3} m³` : '-', 380, rowY);
  doc.text(data.cargo.adrClass || 'NON-HAZARDOUS', 450, rowY);

  doc.y = rowY + 30;

  if (data.cargo.tempRegime) {
    doc.font('Helvetica-Bold').fontSize(9).fillColor('#0284c7');
    doc.text(`Temperature Control: ${data.cargo.tempRegime}`);
    doc.moveDown(0.5);
  }

  if (data.specialInstructions) {
    doc.font('Helvetica-Bold').fontSize(9).fillColor('#334155').text('Special Handling Instructions:');
    doc.font('Helvetica').fontSize(8).fillColor('#64748b').text(data.specialInstructions);
    doc.moveDown(1);
  }

  // Certifications & Signatures
  doc.moveDown(1.5);
  doc.strokeColor('#cbd5e1').lineWidth(1).moveTo(40, doc.y).lineTo(555, doc.y).stroke();
  doc.moveDown(0.8);

  const signSectionY = doc.y;
  doc.font('Helvetica-Bold').fontSize(9).fillColor('#0f172a').text('SHIPPER CERTIFICATION', 40, signSectionY);
  doc.font('Helvetica').fontSize(7.5).fillColor('#64748b').text(
    'This is to certify that the above named materials are properly classified, packaged, marked, and labeled in proper condition for transportation.',
    40,
    signSectionY + 14,
    { width: 240 }
  );
  doc.font('Helvetica').fontSize(8).text('Shipper Signature: _____________________', 40, signSectionY + 50);
  doc.text('Date: ________________', 40, signSectionY + 65);

  doc.font('Helvetica-Bold').fontSize(9).fillColor('#0f172a').text('CARRIER RECEIPT ACKNOWLEDGMENT', 305, signSectionY);
  doc.font('Helvetica').fontSize(7.5).fillColor('#64748b').text(
    'Carrier acknowledges receipt of packages and goods in apparent good condition, except as noted. Agreed to transport according to contract.',
    305,
    signSectionY + 14,
    { width: 240 }
  );
  doc.font('Helvetica').fontSize(8).text('Driver Signature: ______________________', 305, signSectionY + 50);
  doc.text('Date: ________________', 305, signSectionY + 65);

  doc.end();
  return bufferPromise;
}
