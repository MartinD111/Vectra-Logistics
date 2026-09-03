import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  aetrFor,
  CONTINUOUS_LIMIT,
  DAILY_LIMIT,
  WEEKLY_LIMIT,
  WARNING_WINDOW,
} from './telematics.service';

describe('AETR / EC 561-2006 Tachograph Compliance Engine Tests', () => {
  describe('Continuous Driving Limits (4.5h / 270 min)', () => {
    test('returns status "ok" when well below continuous limit', () => {
      const result = aetrFor(180, 300, 1800); // 3h continuous
      assert.equal(result.status, 'ok');
      assert.equal(result.continuous_drive_min, 180);
      assert.equal(result.remaining_continuous_min, 90);
      assert.equal(result.next_rest, 'break_45min');
    });

    test('returns status "warning" when within 30 min of continuous limit', () => {
      const result = aetrFor(250, 300, 1800); // 20m remaining (< 30m window)
      assert.equal(result.status, 'warning');
      assert.equal(result.remaining_continuous_min, 20);
      assert.equal(result.next_rest, 'break_45min');
    });

    test('returns status "violation" when continuous limit is exceeded', () => {
      const result = aetrFor(275, 300, 1800); // 5 min over limit
      assert.equal(result.status, 'violation');
      assert.equal(result.remaining_continuous_min, 0);
    });

    test('boundary: exactly at continuous limit (270 min) is warning with 0 remaining', () => {
      const result = aetrFor(270, 300, 1800);
      assert.equal(result.status, 'warning');
      assert.equal(result.remaining_continuous_min, 0);
    });
  });

  describe('Daily Driving Limits (9h / 540 min)', () => {
    test('returns status "ok" when below daily limit and continuous is low', () => {
      const result = aetrFor(60, 450, 2000); // 7.5h daily, 1h continuous
      assert.equal(result.status, 'ok');
      assert.equal(result.remaining_daily_min, 90);
    });

    test('returns status "warning" when within 30 min of daily limit', () => {
      const result = aetrFor(30, 520, 2000); // 20m remaining daily
      assert.equal(result.status, 'warning');
      assert.equal(result.remaining_daily_min, 20);
      assert.equal(result.next_rest, 'daily_rest');
    });

    test('returns status "violation" when daily limit is exceeded', () => {
      const result = aetrFor(60, 545, 2000); // 5 min over daily limit
      assert.equal(result.status, 'violation');
      assert.equal(result.remaining_daily_min, 0);
    });
  });

  describe('Weekly Driving Limits (56h / 3360 min)', () => {
    test('returns status "ok" when weekly limit is respected', () => {
      const result = aetrFor(120, 300, 3200);
      assert.equal(result.status, 'ok');
      assert.equal(result.weekly_drive_min, 3200);
    });

    test('returns status "violation" when weekly limit is exceeded', () => {
      const result = aetrFor(60, 200, 3365); // 5 min over weekly limit
      assert.equal(result.status, 'violation');
    });
  });

  describe('Rest Determination & Clamping', () => {
    test('prefers break_45min when remaining continuous is less than remaining daily', () => {
      const result = aetrFor(200, 250, 1500); // remaining cont: 70, remaining daily: 290
      assert.equal(result.next_rest, 'break_45min');
    });

    test('prefers daily_rest when remaining daily is less than remaining continuous', () => {
      const result = aetrFor(30, 520, 1500); // remaining cont: 240, remaining daily: 20
      assert.equal(result.next_rest, 'daily_rest');
    });

    test('clamps remaining values to zero when exceeded', () => {
      const result = aetrFor(350, 650, 4000);
      assert.equal(result.remaining_continuous_min, 0);
      assert.equal(result.remaining_daily_min, 0);
      assert.equal(result.status, 'violation');
    });
  });

  describe('Constant Value Guarantees', () => {
    test('constants match EC 561-2006 EU transport regulations', () => {
      assert.equal(CONTINUOUS_LIMIT, 270); // 4.5 hours
      assert.equal(DAILY_LIMIT, 540);      // 9.0 hours
      assert.equal(WEEKLY_LIMIT, 3360);    // 56.0 hours
      assert.equal(WARNING_WINDOW, 30);    // 30 minutes
    });
  });
});
