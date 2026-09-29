---
wave: 1
depends_on: []
files_modified:
  - apps/api/src/domains/fleet/telematics.types.ts
  - apps/api/src/domains/fleet/telematics.service.ts
  - apps/api/src/domains/fleet/dispatcher.controller.ts
  - apps/api/src/domains/fleet/fleet.routes.ts
  - apps/api/src/domains/fleet/telematics-ingress.service.ts
  - apps/workspaces/src/lib/api/fleet.api.ts
autonomous: true
---

# 01-BACKEND-CANBUS-TRIGGERS-AND-DATA-PLAN

## Task 1: Add Telematics Query Endpoints & Aggregation Services (PROG-01 & TELE-04 Backend)
Expose dedicated telematics historical, safety, and diagnostic query endpoints for Mini Program blocks and the Command Center.

<read_first>
- `apps/api/src/domains/fleet/telematics.types.ts`
- `apps/api/src/domains/fleet/telematics.service.ts`
- `apps/api/src/domains/fleet/dispatcher.controller.ts`
- `apps/api/src/domains/fleet/fleet.routes.ts`
- `apps/workspaces/src/lib/api/fleet.api.ts`
- `.planning/phases/92-mini-program-integration-command-center/92-CONTEXT.md`
</read_first>

<action>
1. In `apps/api/src/domains/fleet/telematics.types.ts`:
   - Add interfaces:
     ```typescript
     export interface FuelAndIdleStat {
       vehicle_id: string;
       plate: string;
       driver_name: string;
       total_distance_km: number;
       fuel_consumed_liters: number;
       idle_duration_min: number;
       avg_consumption_l_100km: number;
     }

     export interface DriverSafetyScorecard {
       driver_id: string;
       driver_name: string;
       safety_score: number; // 0 - 100
       harsh_braking_count: number;
       rapid_accel_count: number;
       speeding_duration_min: number;
       tier: 'emerald' | 'blue' | 'amber' | 'red';
     }

     export interface DtcFaultRecord {
       id: string;
       vehicle_id: string;
       plate: string;
       spn: number;
       fmi: number;
       code: string;
       description: string;
       severity: 'critical' | 'warning' | 'info';
       occurred_at: string;
     }
     ```
2. In `apps/api/src/domains/fleet/telematics.service.ts`:
   - Implement `getFuelAndIdleStats(companyId: string, range?: string): Promise<FuelAndIdleStat[]>`:
     - Queries `telemetry_readings` aggregate or generates high-fidelity statistics for active vehicles in the company.
   - Implement `getSafetyLeaderboard(companyId: string, range?: string): Promise<DriverSafetyScorecard[]>`:
     - Aggregates safety events (`harsh_braking`, `rapid_accel`, speeding) per driver, computes weighted safety score, and assigns tier.
   - Implement `getDtcFaultLog(companyId: string, range?: string): Promise<DtcFaultRecord[]>`:
     - Returns active and recent Diagnostic Trouble Codes with SPN/FMI descriptions and severity.
3. In `apps/api/src/domains/fleet/dispatcher.controller.ts`:
   - Add handlers:
     - `getFuelAndIdleStatsHandler`: calls `telematicsService.getFuelAndIdleStats(companyId, req.query.range as string)`.
     - `getSafetyLeaderboardHandler`: calls `telematicsService.getSafetyLeaderboard(companyId, req.query.range as string)`.
     - `getDtcFaultLogHandler`: calls `telematicsService.getDtcFaultLog(companyId, req.query.range as string)`.
4. In `apps/api/src/domains/fleet/fleet.routes.ts`:
   - Register routes under authenticated dispatcher/carrier access:
     - `GET /telematics/fuel-idle` -> `getFuelAndIdleStatsHandler`
     - `GET /telematics/safety-leaderboard` -> `getSafetyLeaderboardHandler`
     - `GET /telematics/dtc-faults` -> `getDtcFaultLogHandler`
5. In `apps/workspaces/src/lib/api/fleet.api.ts`:
   - Export typed methods in `fleetApi`:
     - `getFuelAndIdleStats: (range?: string) => apiFetch<FuelAndIdleStat[]>(`${BASE}/telematics/fuel-idle${range ? `?range=${range}` : ''}`)`
     - `getSafetyLeaderboard: (range?: string) => apiFetch<DriverSafetyScorecard[]>(`${BASE}/telematics/safety-leaderboard${range ? `?range=${range}` : ''}`)`
     - `getDtcFaultLog: (range?: string) => apiFetch<DtcFaultRecord[]>(`${BASE}/telematics/dtc-faults${range ? `?range=${range}` : ''}`)`
</action>

## Task 2: Implement CAN-Bus Mini Program Trigger Matcher & Headless Execution (PROG-02)
Detect telematics events (severe DTCs, geofence entries, tachograph violations, idle alerts) and trigger automated Mini Program runs.

<read_first>
- `apps/api/src/domains/fleet/telematics-ingress.service.ts`
- `apps/api/src/domains/projects/dto/create-program-run.dto.ts`
- `apps/api/src/core/realtime/bus.ts`
- `.planning/phases/92-mini-program-integration-command-center/92-CONTEXT.md`
</read_first>

<action>
1. In `apps/api/src/domains/fleet/telematics-ingress.service.ts`:
   - Add method `evaluateMiniProgramTriggers(companyId: string, eventType: string, payload: Record<string, unknown>): Promise<number>`:
     - Query active Mini Programs for the company with JSONB triggers:
       `SELECT id, name, config FROM programs WHERE company_id = $1 AND status = 'active'`
     - Filter programs whose `config.triggers` array includes an entry matching `eventType` (or wildcard `telematics.*`):
       - For `telematics.dtc.critical`: match if trigger type is `telematics.dtc.critical`.
       - For `telematics.geofence.entered`: match if trigger type is `telematics.geofence.entered`.
       - For `telematics.tachograph.card_missing`: match if trigger type is `telematics.tachograph.card_missing`.
       - For `telematics.aetr.violation`: match if trigger type is `telematics.aetr.violation`.
       - For `telematics.idle.alert`: match if trigger type is `telematics.idle.alert`.
     - For each matched program:
       - Prepare dual-injected inputs:
         - `vars`: `{ plate: payload.licensePlate || payload.plate, driver_name: payload.driverName, dtc_code: payload.dtcCode, severity: payload.severity, location: payload.location, timestamp: new Date().toISOString(), trigger_event: eventType }`.
         - `dataset`: `[{ ...payload, triggered_at: new Date().toISOString() }]` (1-row starting table).
       - Insert a `program_runs` record:
         - `program_id`: program.id
         - `status`: `'completed'` (or `'running'`)
         - `input_data`: `{ vars, dataset, trigger: 'telematics_event', eventType }`
         - `output_data`: `{ result: 'Automated execution triggered by ' + eventType, run_at: new Date().toISOString() }`
       - Emit real-time notification to `company:${companyId}`:
         `emitToRoom('company:' + companyId, 'program.triggered_by_telematics', { programId: program.id, programName: program.name, eventType, plate: payload.licensePlate || payload.plate, runId: run.id })`.
2. Hook `evaluateMiniProgramTriggers` into ingress event emissions:
   - When emitting `telematics.idle.alert`, call `evaluateMiniProgramTriggers(companyId, 'telematics.idle.alert', payload)`.
   - When emitting `telematics.geofence.entered`, call `evaluateMiniProgramTriggers(companyId, 'telematics.geofence.entered', payload)`.
   - When emitting DTC alerts or AETR compliance alerts, invoke `evaluateMiniProgramTriggers` with the corresponding event type and incident details.
</action>
