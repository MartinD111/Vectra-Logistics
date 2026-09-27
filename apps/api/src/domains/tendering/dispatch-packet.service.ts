import axios from 'axios';
import { db } from '../../core/db';
import { AppError } from '../../core/errors/AppError';
import { createDurableEventEnvelope, insertDurableEvent } from '../../core/events/outbox';
import { emitToRoom } from '../../core/realtime/bus';
import { outlookService } from '../outlook/outlook.service';
import { recordsRepository } from '../records/records.repository';
import {
  generateRateConfirmationPdf,
  generateBolPdf,
  RateConfirmationData,
  BolDocumentData,
} from './packet-pdf.generator';

export interface DispatchPacketRow {
  id: string;
  company_id: string;
  load_id: string;
  carrier_id: string | null;
  carrier_scac: string | null;
  recipient_email: string;
  transmission_channel: 'graph_api' | 'simulated' | 'edi';
  status: 'sent' | 'simulated' | 'failed';
  rate_con_filename: string;
  bol_filename: string;
  pdf_data: Record<string, unknown>;
  sent_at: Date;
  error_message: string | null;
  created_at: Date;
}

export interface TransmitPacketResult {
  packetId: string;
  loadId: string;
  loadNumber: string;
  recipientEmail: string;
  status: 'sent' | 'simulated' | 'failed';
  channel: 'graph_api' | 'simulated' | 'edi';
  rateConFilename: string;
  bolFilename: string;
  packet: DispatchPacketRow;
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class DispatchPacketService {
  /**
   * Compiles in-memory Rate Confirmation & BOL PDFs and transmits the dispatch packet.
   * If Microsoft Graph is authenticated, sends via Graph API with saveToSentItems="true".
   * Otherwise falls back gracefully to simulated outbox.
   */
  async generateAndTransmitPacket(
    companyId: string,
    loadId: string,
    carrierScac?: string,
    recipientEmailOverride?: string
  ): Promise<TransmitPacketResult> {
    const load = await recordsRepository.findRecord(loadId, companyId);
    if (!load) {
      throw new AppError(404, `Load ${loadId} not found`);
    }

    const loadProps = (load.props as Record<string, any>) || {};
    const loadNumber = String(loadProps.load_number || loadId);
    const carrierName = String(loadProps.carrier || loadProps.carrier_name || 'Carrier Partner');
    const scac = carrierScac || loadProps.tender_carrier_scac || loadProps.carrier_scac || 'VECT';
    const agreedRateEur = Number(loadProps.agreed_rate ?? loadProps.target_rate ?? 1200);

    const recipientEmail =
      recipientEmailOverride ||
      loadProps.carrier_email ||
      loadProps.email ||
      'dispatch@carrier.local';

    // 1. Prepare Stop & Cargo details
    const origin = {
      facility: String(loadProps.origin_facility || 'Origin Shipper Facility'),
      address: String(loadProps.origin_address || 'Industriestrasse 10, 80331 Munich, Germany'),
      window: String(loadProps.pickup_window || loadProps.pickup_time || '08:00 - 12:00'),
      reference: String(loadProps.pickup_reference || loadProps.po_number || loadNumber),
    };

    const destination = {
      facility: String(loadProps.destination_facility || 'Destination Distribution Center'),
      address: String(loadProps.destination_address || 'Rue de la Paix 25, 75002 Paris, France'),
      window: String(loadProps.delivery_window || loadProps.delivery_time || '14:00 - 18:00'),
      reference: String(loadProps.delivery_reference || loadProps.delivery_order || loadNumber),
    };

    const cargo = {
      description: String(loadProps.cargo_description || loadProps.commodity || 'Commercial Freight'),
      weightKg: Number(loadProps.weight_kg ?? loadProps.cargo_weight ?? 18500),
      pallets: loadProps.pallets ? Number(loadProps.pallets) : 33,
      volumeM3: loadProps.volume_m3 ? Number(loadProps.volume_m3) : undefined,
      adrClass: loadProps.adr_class || (loadProps.adr_required ? 'ADR Regulated' : undefined),
      tempRegime: loadProps.temp_regime || loadProps.temperature,
    };

    // 2. Generate in-memory PDFs (zero disk writes)
    const rateConData: RateConfirmationData = {
      loadNumber,
      carrierName,
      scac,
      agreedRateEur,
      origin,
      destination,
      accessorials: {
        fuelSurcharge: loadProps.fuel_surcharge_amount ? Number(loadProps.fuel_surcharge_amount) : undefined,
        detentionHourly: loadProps.detention_fee ? Number(loadProps.detention_fee) : 50,
      },
      specialInstructions: loadProps.special_instructions || loadProps.instructions,
    };

    const bolNumber = String(loadProps.bol_number || `BOL-${loadNumber}`);
    const bolData: BolDocumentData = {
      loadNumber,
      bolNumber,
      shipper: { name: origin.facility, address: origin.address },
      consignee: { name: destination.facility, address: destination.address },
      carrierName,
      tractorPlate: loadProps.tractor_plate,
      trailerPlate: loadProps.trailer_plate,
      driverName: loadProps.driver || loadProps.driver_name,
      cargo,
      specialInstructions: loadProps.special_instructions,
    };

    const rateConPdf = await generateRateConfirmationPdf(rateConData);
    const bolPdf = await generateBolPdf(bolData);

    const rateConFilename = `Rate_Confirmation_${loadNumber}.pdf`;
    const bolFilename = `BOL_${loadNumber}.pdf`;

    // 3. Transmission: Microsoft Graph API with Outlook Sent folder sync, or simulated fallback
    let channel: 'graph_api' | 'simulated' = 'simulated';
    let status: 'sent' | 'simulated' | 'failed' = 'simulated';
    let errorMessage: string | null = null;

    try {
      const tokenResult = await outlookService.getFreshAccessToken(companyId);

      if (tokenResult?.accessToken) {
        // Connected to Microsoft Graph API
        await axios.post(
          'https://graph.microsoft.com/v1.0/me/sendMail',
          {
            message: {
              subject: `Rate Confirmation & BOL - Load ${loadNumber} - ${carrierName}`,
              body: {
                contentType: 'HTML',
                content: `<p>Dear ${carrierName},</p><p>Please find attached the official Rate Confirmation and Bill of Lading for Load <strong>${loadNumber}</strong>.</p><p>Agreed Freight Rate: <strong>€${agreedRateEur.toFixed(2)}</strong></p><p>Best regards,<br/>Dispatch Operations</p>`,
              },
              toRecipients: [
                {
                  emailAddress: { address: recipientEmail },
                },
              ],
              attachments: [
                {
                  '@odata.type': '#microsoft.graph.fileAttachment',
                  name: rateConFilename,
                  contentType: 'application/pdf',
                  contentBytes: rateConPdf.toString('base64'),
                },
                {
                  '@odata.type': '#microsoft.graph.fileAttachment',
                  name: bolFilename,
                  contentType: 'application/pdf',
                  contentBytes: bolPdf.toString('base64'),
                },
              ],
            },
            saveToSentItems: 'true',
          },
          {
            headers: {
              Authorization: `Bearer ${tokenResult.accessToken}`,
              'Content-Type': 'application/json',
            },
          }
        );

        channel = 'graph_api';
        status = 'sent';
      } else {
        // Simulated fallback mode
        channel = 'simulated';
        status = 'simulated';
        emitToRoom(`company:${companyId}`, 'dispatch:packet_simulated', {
          loadId,
          loadNumber,
          recipientEmail,
          carrierName,
          rateConFilename,
          bolFilename,
        });
      }
    } catch (err: any) {
      console.error('[DispatchPacketService] Transmission error:', err?.message || err);
      channel = 'graph_api';
      status = 'failed';
      errorMessage = err?.message || 'Transmission failed';
    }

    // 4. Persist audit log in dispatch_packets and emit durable outbox event
    const client = await db.connect();
    let packetRow: DispatchPacketRow;
    try {
      await client.query('BEGIN');

      const { rows } = await client.query<DispatchPacketRow>(
        `INSERT INTO dispatch_packets (
           company_id, load_id, carrier_id, carrier_scac, recipient_email,
           transmission_channel, status, rate_con_filename, bol_filename,
           pdf_data, sent_at, error_message
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, NOW(), $11)
         RETURNING *`,
        [
          companyId,
          loadId,
          loadProps.carrier_id || null,
          scac,
          recipientEmail,
          channel,
          status,
          rateConFilename,
          bolFilename,
          JSON.stringify({
            rate_con_size_bytes: rateConPdf.length,
            bol_size_bytes: bolPdf.length,
            sent_to: recipientEmail,
          }),
          errorMessage,
        ]
      );
      packetRow = rows[0];

      // Update Load record with dispatch packet details
      await recordsRepository.updateRecord(
        loadId,
        companyId,
        {
          props: {
            ...loadProps,
            dispatch_packet_id: packetRow.id,
            dispatch_packet_status: status,
            dispatch_packet_sent_at: new Date().toISOString(),
          },
        },
        client
      );

      // Durable outbox event for async listeners
      await insertDurableEvent(
        client,
        createDurableEventEnvelope({
          eventName: 'dispatch.packet.transmitted',
          tenantId: companyId,
          objectType: 'dispatch_packet',
          objectId: packetRow.id,
          payload: {
            packet_id: packetRow.id,
            load_id: loadId,
            load_number: loadNumber,
            carrier_scac: scac,
            recipient_email: recipientEmail,
            transmission_channel: channel,
            status,
            rate_con_filename: rateConFilename,
            bol_filename: bolFilename,
          },
        })
      );

      await client.query('COMMIT');
    } catch (txErr) {
      await client.query('ROLLBACK');
      throw txErr;
    } finally {
      client.release();
    }

    return {
      packetId: packetRow.id,
      loadId,
      loadNumber,
      recipientEmail,
      status,
      channel,
      rateConFilename,
      bolFilename,
      packet: packetRow,
    };
  }

  /**
   * Retrieves audit record for a dispatch packet by ID or load ID.
   */
  async getDispatchPacket(
    companyId: string,
    packetIdOrLoadId: string
  ): Promise<DispatchPacketRow | null> {
    if (!UUID_REGEX.test(packetIdOrLoadId)) {
      return null;
    }

    const { rows } = await db.query<DispatchPacketRow>(
      `SELECT * FROM dispatch_packets
       WHERE company_id = $1 AND (id = $2 OR load_id = $2)
       ORDER BY created_at DESC
       LIMIT 1`,
      [companyId, packetIdOrLoadId]
    );

    return rows[0] || null;
  }
}

export const dispatchPacketService = new DispatchPacketService();
