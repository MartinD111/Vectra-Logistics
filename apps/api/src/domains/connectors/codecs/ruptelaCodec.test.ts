import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { parseRuptela, calculateRuptelaCrc } from './ruptelaCodec';

function buildRuptelaSample(): Buffer {
  const buf = Buffer.alloc(128);
  let pos = 0;

  // Placeholder for packet length (2 bytes)
  pos += 2;

  // IMEI: 865123456789012 (8 bytes BigUInt64)
  buf.writeBigUInt64BE(BigInt('865123456789012'), pos);
  pos += 8;

  // Command ID: 0x01
  buf.writeUInt8(0x01, pos++);

  // Record count: 1
  buf.writeUInt8(1, pos++);

  // Timestamp in seconds (4 bytes): 1700000000
  buf.writeUInt32BE(1700000000, pos);
  pos += 4;

  // Timestamp ext (1 byte)
  buf.writeUInt8(50, pos++);

  // Priority (1 byte)
  buf.writeUInt8(1, pos++);

  // Longitude (4 bytes Int32BE): 14.505000 * 1e7
  buf.writeInt32BE(145050000, pos);
  pos += 4;

  // Latitude (4 bytes Int32BE): 46.056000 * 1e7
  buf.writeInt32BE(460560000, pos);
  pos += 4;

  // Altitude (2 bytes Int16BE): 3200 (320.0 m)
  buf.writeInt16BE(3200, pos);
  pos += 2;

  // Angle (2 bytes UInt16BE): 180 deg
  buf.writeUInt16BE(180, pos);
  pos += 2;

  // Satellites (1 byte): 15
  buf.writeUInt8(15, pos++);

  // Speed (2 bytes UInt16BE): 88 km/h
  buf.writeUInt16BE(88, pos);
  pos += 2;

  // HDOP (1 byte): 12
  buf.writeUInt8(12, pos++);

  // IO parameter count: 5
  buf.writeUInt8(5, pos++);

  // IO 30: RPM (2 bytes) = 1850
  buf.writeUInt16BE(30, pos);
  pos += 2;
  buf.writeUInt8(2, pos++);
  buf.writeUInt16BE(1850, pos);
  pos += 2;

  // IO 31: Fuel Level % (1 byte) = 76%
  buf.writeUInt16BE(31, pos);
  pos += 2;
  buf.writeUInt8(1, pos++);
  buf.writeUInt8(76, pos++);

  // IO 32: Odometer (4 bytes) = 125,000,000 m -> 125,000 km
  buf.writeUInt16BE(32, pos);
  pos += 2;
  buf.writeUInt8(4, pos++);
  buf.writeUInt32BE(125000000, pos);
  pos += 4;

  // IO 33: Fuel Rate (2 bytes) = 265 -> 26.5 L/h
  buf.writeUInt16BE(33, pos);
  pos += 2;
  buf.writeUInt8(2, pos++);
  buf.writeUInt16BE(265, pos);
  pos += 2;

  // IO 36: Coolant Temp (1 byte) = 92 C
  buf.writeUInt16BE(36, pos);
  pos += 2;
  buf.writeUInt8(1, pos++);
  buf.writeUInt8(92, pos++);

  const dataLength = pos - 2;
  buf.writeUInt16BE(dataLength, 0);

  // Compute and append CRC-16 (2 bytes)
  const crc = calculateRuptelaCrc(buf, 2, dataLength);
  buf.writeUInt16BE(crc, pos);
  pos += 2;

  return buf.slice(0, pos);
}

describe('Ruptela Pro5 / HCV5 Binary Protocol Parser Tests', () => {
  test('decodes complete Ruptela binary frame including IMEI, coordinates, and CAN vitals', () => {
    const packet = buildRuptelaSample();
    const records = parseRuptela(packet);

    assert.equal(records.length, 1);
    const rec = records[0];
    assert.equal(rec.device_imei, '865123456789012');
    assert.equal(rec.lat, 46.056);
    assert.equal(rec.lng, 14.505);
    assert.equal(rec.speed_kmh, 88);
    assert.equal(rec.rpm, 1850);
    assert.equal(rec.fuel_pct, 76);
    assert.equal(rec.fuel_rate_lh, 26.5);
    assert.equal(rec.odometer_km, 125000);
    assert.equal(rec.coolant_temp_c, 92);
    assert.equal(rec.is_idling, false);
  });

  test('parses hex string format from webhook forwarder', () => {
    const packet = buildRuptelaSample();
    const hex = packet.toString('hex');
    const records = parseRuptela(hex);

    assert.equal(records.length, 1);
    assert.equal(records[0].device_imei, '865123456789012');
    assert.equal(records[0].speed_kmh, 88);
  });

  test('gracefully rejects truncated or corrupt Ruptela buffer', () => {
    const corrupt = Buffer.from([0x00, 0x05, 0x11, 0x22]);
    const records = parseRuptela(corrupt);
    assert.deepEqual(records, []);
  });
});
