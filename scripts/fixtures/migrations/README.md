# Legacy migration fixture

`021_tendering_edi_correlation.sql` is the historical SQL from
`246b1fb^:database/migrations/021_tendering_edi_correlation.sql`, renamed to
`087_tendering_edi_correlation.sql` by commit `246b1fb`. Keep this fixture frozen;
it must not follow edits to the current migration. It contains no user data.

The regression reconstructs a baseline from current base/extensions and release
migrations through 086, then executes this historical SQL and records its old
filename. Two synthetic tenants exercise credit balances, page configurations,
workspace presets and tender/EDI correlations. This models the filename-ledger
compatibility case; it is not a captured production database or proof that all
historical releases, production data or backup restores work.

Current and retired connector rows also contain opaque synthetic credential
strings, so the bootstrap replay regression proves those values stay unchanged.
