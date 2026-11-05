# SPOT block UI contract

Applies to the existing project-page calculator only. Reuse current card, input,
button, typography, theme and icon patterns; no new page/shell or design system.
Contract prepared and checked inline with gsd-ui-phase conventions.

- Existing route/equipment fields precede an expandable cost-assumption area.
  Every field has a visible label associated with a unique block-specific ID.
- Optional distance (km), paid driver days, consumption (L/100km), fuel (€/L),
  tolls (€/km), driver (€/day), overhead (€/km); explicit cost markup (%).
- Empty overrides mean illustrative defaults. Never display placeholder values
  as entered user data. State that all costs should use the same VAT basis.
- Results identify the canonical route/equipment, show break-even, suggested
  cost-based selling price, profit and achieved selling-price margin separately.
- Show a cost breakdown, exact calculation assumptions and per-field user/model
  origin. Static reference freshness is unknown; calculation timestamp is not a
  price verification date. Explicitly identify route estimation and absent market
  provider pricing. Do not imply routing or regulatory compliance.
- Pending state disables submission and exposes aria-busy; error uses role=alert
  and keeps inputs. Editing invalidates displayed result, including during a
  request; only a response for the currently submitted input may appear.
- English copy follows existing project-block UI convention. Keep monetary cents
  and explicit units. Use color plus text for estimate/error states.
- Layout uses one column on narrow cards, two on larger cards. At 360px no page
  overflow or hidden action; multiline hints/route names wrap. Native details,
  labels, keyboard focus styles and reduced decorative motion are sufficient.
