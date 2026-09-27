import { spawn, ChildProcess } from 'node:child_process';
import path from 'node:path';
import fs from 'node:fs';
import axios from 'axios';

function findMatchingEngineDir(): string {
  let curr = __dirname;
  for (let i = 0; i < 5; i++) {
    const candidate = path.join(curr, 'services', 'matching-engine');
    if (fs.existsSync(candidate)) return candidate;
    curr = path.dirname(curr);
  }
  return path.resolve(process.cwd(), 'services', 'matching-engine');
}

interface BenchmarkPoint {
  lat: number;
  lng: number;
}

interface BenchmarkStop {
  id: string;
  sequence_index: number;
  stop_type: 'pickup' | 'delivery' | 'relay';
  lat: number;
  lng: number;
  location_name: string;
}

interface BenchmarkRoute {
  id: string;
  label: string;
  origin: BenchmarkPoint;
  destination: BenchmarkPoint;
  spare_kg: number;
  spare_pallets: number;
  spare_volume_m3: number;
  stops: BenchmarkStop[];
  equipment_type: string;
  current_temp_regime: string;
  adr_certified: boolean;
  is_food_grade: boolean;
}

interface BenchmarkPartial {
  id: string;
  label: string;
  weight_kg: number;
  pallets: number;
  volume_m3: number;
  rate_eur: number;
  pickup: BenchmarkPoint;
  dropoff: BenchmarkPoint;
  temp_regime: string;
  adr_class: string;
  is_food_grade: boolean;
}

// Major Central European freight corridor cities
const CORRIDOR_CITIES: Array<{ name: string; lat: number; lng: number }> = [
  { name: 'Ljubljana', lat: 46.0569, lng: 14.5058 },
  { name: 'Munich', lat: 48.1351, lng: 11.5820 },
  { name: 'Vienna', lat: 48.2082, lng: 16.3738 },
  { name: 'Milan', lat: 45.4642, lng: 9.1900 },
  { name: 'Frankfurt', lat: 50.1109, lng: 8.6821 },
  { name: 'Graz', lat: 47.0707, lng: 15.4395 },
  { name: 'Zagreb', lat: 45.8150, lng: 15.9819 },
  { name: 'Budapest', lat: 47.4979, lng: 19.0402 },
  { name: 'Prague', lat: 50.0755, lng: 14.4378 },
  { name: 'Salzburg', lat: 47.8095, lng: 13.0550 },
  { name: 'Nuremberg', lat: 49.4521, lng: 11.0767 },
  { name: 'Stuttgart', lat: 48.7758, lng: 9.1829 },
  { name: 'Bratislava', lat: 48.1486, lng: 17.1077 },
  { name: 'Venice', lat: 45.4408, lng: 12.3155 },
  { name: 'Bologna', lat: 44.4949, lng: 11.3426 },
];

function generateMockData(shipmentCount = 50, routeCount = 10) {
  const routes: BenchmarkRoute[] = [];
  const partials: BenchmarkPartial[] = [];

  for (let i = 0; i < routeCount; i++) {
    const orig = CORRIDOR_CITIES[i % CORRIDOR_CITIES.length];
    const dest = CORRIDOR_CITIES[(i + 4) % CORRIDOR_CITIES.length];
    routes.push({
      id: `route-bench-${i + 1}`,
      label: `Route ${orig.name} -> ${dest.name} (#${i + 1})`,
      origin: { lat: orig.lat, lng: orig.lng },
      destination: { lat: dest.lat, lng: dest.lng },
      spare_kg: 12000 + (i % 5) * 1500,
      spare_pallets: 16 + (i % 6) * 2,
      spare_volume_m3: 45.0 + (i % 5) * 5,
      stops: [
        {
          id: `stop-${i}-1`,
          sequence_index: 1,
          stop_type: 'pickup',
          lat: orig.lat,
          lng: orig.lng,
          location_name: orig.name,
        },
        {
          id: `stop-${i}-2`,
          sequence_index: 2,
          stop_type: 'delivery',
          lat: dest.lat,
          lng: dest.lng,
          location_name: dest.name,
        },
      ],
      equipment_type: 'ambient_curtainsider',
      current_temp_regime: 'ambient',
      adr_certified: false,
      is_food_grade: false,
    });
  }

  for (let j = 0; j < shipmentCount; j++) {
    const orig = CORRIDOR_CITIES[(j * 2) % CORRIDOR_CITIES.length];
    const dest = CORRIDOR_CITIES[(j * 3 + 1) % CORRIDOR_CITIES.length];
    const weight = 1000 + (j % 8) * 500;
    partials.push({
      id: `partial-bench-${j + 1}`,
      label: `Partial ${orig.name} to ${dest.name} (${weight}kg)`,
      weight_kg: weight,
      pallets: 2 + (j % 5),
      volume_m3: 6.0 + (j % 6) * 2.0,
      rate_eur: 300 + (j % 10) * 80,
      pickup: { lat: orig.lat, lng: orig.lng },
      dropoff: { lat: dest.lat, lng: dest.lng },
      temp_regime: 'ambient',
      adr_class: 'none',
      is_food_grade: false,
    });
  }

  return { routes, partials };
}

