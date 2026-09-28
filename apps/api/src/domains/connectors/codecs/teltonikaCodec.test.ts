import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { parseTeltonika, calculateTeltonikaCrc } from './teltonikaCodec';

function buildCodec8Sample(): Buffer {
  const parts: Buffer[] = [];

  // Preamble (4 bytes)
  const preamble = Buffer.alloc(4, 0);

  // Payload buffer (Codec ID to Number of Data 2)
  const payloadBuf = Buffer.alloc(128);
  let pos = 0;

  // Codec ID
  payloadBuf.writeUInt8(0x08, pos++);

  // Number of Data 1
  payloadBuf.writeUInt8(1, pos++);

  // Timestamp (8 bytes): 1700000000000
  payloadBuf.writeBigUInt64BE(BigInt(1700000000000), pos);
  pos += 8;

  // Priority
  payloadBuf.writeUInt8(1, pos++);

  // Longitude: 14.505000 * 1e7 = 145050000
  payloadBuf.writeInt32BE(145050000, pos);
  pos += 4;

  // Latitude: 46.056000 * 1e7 = 460560000
  payloadBuf.writeInt32BE(460560000, pos);
  pos += 4;

  // Altitude: 320 m
  payloadBuf.writeInt16BE(320, pos);
  pos += 2;

  // Angle: 180 deg
  payloadBuf.writeUInt16BE(180, pos);
  pos += 2;

  // Satellites: 14
  payloadBuf.writeUInt8(14, pos++);

  // Speed: 85 km/h
  payloadBuf.writeUInt16BE(85, pos);
  pos += 2;

  // IO elements
  payloadBuf.writeUInt8(0, pos++); // Event IO ID
  payloadBuf.writeUInt8(4, pos++); // Total IO count

  // 1-byte count (2 items: Fuel% ID 84 = 82%, Coolant Temp ID 115 = 88 C)
  payloadBuf.writeUInt8(2, pos++);
  payloadBuf.writeUInt8(84, pos++);
  payloadBuf.writeUInt8(82, pos++);
  payloadBuf.writeUInt8(115, pos++);
  payloadBuf.writeUInt8(88, pos++);

  // 2-byte count (2 items: RPM ID 83 = 1950, Fuel Rate ID 89 = 280 -> 28.0 L/h)
  payloadBuf.writeUInt8(2, pos++);
  payloadBuf.writeUInt8(83, pos++);
  payloadBuf.writeUInt16BE(1950, pos);
  pos += 2;
  payloadBuf.writeUInt8(89, pos++);
  payloadBuf.writeUInt16BE(280, pos);
  pos += 2;

  // 4-byte count (1 item: Odometer ID 87 = 154,200,000 meters = 154,200 km)
  payloadBuf.writeUInt8(1, pos++);
  payloadBuf.writeUInt8(87, pos++);
  payloadBuf.writeUInt32BE(154200000, pos);
  pos += 4;

  // 8-byte count (0 items)
  payloadBuf.writeUInt8(0, pos++);

  // Number of Data 2
  payloadBuf.writeUInt8(1, pos++);

  const validPayload = payloadBuf.slice(0, pos);

  // Data length (4 bytes)
  const dataLenBuf = Buffer.alloc(4);
  dataLenBuf.writeUInt32BE(validPayload.length, 0);

  // CRC-16 (4 bytes)
  const crcVal = calculateTeltonikaCrc(validPayload, 0, validPayload.length);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crcVal, 0);

  return Buffer.concat([preamble, dataLenBuf, validPayload, crcBuf]);
}

