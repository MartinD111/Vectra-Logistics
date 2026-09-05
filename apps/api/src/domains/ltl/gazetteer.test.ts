process.env.NODE_ENV = 'test';

import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  EUROPEAN_FREIGHT_HUBS,
  normalizeLocationString,
  resolveLocationCoordinates,
  clearGazetteerCache,
  getGazetteerCacheSize,
} from './gazetteer';

describe('European Logistics Gazetteer', () => {
  beforeEach(() => {
    clearGazetteerCache();
  });

  it('contains at least 30 European freight hubs and ports', () => {
    const hubCount = Object.keys(EUROPEAN_FREIGHT_HUBS).length;
    assert.ok(hubCount >= 30, `Expected at least 30 hubs, found ${hubCount}`);
  });

  it('normalizes location strings by stripping diacritics, punctuation, and extra whitespace', () => {
    assert.equal(normalizeLocationString('München, Deutschland!'), 'munchen deutschland');
    assert.equal(normalizeLocationString('  Ljubljana - BTC  '), 'ljubljana btc');
    assert.equal(normalizeLocationString('Čelje & Novo Mesto'), 'celje novo mesto');
    assert.equal(normalizeLocationString(''), '');
  });

  it('resolves standard European hubs with exact coordinates', async () => {
    const koper = await resolveLocationCoordinates('Koper');
    assert.equal(koper.status, 'resolved');
    assert.equal(koper.source, 'gazetteer');
    assert.equal(koper.lat, 45.548);
    assert.equal(koper.lng, 13.730);

    const ljubljana = await resolveLocationCoordinates('Ljubljana');
    assert.equal(ljubljana.status, 'resolved');
    assert.equal(ljubljana.lat, 46.056);
    assert.equal(ljubljana.lng, 14.505);

    const munich = await resolveLocationCoordinates('Munich');
    assert.equal(munich.status, 'resolved');
    assert.equal(munich.lat, 48.135);
    assert.equal(munich.lng, 11.582);

    const vienna = await resolveLocationCoordinates('Vienna');
    assert.equal(vienna.status, 'resolved');
    assert.equal(vienna.lat, 48.208);
    assert.equal(vienna.lng, 16.373);

    const zagreb = await resolveLocationCoordinates('Zagreb');
    assert.equal(zagreb.status, 'resolved');
    assert.equal(zagreb.lat, 45.815);
    assert.equal(zagreb.lng, 15.981);

    const milan = await resolveLocationCoordinates('Milan');
    assert.equal(milan.status, 'resolved');
    assert.equal(milan.lat, 45.464);
    assert.equal(milan.lng, 9.190);

    const rotterdam = await resolveLocationCoordinates('Rotterdam');
    assert.equal(rotterdam.status, 'resolved');
    assert.equal(rotterdam.lat, 51.924);
    assert.equal(rotterdam.lng, 4.477);
  });

  it('normalizes diacritics and foreign city names to resolve coordinates', async () => {
    const munchen = await resolveLocationCoordinates('München');
    assert.equal(munchen.status, 'resolved');
    assert.equal(munchen.lat, 48.135);
    assert.equal(munchen.lng, 11.582);

    const wien = await resolveLocationCoordinates('Wien');
    assert.equal(wien.status, 'resolved');
    assert.equal(wien.lat, 48.208);
    assert.equal(wien.lng, 16.373);
  });

  it('resolves key port and intermodal aliases to the correct hubs', async () => {
    const portKoper = await resolveLocationCoordinates('Port of Koper');
    assert.equal(portKoper.status, 'resolved');
    assert.equal(portKoper.lat, 45.548);
    assert.equal(portKoper.lng, 13.730);

    const quadrante = await resolveLocationCoordinates('Quadrante Europa');
    assert.equal(quadrante.status, 'resolved');
    assert.equal(quadrante.lat, 45.438);
    assert.equal(quadrante.lng, 10.992);

    const duisport = await resolveLocationCoordinates('Duisport');
    assert.equal(duisport.status, 'resolved');
    assert.equal(duisport.lat, 51.434);
    assert.equal(duisport.lng, 6.762);
  });

  it('returns status unresolved and (0,0) coordinates for unknown addresses', async () => {
    const nowhere = await resolveLocationCoordinates('XyZ999 Nowhere Land');
    assert.equal(nowhere.status, 'unresolved');
    assert.equal(nowhere.lat, 0);
    assert.equal(nowhere.lng, 0);
    assert.equal(nowhere.source, 'none');

    const empty = await resolveLocationCoordinates('   ');
    assert.equal(empty.status, 'unresolved');
    assert.equal(empty.lat, 0);
    assert.equal(empty.lng, 0);
    assert.equal(empty.source, 'empty');
  });

  it('caches resolved results in memory so repeated calls do not re-evaluate', async () => {
    assert.equal(getGazetteerCacheSize(), 0);

    const first = await resolveLocationCoordinates('Koper Terminal');
    assert.equal(first.status, 'resolved');
    assert.equal(getGazetteerCacheSize(), 1);

    const second = await resolveLocationCoordinates('Koper Terminal');
    // Must return the cached object instance
    assert.strictEqual(first, second);
    assert.equal(getGazetteerCacheSize(), 1);
  });
});
