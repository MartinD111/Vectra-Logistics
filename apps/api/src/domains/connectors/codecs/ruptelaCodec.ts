import { TelemetryRecord } from '../../fleet/telematics.types';

/**
 * Ruptela CRC-16/CCITT calculator
 * Polynomial: 0x1021, initial: 0x0000
 */
export function calculateRuptelaCrc(buf: Buffer, offset: number, length: number): number {
  let crc = 0x0000;
  for (let i = offset; i < offset + length; i++) {
    crc ^= buf[i] << 8;
    for (let j = 0; j < 8; j++) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc;
}

/**
 * Parses Ruptela Pro5 / HCV5 binary protocol frames.
 * Packet structure:
 *  - 2 bytes: Packet length
 *  - 8 bytes: IMEI (BigUInt64)
 *  - 1 byte:  Command ID (0x01 standard records)
 *  - Records payload:
 *      - 1 byte: Record count
 *      - Records: Timestamp (4B), Ext (1B), Pri (1B), Lng (4B), Lat (4B), Alt (2B), Angle (2B), Sat (1B), Speed (2B), HDOP (1B)
 *      - IOs: Count (1B), each [ID (2B), Len (1B), Val (Len bytes)]
 *  - 2 bytes: CRC-16
 */
export function parseRuptela(
  rawInput: Buffer | string,
  fallbackImei: string = 'RUPTELA-UNKNOWN'
): TelemetryRecord[] {
  let buf: Buffer;
  if (typeof rawInput === 'string') {
    const cleanHex = rawInput.replace(/^0x/i, '').replace(/\s+/g, '');
    buf = Buffer.from(cleanHex, 'hex');
  } else if (Buffer.isBuffer(rawInput)) {
    const sample = rawInput.slice(0, 16).toString('utf8');
    if (/^[0-9a-fA-F]+$/.test(sample) && rawInput.length >= 24) {
      buf = Buffer.from(rawInput.toString('utf8').trim(), 'hex');
    } else {
      buf = rawInput;
    }
  } else {
    return [];
  }

  if (buf.length < 13) {
    return [];
  }

  let offset = 0;
  const packetLength = buf.readUInt16BE(offset);
  offset += 2;

  // 8 bytes: IMEI
  let deviceImei = fallbackImei;
  try {
    const rawImei = buf.readBigUInt64BE(offset).toString();
    if (rawImei && rawImei.length >= 8) {
      deviceImei = rawImei;
    }
  } catch {
    // Keep fallback
  }
  offset += 8;

  // 1 byte: Command ID
  const commandId = buf.readUInt8(offset);
  offset += 1;

  // CRC-16 check if buffer contains the complete frame
  if (buf.length >= 2 + packetLength + 2) {
    const calculatedCrc = calculateRuptelaCrc(buf, 2, packetLength);
    const packetCrc = buf.readUInt16BE(2 + packetLength);
    if (calculatedCrc !== packetCrc) {
      console.warn(`[RuptelaCodec] CRC mismatch: expected ${calculatedCrc}, got ${packetCrc}`);
    }
  }

  if (offset >= buf.length) {
    return [];
  }

  const recordCount = buf.readUInt8(offset);
  offset += 1;

  const records: TelemetryRecord[] = [];

  for (let i = 0; i < recordCount && offset < buf.length; i++) {
    try {
      // 4 bytes: Unix timestamp in seconds
      const timestampSec = buf.readUInt32BE(offset);
      offset += 4;
      const timestamp = new Date(timestampSec * 1000);

      // 1 byte: timestamp extension / ms
      const timestampExt = buf.readUInt8(offset);
      offset += 1;

      // 1 byte: priority / record extension
      const priority = buf.readUInt8(offset);
      offset += 1;

      // 4 bytes: Longitude (signed int32, 1e7)
      const rawLng = buf.readInt32BE(offset);
      offset += 4;
      const lng = Number((rawLng / 10000000.0).toFixed(6));

      // 4 bytes: Latitude (signed int32, 1e7)
      const rawLat = buf.readInt32BE(offset);
      offset += 4;
      const lat = Number((rawLat / 10000000.0).toFixed(6));

      // 2 bytes: Altitude (meters / 10)
      const altitude = Number((buf.readInt16BE(offset) / 10.0).toFixed(1));
      offset += 2;

      // 2 bytes: Angle (degrees / 100 or raw degrees)
      const rawAngle = buf.readUInt16BE(offset);
      const angle = rawAngle > 360 ? Math.round(rawAngle / 100) : rawAngle;
      offset += 2;

      // 1 byte: Satellites
      const satellites = buf.readUInt8(offset);
      offset += 1;

      // 2 bytes: Speed km/h
      const speedKmh = buf.readUInt16BE(offset);
      offset += 2;

      // 1 byte: HDOP
      const hdop = Number((buf.readUInt8(offset) / 10.0).toFixed(1));
      offset += 1;

      // IO parameters
      let rpm: number | null = null;
      let fuelPct: number | null = null;
      let fuelRateLh: number | null = null;
      let odometerKm: number | null = null;
      let engineHours: number | null = null;
      let coolantTempC: number | null = null;
      let ignitionOn: boolean | null = null;
      const dtcCodes: string[] = [];

      if (offset < buf.length) {
        const ioCount = buf.readUInt8(offset);
        offset += 1;

        for (let j = 0; j < ioCount && offset + 3 <= buf.length; j++) {
          const ioId = buf.readUInt16BE(offset);
          offset += 2;
          const valLen = buf.readUInt8(offset);
          offset += 1;

          if (offset + valLen > buf.length) break;

          let ioVal: number = 0;
          if (valLen === 1) {
            ioVal = buf.readUInt8(offset);
          } else if (valLen === 2) {
            ioVal = buf.readUInt16BE(offset);
          } else if (valLen === 4) {
            ioVal = buf.readUInt32BE(offset);
          } else if (valLen === 8) {
            ioVal = Number(buf.readBigUInt64BE(offset));
          }
          offset += valLen;

          // Map Ruptela CAN-bus parameters
          switch (ioId) {
            case 2: // Ignition
              ignitionOn = ioVal === 1;
              break;
            case 30: // Engine RPM
              rpm = ioVal;
              break;
            case 31: // Fuel Level %
              fuelPct = ioVal;
              break;
            case 32: // Total Odometer (meters or km)
              odometerKm = ioVal > 1000 ? Math.round(ioVal / 1000) : ioVal;
              break;
            case 33: // Fuel Consumption Rate (0.1 L/h or L/h)
              fuelRateLh = Number((ioVal * 0.1).toFixed(1));
              break;
            case 34: // Engine Hours (seconds)
              engineHours = Number((ioVal / 3600).toFixed(1));
              break;
            case 36: // Coolant Temperature (signed)
              coolantTempC = ioVal > 127 ? ioVal - 256 : ioVal;
              break;
            case 40: // DTC code
            case 241:
              dtcCodes.push(`P${ioVal.toString(16).toUpperCase().padStart(4, '0')}`);
              break;
          }
        }
      }

      const isIdling = speedKmh === 0 && (ignitionOn === true || (rpm !== null && rpm > 400));

      records.push({
        device_imei: deviceImei,
        timestamp,
        lat,
        lng,
        speed_kmh: speedKmh,
        rpm,
        fuel_pct: fuelPct,
        fuel_rate_lh: fuelRateLh,
        odometer_km: odometerKm,
        engine_hours: engineHours,
        coolant_temp_c: coolantTempC,
        is_idling: isIdling,
        dtc_codes: dtcCodes.length > 0 ? dtcCodes : null,
        raw_payload: buf.toString('hex'),
      });
    } catch (recordErr) {
      console.warn('[RuptelaCodec] Error decoding record:', recordErr);
      break;
    }
  }

  return records;
}