function buildCodec8ExtendedSample(): Buffer {
  const payloadBuf = Buffer.alloc(160);
  let pos = 0;

  // Codec 8 Extended ID
  payloadBuf.writeUInt8(0x8e, pos++);

  // Number of records
  payloadBuf.writeUInt8(1, pos++);

  // Timestamp
  payloadBuf.writeBigUInt64BE(BigInt(1705000000000), pos);
  pos += 8;

  // Priority
  payloadBuf.writeUInt8(0, pos++);

  // Longitude & Latitude (Ljubljana: 14.505, 46.056)
  payloadBuf.writeInt32BE(145050000, pos);
  pos += 4;
  payloadBuf.writeInt32BE(460560000, pos);
  pos += 4;

  // Altitude, Angle, Satellites, Speed (0 km/h for idling test)
  payloadBuf.writeInt16BE(290, pos);
  pos += 2;
  payloadBuf.writeUInt16BE(0, pos);
  pos += 2;
  payloadBuf.writeUInt8(16, pos++);
  payloadBuf.writeUInt16BE(0, pos); // Speed = 0
  pos += 2;

  // IO elements (2-byte IDs and counts in Extended)
  payloadBuf.writeUInt16BE(0, pos); // Event IO ID
  pos += 2;
  payloadBuf.writeUInt16BE(3, pos); // Total IO count
  pos += 2;

  // 1-byte IO count: 1 item (Ignition ID 239 = 1)
  payloadBuf.writeUInt16BE(1, pos);
  pos += 2;
  payloadBuf.writeUInt16BE(239, pos);
  pos += 2;
  payloadBuf.writeUInt8(1, pos++);

  // 2-byte IO count: 1 item (RPM ID 83 = 650)
  payloadBuf.writeUInt16BE(1, pos);
  pos += 2;
  payloadBuf.writeUInt16BE(83, pos);
  pos += 2;
  payloadBuf.writeUInt16BE(650, pos);
  pos += 2;

  // 4-byte IO count: 0 items
  payloadBuf.writeUInt16BE(0, pos);
  pos += 2;

  // 8-byte IO count: 0 items
  payloadBuf.writeUInt16BE(0, pos);
  pos += 2;

  // NX variable length: 0 items
  payloadBuf.writeUInt16BE(0, pos);
  pos += 2;

  // Number of Data 2
  payloadBuf.writeUInt8(1, pos++);

  return payloadBuf.slice(0, pos);
}

describe('Teltonika Codec 8 / Codec 8 Extended Parser Tests', () => {
  test('parses standard Teltonika Codec 8 packet with TCP preamble and CRC', () => {
    const packet = buildCodec8Sample();
    const records = parseTeltonika(packet, 'TEST-IMEI-12345');

    assert.equal(records.length, 1);
    const rec = records[0];
    assert.equal(rec.device_imei, 'TEST-IMEI-12345');
    assert.equal(rec.lat, 46.056);
    assert.equal(rec.lng, 14.505);
    assert.equal(rec.speed_kmh, 85);
    assert.equal(rec.rpm, 1950);
    assert.equal(rec.fuel_pct, 82);
    assert.equal(rec.fuel_rate_lh, 28.0);
    assert.equal(rec.odometer_km, 154200);
    assert.equal(rec.coolant_temp_c, 88);
    assert.equal(rec.is_idling, false);
  });

  test('parses Codec 8 Extended payload and correctly detects idling', () => {
    const rawPayload = buildCodec8ExtendedSample();
    const records = parseTeltonika(rawPayload, 'TEST-IMEI-EXT');

    assert.equal(records.length, 1);
    const rec = records[0];
    assert.equal(rec.speed_kmh, 0);
    assert.equal(rec.rpm, 650);
    assert.equal(rec.is_idling, true); // Speed 0 + RPM > 400 + Ignition 1
  });

  test('parses hex string formatted payload', () => {
    const packet = buildCodec8Sample();
    const hexString = packet.toString('hex');
    const records = parseTeltonika(hexString, 'HEX-TEST-IMEI');

    assert.equal(records.length, 1);
    assert.equal(records[0].device_imei, 'HEX-TEST-IMEI');
    assert.equal(records[0].lat, 46.056);
  });

  test('returns empty array for invalid or truncated payload', () => {
    const invalid = Buffer.from([0x00, 0x01, 0x02]);
    const records = parseTeltonika(invalid);
    assert.deepEqual(records, []);
  });
});
