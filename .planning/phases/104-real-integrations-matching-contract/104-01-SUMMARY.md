---
phase: 104
plan: 01
status: complete
completed: 2026-11-05
requirements: [MVP-SPOT-01]
---

# Auditable SPOT cost contract

Extended the existing pure fleet calculator with finite, bounded distance, driver
day and named cost overrides, preserving default requests and the existing
margin_pct cost-markup contract. Blank/unknown/ambiguous routes and unknown keys
fail with 400 semantics. No business write, external provider, database migration
or authorization/credit policy changed.

Returned distance/rates explain the calculation; rounded components sum exactly
to break-even. Reused installed decimal.js for half-up cent arithmetic, including
the 1.005 → 1.01 regression. Selling price, profit and effective selling-price
margin are explicit. User/model sources, calculation timestamp, budgeting model
and unknown reference-price verification date are returned; no current tariff,
market price, actual routing or driving-compliance claim.

Validation: 28/28 focused API tests, zero failures/skips; API production build
passes. Independent 1,000km example: €450 fuel + €200 tolls + €500 driver + €100
overhead = €1,250; 20% markup gives €1,500, €250 profit, 16.67% selling-price margin.
Zero overrides, fractional inputs, decimal rounding, day boundary and negative
schema cases are covered. Full Phase 104 and actual operator acceptance remain open.
