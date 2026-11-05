# Implementation reconciliation

Existing server calculator uses Haversine ×1.27, 68 km/h, 9 planning hours/day,
country endpoint average fuel/toll tables, equipment consumption, €250/day and
€0.11/km overhead. These are unverified model assumptions, not live price feeds,
actual road routing, verified transit-country tolls or driver compliance evidence.
No additional provider/library is needed. This slice makes no current tariff claim.

Confirmed gaps: whitespace route values pass initial schema validation; prefix
matching picks the first ambiguous city; users cannot replace reference costs;
returned rounded distance/rates do not exactly explain the unrounded calculation;
`margin_pct` multiplies cost (markup), while UI calls it margin; changing inputs
leaves previous result visible; labels lack input associations; cost inputs and
model source/age are missing. No existing focused calculator tests were found.

Extend the current pure calculation and additive API contracts. Keep old request
fields and response fields, add explicit input/output provenance and achieved
selling-price margin. Avoid caching a mutation result under unrelated form input.
Validate at the API regardless of browser validation. Test independent arithmetic,
range/zero handling, ambiguous city names and a rounded-day boundary. UI tests
must exercise input/change/submit/error/late-result behavior, not source strings.

No financial policy, live market data, legal driving-time claims or new package
selection is needed. Existing Zod, React Query and React APIs are already used.
