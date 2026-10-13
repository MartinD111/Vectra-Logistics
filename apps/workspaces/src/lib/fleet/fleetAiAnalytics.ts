import type { AiCompleteRequest, AiCompletion, AiConfigPublic } from '../api/ai.api';
import type { TelematicsSnapshot } from '../api/fleet.api';

export interface AiChartResponse {
  summary: string;
  insights: string[];
  chartType: 'bar' | 'line' | 'pie';
  title: string;
  xAxisKey?: string;
  dataKeys: Array<{ key: string; label: string; color?: string }>;
  data: Array<Record<string, unknown>>;
}

export type FleetAnalyticsState = 'loading' | 'error' | 'unavailable' | 'demo' | 'empty' | 'live';

const SYSTEM_PROMPT = `You are a fleet operations analyst. Use only the supplied current vehicle snapshot.
Do not invent drivers, events, faults, historical trends, diagnoses, causes, savings, or values.
If the snapshot does not contain enough information to answer, say so in the summary and insights.
Return strict JSON with this shape:
{"summary":"...","insights":["..."],"chartType":"bar|line|pie","title":"...","xAxisKey":"...","dataKeys":[{"key":"...","label":"...","color":"#hex"}],"data":[{}]}`;

export function getFleetAnalyticsState(
  isLoading: boolean,
  isError: boolean,
  snapshot?: { demo: boolean; vehicles: readonly unknown[] } | null,
): FleetAnalyticsState {
  if (isLoading) return 'loading';
  if (isError) return 'error';
  if (!snapshot) return 'unavailable';
  if (snapshot.demo) return 'demo';
  return snapshot.vehicles.length > 0 ? 'live' : 'empty';
}

export function isAiConfigured(config?: AiConfigPublic | null): boolean {
  if (!config) return false;
  return config.provider === 'local' ? Boolean(config.localEndpoint) : config.hasApiKey;
}

export function parseAiChartResponse(text: string): AiChartResponse {
  const match = text.trim().match(/\{[\s\S]*\}/);
  if (!match) throw new Error('AI returned an unreadable chart response. Try again.');

  let value: unknown;
  try {
    value = JSON.parse(match[0]);
  } catch {
    throw new Error('AI returned an unreadable chart response. Try again.');
  }

  if (!value || typeof value !== 'object') {
    throw new Error('AI returned an incomplete chart response. Try again.');
  }

  const result = value as Partial<AiChartResponse>;
  const validChartType = result.chartType === 'bar' || result.chartType === 'line' || result.chartType === 'pie';
  const validDataKeys = Array.isArray(result.dataKeys) && result.dataKeys.length > 0 && result.dataKeys.every(
    (entry) => entry && typeof entry.key === 'string' && typeof entry.label === 'string',
  );
  const validData = Array.isArray(result.data) && result.data.every(
    (entry) => entry && typeof entry === 'object' && !Array.isArray(entry),
  );

  if (
    typeof result.summary !== 'string' || !Array.isArray(result.insights) ||
    !result.insights.every((insight) => typeof insight === 'string') ||
    !validChartType || typeof result.title !== 'string' || !validDataKeys || !validData
  ) {
    throw new Error('AI returned an incomplete chart response. Try again.');
  }

  return result as AiChartResponse;
}

export async function runFleetAiAnalysis(
  query: string,
  snapshot: TelematicsSnapshot,
  complete: (request: AiCompleteRequest) => Promise<AiCompletion>,
): Promise<AiChartResponse> {
  if (snapshot.demo) {
    throw new Error('Fleet analysis is paused because only generated demo telemetry is available.');
  }
  if (snapshot.vehicles.length === 0) {
    throw new Error('No live vehicle readings are available to analyze.');
  }

  const response = await complete({
    prompt: `Dispatcher question: ${query}\n\nCurrent vehicle readings (${snapshot.vehicles.length}):\n${JSON.stringify(snapshot.vehicles.slice(0, 50))}`,
    system: SYSTEM_PROMPT,
    json: true,
    maxTokens: 1000,
  });

  return parseAiChartResponse(response.text);
}
