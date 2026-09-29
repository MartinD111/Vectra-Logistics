---
status: in_progress
workflow: gsd-quick
---

# Delivery photo confirmation and isolation

1. Validate pending/unexpired token before accepting upload bytes; accept only JPEG/PNG/WebP with verified signatures; use random safe filenames and bounded upload memory. Retain the existing public driver URL contract.
2. Validate shipment ownership when issuing tokens and when marking delivered. Serialize token consumption, document insertion and shipment update in one transaction. Invoice automation errors must not report a completed upload as failed.
3. Add real HTTP/database regressions for wrong tenant, invalid file, invalid/expired/used token, successful delivery and concurrent consumption. Verify API compilation and the existing driver page.

This slice hardens existing POD. The broader requested digital line-item Delivery, signatures, B2B history/export and live discrepancy review remain explicit implementation work, not complete features.
