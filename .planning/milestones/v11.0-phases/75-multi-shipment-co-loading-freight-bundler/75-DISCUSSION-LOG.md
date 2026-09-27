# Phase 75 Discussion Log

## Areas Discussed
- Seed Selection Strategy
- Stop Sequencing Rule
- Bundling Geofence / Detour Tolerance
- Ranking Objective for Output Bundles

## Decisions Made
- **Seed Selection Strategy:** (Recommended) Longest distance first (creates a strong corridor to build around)
- **Stop Sequencing Rule:** (Recommended) Flexible (Pickups & Deliveries can interleave, e.g. P1, P2, D1, P3, D2, D3 as long as capacity isn't exceeded and P is before D)
- **Bundling Geofence / Detour Tolerance:** (Recommended) Dynamic percentage (e.g., max 30% added distance relative to the seed route)
- **Ranking Objective for Output Bundles:** (Recommended) Max total profit margin (Revenue minus calculated detour/operating costs)

## Deferred Ideas
None
