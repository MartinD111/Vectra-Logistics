import {
  FleetAvailability, FleetDtcSeverity, FleetEvidenceProvenance, FleetOverviewEvidence,
  FleetOverviewHealth, FleetOverviewVehicleRow, FleetServiceState,
} from './fleet.types';

const FRESH_MS = 30 * 60 * 1000;

function unavailable(reason: string): FleetOverviewEvidence {
  return { provenance: 'unavailable', observed_at: null, reason };
}

export function normalizeTelemetryProvenance(
  marker: string | null,
  observedAt: Date | null,
  now = Date.now(),
): FleetOverviewEvidence {
  if (marker === 'demo') return { provenance: 'demo', observed_at: observedAt?.toISOString() ?? null, reason: 'Demo telemetry is not operational evidence' };
  if (!observedAt) return marker === null ? { provenance: 'empty', observed_at: null, reason: 'No persisted telemetry reading' } : unavailable('Telemetry source timestamp is missing');
  if (marker !== 'verified_live') return unavailable('Telemetry provenance is not verified live');
  if (!Number.isFinite(observedAt.getTime())) return unavailable('Telemetry source timestamp is invalid');
  if (observedAt.getTime() > now) return unavailable('Telemetry source timestamp is in the future');
  if (now - observedAt.getTime() > FRESH_MS) return { provenance: 'stale', observed_at: observedAt.toISOString(), reason: 'Verified telemetry is stale' };
  return { provenance: 'live', observed_at: observedAt.toISOString(), reason: null };
}

export function normalizeDiagnostics(raw: unknown, telemetry: FleetOverviewEvidence): FleetOverviewEvidence & { active_dtcs: Array<{ code: string; severity: FleetDtcSeverity }> } {
  if (telemetry.provenance !== 'live') return { ...unavailable(telemetry.reason ?? 'Live telemetry is required for diagnostics'), active_dtcs: [] };
  if (!Array.isArray(raw)) return { ...unavailable('Diagnostic payload is malformed'), active_dtcs: [] };
  const active: Array<{ code: string; severity: FleetDtcSeverity }> = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') return { ...unavailable('Diagnostic payload is malformed'), active_dtcs: [] };
    const row = item as Record<string, unknown>;
    if (row.active !== true) {
      if (row.active === false || row.status === 'resolved' || row.status === 'cleared') continue;
      return { ...unavailable('Diagnostic state is unknown'), active_dtcs: [] };
    }
    const code = typeof row.code === 'string' ? row.code.trim() : '';
    const severity = row.severity;
    if (!code || (severity !== 'critical' && severity !== 'warning' && severity !== 'info')) return { ...unavailable('Diagnostic code or severity is unsupported'), active_dtcs: [] };
    active.push({ code, severity });
  }
  return { ...telemetry, active_dtcs: active };
}

export function normalizeMaintenance(row: FleetOverviewVehicleRow, telemetry: FleetOverviewEvidence): FleetOverviewEvidence & { state: FleetServiceState | null } {
  if (telemetry.provenance !== 'live') return { ...unavailable(telemetry.reason ?? 'Live telemetry is required for maintenance'), state: null };
  if (row.maintenance_status !== 'upcoming' && row.maintenance_status !== 'due' && row.maintenance_status !== 'overdue') return { ...unavailable('Maintenance state is unavailable or unsupported'), state: null };
  if (row.telemetry_odometer_km === null || row.maintenance_target_odometer_km === null
    || !Number.isFinite(Number(row.telemetry_odometer_km)) || !Number.isFinite(Number(row.maintenance_target_odometer_km))) {
    return { ...unavailable('Maintenance odometer values are not comparable'), state: null };
  }
  return { ...telemetry, state: row.maintenance_status };
}

export function deriveVehicleHealth(
  telemetry: FleetOverviewEvidence,
  diagnostics: ReturnType<typeof normalizeDiagnostics>,
  maintenance: ReturnType<typeof normalizeMaintenance>,
): FleetOverviewHealth {
  if (telemetry.provenance !== 'live') return { state: 'unavailable', percent: null, reason: telemetry.reason ?? 'Verified live telemetry is required', inputs: { active_dtcs: [], service_state: null } };
  if (diagnostics.provenance === 'unavailable') return { state: 'unavailable', percent: null, reason: diagnostics.reason ?? 'Diagnostics are unavailable', inputs: { active_dtcs: [], service_state: null } };
  if (maintenance.provenance === 'unavailable') return { state: 'unavailable', percent: null, reason: maintenance.reason ?? 'Maintenance evidence is unavailable', inputs: { active_dtcs: diagnostics.active_dtcs, service_state: null } };
  let percent = 100;
  for (const dtc of diagnostics.active_dtcs) percent -= dtc.severity === 'critical' ? 40 : dtc.severity === 'warning' ? 15 : 5;
  if (maintenance.state === 'overdue') percent -= 25;
  if (maintenance.state === 'due') percent -= 10;
  percent = Math.max(0, Math.min(100, percent));
  return { state: 'available', percent, reason: 'Fresh verified telemetry, active diagnostics, and comparable maintenance evidence', inputs: { active_dtcs: diagnostics.active_dtcs, service_state: maintenance.state } };
}

export function unavailableDriverEvidence(reason = 'No verified persisted driver evidence source is available'): FleetOverviewEvidence & { value: null } {
  return { ...unavailable(reason), value: null };
}

export { FRESH_MS };
