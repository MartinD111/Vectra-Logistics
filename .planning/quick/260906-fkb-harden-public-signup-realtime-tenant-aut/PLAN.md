---
type: quick
id: 260906-fkb
status: planned
created: 2026-09-06
---

# Public authentication and realtime tenant isolation

GSD Quick initialized with `gsd-sdk query init.quick`. This agent acts as the bounded planner and executor within the parent GSD run. Shared checkout: parent coordinates commits and STATE updates; no branch switches or child commits.

## Task 1: Validate public signup before database work

Restrict self-service account creation to carrier/shipper inputs; validate email, names, company and password on the server. Preserve company-owner admin assignment and on-prem signup closure. Handle connection failures and duplicate registrations without leaking internals. Add mocked cloud signup regressions and keep the existing on-prem gate test.

## Task 2: Authorize realtime subscriptions

Require a valid user session at socket connection, verify canonical identity, reject malformed/expired sessions, and authorize room ownership. Company/user rooms belong to the authenticated identity; shipment and capacity rooms require owner-company or booking access; chats require participation and a tenant-authorized subject. Keep authorized joins and reconnects functional. Add tests for anonymous, cross-tenant, denied/error, authorized and expiration paths.

## Task 3: Return safe gate authentication errors

Wrap async ANPR/OCR route handlers with the standard Express async error wrapper. Verify invalid/missing gate tokens produce a structured authentication failure without invoking yard writes, and valid scoped requests retain behavior. Record unresolved Delivery/auth audit issues in SUMMARY.

## Verification

Run focused Node/TypeScript regression tests and API type checking. Use mocks and local HTTP/socket servers only, with no production data or external message delivery. Parent integrates these checks with the platform baseline.
