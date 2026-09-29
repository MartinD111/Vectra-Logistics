import { TelemetryRecord } from '../../fleet/telematics.types';

/**
 * Teltonika CRC-16/IBM (ARC) calculator
 * Polynomial: 0xA001, initial: 0x0000
 */
export function calculateTeltonikaCrc(buf: Buffer, offset: number, length: number): number {
  let crc = 0x0000;
  for (let i = offset; i < offset + length; i++) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j++) {
      if ((crc & 0x0001) !== 0) {
        crc = (crc >>> 1) ^ 0xa001;
      } else {
        crc = crc >>> 1;
      }
    }
  }
  return crc;
}

export interface TeltonikaParseResult {
  records: TelemetryRecord[];
  imei?: string;
  crcValid: boolean;
  codecId: number;
}

/**
 * Parses Teltonika Codec 8 (0x08) and Codec 8 Extended (0x8E) binary frames.
 * Accepts raw Buffer or hex-encoded buffer/string.
 */
export function parseTeltonika(
  rawInput: Buffer | string,
  fallbackImei: string = 'TELTONIKA-UNKNOWN'
): TelemetryRecord[] {
  let buf: Buffer;
  if (typeof rawInput === 'string') {
    const cleanHex = rawInput.replace(/^0x/i, '').replace(/\s+/g, '');
    buf = Buffer.from(cleanHex, 'hex');
  } else if (Buffer.isBuffer(rawInput)) {
    // If the buffer contains ASCII hex digits (e.g., '00000000...'), convert it
    const sample = rawInput.slice(0, 16).toString('utf8');
    if (/^[0-9a-fA-F]+$/.test(sample) && rawInput.length >= 24) {
      buf = Buffer.from(rawInput.toString('utf8').trim(), 'hex');
    } else {
      buf = rawInput;
    }
  } else {
    return [];
  }

  if (buf.length < 12) {
    return [];
  }

  let offset = 0;
  let deviceImei = fallbackImei;

  // Check if buffer starts with Teltonika IMEI handshake packet (2-byte length + ASCII IMEI)
  // E.g., 0x00 0x0F followed by 15-char ASCII IMEI
  if (buf.length >= 17 && buf.readUInt16BE(0) === 15) {
    const imeiAscii = buf.slice(2, 17).toString('ascii');
    if (/^\d{15}$/.test(imeiAscii)) {
      deviceImei = imeiAscii;
      offset = 17;
    }
  }

  // Preamble: 4 zero bytes in standard TCP packet
  let hasPreamble = false;
  if (offset + 8 <= buf.length && buf.readUInt32BE(offset) === 0x00000000) {
    hasPreamble = true;
    offset += 4;
    const dataFieldLength = buf.readUInt32BE(offset);
    offset += 4;

    // Optional CRC verification if complete TCP packet is present
    if (buf.length >= offset + dataFieldLength + 4) {
      const calculatedCrc = calculateTeltonikaCrc(buf, offset, dataFieldLength);
      const packetCrc = buf.readUInt32BE(offset + dataFieldLength);
      // Teltonika CRC is 4 bytes (2 leading zeros + 2 bytes CRC16) or 2 bytes
      if ((packetCrc & 0xffff) !== (calculatedCrc & 0xffff)) {
        console.warn(`[TeltonikaCodec] CRC mismatch: expected ${calculatedCrc & 0xffff}, got ${packetCrc & 0xffff}`);
      }
    }
  }

  if (offset >= buf.length) {
    return [];
  }

  const codecId = buf.readUInt8(offset);
  offset += 1;

  if (codecId !== 0x08 && codecId !== 0x8e) {
    console.warn(`[TeltonikaCodec] Unsupported Codec ID: 0x${codecId.toString(16)}`);
    return [];
  }

  if (offset >= buf.length) return [];
  const recordCount = buf.readUInt8(offset);
  offset += 1;

  const records: TelemetryRecord[] = [];

  for (let i = 0; i < recordCount && offset < buf.length; i++) {
    try {
      // 8 bytes: timestamp ms
      const timestampMs = Number(buf.readBigUInt64BE(offset));
      offset += 8;
      const timestamp = new Date(timestampMs);

      // 1 byte: priority
      const priority = buf.readUInt8(offset);
      offset += 1;

      // 4 bytes: longitude (signed int32, 1e7)
      const rawLng = buf.readInt32BE(offset);
      offset += 4;
      const lng = Number((rawLng / 10000000.0).toFixed(6));

      // 4 bytes: latitude (signed int32, 1e7)
      const rawLat = buf.readInt32BE(offset);
      offset += 4;
      const lat = Number((rawLat / 10000000.0).toFixed(6));

      // 2 bytes: altitude
      const altitude = buf.readInt16BE(offset);
      offset += 2;

      // 2 bytes: angle
      const angle = buf.readUInt16BE(offset);
      offset += 2;

      // 1 byte: satellites
      const satellites = buf.readUInt8(offset);
      offset += 1;

      // 2 bytes: speed km/h
      const speedKmh = buf.readUInt16BE(offset);
      offset += 2;

      // IO decoding
      let rpm: number | null = null;
      let fuelPct: number | null = null;
      let fuelRateLh: number | null = null;
      let odometerKm: number | null = null;
      let engineHours: number | null = null;
      let coolantTempC: number | null = null;
      let ignitionOn: boolean | null = null;
      const dtcCodes: string[] = [];
      let driverCardPresent: boolean | null = null;
      let driverCardId: string | null = null;
      let tachographMode: 'rest' | 'work' | 'drive' | 'available' | null = null;

      if (codecId === 0x08) {
        // Codec 8: 1-byte IO IDs
        const eventIoId = buf.readUInt8(offset);
        offset += 1;
        const totalIo = buf.readUInt8(offset);
        offset += 1;

        // 1-byte IOs
        const count1 = buf.readUInt8(offset);
        offset += 1;
        for (let j = 0; j < count1; j++) {
          const id = buf.readUInt8(offset);
          offset += 1;
          const val = buf.readUInt8(offset);
          offset += 1;
          if (id === 84) fuelPct = val;
          else if (id === 115) coolantTempC = val > 127 ? val - 256 : val;
          else if (id === 239) ignitionOn = val === 1;
          else if (id === 155) tachographMode = val === 0 ? 'rest' : val === 1 ? 'available' : val === 2 ? 'work' : val === 3 ? 'drive' : null;
        }

        // 2-byte IOs
        const count2 = buf.readUInt8(offset);
        offset += 1;
        for (let j = 0; j < count2; j++) {
          const id = buf.readUInt8(offset);
          offset += 1;
          const val = buf.readUInt16BE(offset);
          offset += 2;
          if (id === 83) rpm = val;
          else if (id === 89) fuelRateLh = Number((val * 0.1).toFixed(1));
        }

        // 4-byte IOs
        const count4 = buf.readUInt8(offset);
        offset += 1;
        for (let j = 0; j < count4; j++) {
          const id = buf.readUInt8(offset);
          offset += 1;
          const val = buf.readUInt32BE(offset);
          offset += 4;
          if (id === 87) {
            // Odometer in meters, convert to km
            odometerKm = val > 1000 ? Math.round(val / 1000) : val;
          } else if (id === 241) {
            dtcCodes.push(`P${val.toString(16).toUpperCase().padStart(4, '0')}`);
          }
        }

        // 8-byte IOs
        const count8 = buf.readUInt8(offset);
        offset += 1;
        for (let j = 0; j < count8; j++) {
          const id = buf.readUInt8(offset);
          offset += 1;
          const val = buf.readBigUInt64BE(offset);
          offset += 8;
          if (id === 87) {
            odometerKm = Math.round(Number(val) / 1000);
          } else if (id === 102) {
            // Engine hours in seconds or 0.1h
            engineHours = Number((Number(val) / 3600).toFixed(1));
          } else if (id === 156 || id === 205) {
            const hexStr = val.toString(16);
            if (hexStr && !/^0+$/.test(hexStr)) {
              driverCardId = hexStr;
              driverCardPresent = true;
            } else {
              driverCardPresent = false;
            }
          }
        }
      } else {
        // Codec 8 Extended: 2-byte IO IDs and counts
        const eventIoId = buf.readUInt16BE(offset);
        offset += 2;
        const totalIo = buf.readUInt16BE(offset);
        offset += 2;

        // 1-byte IOs
        const count1 = buf.readUInt16BE(offset);
        offset += 2;
        for (let j = 0; j < count1; j++) {
          const id = buf.readUInt16BE(offset);
          offset += 2;
          const val = buf.readUInt8(offset);
          offset += 1;
          if (id === 84) fuelPct = val;
          else if (id === 115) coolantTempC = val > 127 ? val - 256 : val;
          else if (id === 239) ignitionOn = val === 1;
          else if (id === 155) tachographMode = val === 0 ? 'rest' : val === 1 ? 'available' : val === 2 ? 'work' : val === 3 ? 'drive' : null;
        }

        // 2-byte IOs
        const count2 = buf.readUInt16BE(offset);
        offset += 2;
        for (let j = 0; j < count2; j++) {
          const id = buf.readUInt16BE(offset);
          offset += 2;
          const val = buf.readUInt16BE(offset);
          offset += 2;
          if (id === 83) rpm = val;
          else if (id === 89) fuelRateLh = Number((val * 0.1).toFixed(1));
        }

        // 4-byte IOs
        const count4 = buf.readUInt16BE(offset);
        offset += 2;
        for (let j = 0; j < count4; j++) {
          const id = buf.readUInt16BE(offset);
          offset += 2;
          const val = buf.readUInt32BE(offset);
          offset += 4;
          if (id === 87) {
            odometerKm = val > 1000 ? Math.round(val / 1000) : val;
          } else if (id === 241) {
            dtcCodes.push(`P${val.toString(16).toUpperCase().padStart(4, '0')}`);
          }
        }

        // 8-byte IOs
        const count8 = buf.readUInt16BE(offset);
        offset += 2;
        for (let j = 0; j < count8; j++) {
          const id = buf.readUInt16BE(offset);
          offset += 2;
          const val = buf.readBigUInt64BE(offset);
          offset += 8;
          if (id === 87) {
            odometerKm = Math.round(Number(val) / 1000);
          } else if (id === 102) {
            engineHours = Number((Number(val) / 3600).toFixed(1));
          } else if (id === 156 || id === 205) {
            const hexStr = val.toString(16);
            if (hexStr && !/^0+$/.test(hexStr)) {
              driverCardId = hexStr;
              driverCardPresent = true;
            } else {
              driverCardPresent = false;
            }
          }
        }

        // Variable length elements (NX)
        if (offset + 2 <= buf.length) {
          const countX = buf.readUInt16BE(offset);
          offset += 2;
          for (let j = 0; j < countX; j++) {
            const id = buf.readUInt16BE(offset);
            offset += 2;
            const length = buf.readUInt16BE(offset);
            offset += 2;
            const valBuf = buf.slice(offset, offset + length);
            offset += length;
            if (id === 241) {
              // Parse variable length DTC buffer if present
              const codeStr = valBuf.toString('hex').toUpperCase();
              dtcCodes.push(`DTC-${codeStr}`);
            } else if (id === 156 || id === 205) {
              const strVal = valBuf.toString('ascii').replace(/\0/g, '').trim();
              if (strVal && !/^0+$/.test(strVal)) {
                driverCardId = strVal;
                driverCardPresent = true;
              } else {
                driverCardPresent = false;
              }
            }
          }
        }
      }

      // Determine idling: ignition on or engine RPM > 400 with 0 km/h speed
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
        driver_card_present: driverCardPresent,
        driver_card_id: driverCardId,
        tachograph_mode: tachographMode,
        raw_payload: buf.toString('hex'),
      });
    } catch (parseErr) {
      console.warn('[TeltonikaCodec] Error parsing AVL record:', parseErr);
      break;
    }
  }

  return records;
}