async function ensureMatchingEngineRunning(targetPort = 8098): Promise<{
  engineUrl: string;
  proc: ChildProcess | null;
}> {
  const existingUrl = process.env.MATCHING_ENGINE_URL;
  if (existingUrl) {
    try {
      const res = await axios.get(`${existingUrl}/ping`, { timeout: 1000 });
      if (res.data?.status === 'OK') {
        return { engineUrl: existingUrl, proc: null };
      }
    } catch {
      // Try local fallback
    }
  }

  const engineDir = findMatchingEngineDir();
  console.log(`Starting local Python matching-engine microservice on port ${targetPort} from ${engineDir}...`);
  const proc = spawn('python', [
    '-m',
    'uvicorn',
    'main:app',
    '--app-dir',
    engineDir,
    '--port',
    String(targetPort),
    '--host',
    '127.0.0.1',
  ], {
    stdio: 'inherit',
    detached: false,
  });

  const engineUrl = `http://127.0.0.1:${targetPort}`;

  // Poll until healthy
  const maxRetries = 20;
  for (let i = 0; i < maxRetries; i++) {
    await new Promise((resolve) => setTimeout(resolve, 300));
    try {
      const res = await axios.get(`${engineUrl}/ping`, { timeout: 500 });
      if (res.data?.status === 'OK') {
        console.log(`Matching Engine ready at ${engineUrl}`);
        return { engineUrl, proc };
      }
    } catch {
      // Retrying
    }
  }

  proc.kill();
  throw new Error(`Failed to start matching engine on port ${targetPort}`);
}

async function runBenchmark() {
  console.log('===============================================================');
  console.log('  VECTRA LTL MATCHING ENGINE PERFORMANCE BENCHMARK (PHASE 78)');
  console.log('===============================================================');

  let engineProc: ChildProcess | null = null;
  try {
    const { engineUrl, proc } = await ensureMatchingEngineRunning(8098);
    engineProc = proc;

    const SHIPMENT_COUNT = 50;
    const ROUTE_COUNT = 10;
    const LATENCY_BUDGET_MS = 1500; // Requirement: < 1.5s for 50 shipments

    console.log(`Generating dataset: ${SHIPMENT_COUNT} unassigned shipments, ${ROUTE_COUNT} active routes...`);
    const { routes, partials } = generateMockData(SHIPMENT_COUNT, ROUTE_COUNT);

    // Warm-up run
    console.log('Executing engine warm-up request...');
    await axios.post(`${engineUrl}/ltl-match`, {
      routes: routes.slice(0, 2),
      partials: partials.slice(0, 5),
    });

    console.log('\n--- Test 1: Multi-Stop Detour Matching (/ltl-match) ---');
    const startMatch = performance.now();
    const matchRes = await axios.post(`${engineUrl}/ltl-match`, {
      routes,
      partials,
      max_detour_pct: 30,
      cost_per_km: 1.2,
    });
    const matchElapsed = performance.now() - startMatch;
    const suggestions = matchRes.data?.suggestions || [];

    console.log(`Evaluated: ${partials.length} shipments against ${routes.length} routes`);
    console.log(`Found: ${suggestions.length} profitable detour suggestions`);
    console.log(`Latency: ${matchElapsed.toFixed(2)} ms`);

    console.log('\n--- Test 2: Multi-Shipment Freight Bundling (/ltl-bundle) ---');
    const startBundle = performance.now();
    const bundleRes = await axios.post(`${engineUrl}/ltl-bundle`, {
      partials,
      max_detour_pct: 30,
      max_shipments_per_bundle: 5,
    });
    const bundleElapsed = performance.now() - startBundle;
    const bundles = bundleRes.data?.bundles || [];

    console.log(`Evaluated: ${partials.length} shipments`);
    console.log(`Generated: ${bundles.length} multi-shipment bundles`);
    console.log(`Latency: ${bundleElapsed.toFixed(2)} ms`);

    console.log('\n===============================================================');
    console.log('  BENCHMARK VERIFICATION RESULTS');
    console.log('===============================================================');
    console.log(`- Detour Match Latency:  ${matchElapsed.toFixed(2)} ms (Budget: < ${LATENCY_BUDGET_MS} ms)`);
    console.log(`- Freight Bundle Latency: ${bundleElapsed.toFixed(2)} ms (Budget: < ${LATENCY_BUDGET_MS} ms)`);

    const matchPassed = matchElapsed < LATENCY_BUDGET_MS;
    const bundlePassed = bundleElapsed < LATENCY_BUDGET_MS;

    if (matchPassed && bundlePassed) {
      console.log('\n>>> STATUS: PASS [Algorithm satisfies all latency requirements] <<<\n');
      process.exit(0);
    } else {
      console.error('\n>>> STATUS: FAIL [Engine exceeded latency budget of 1500ms] <<<\n');
      process.exit(1);
    }
  } catch (err: any) {
    console.error('Benchmark execution failed:', err?.message || err);
    process.exit(1);
  } finally {
    if (engineProc) {
      engineProc.kill();
    }
  }
}

runBenchmark();
