---
id: 261006-nla
status: complete
date: 2026-10-06
---

# Make the CRM add-client dialog compact and clearly labeled

## Goal

Fix the next verified CRM usability issue without changing client data or the create-client behavior.

## Evidence

The browser audit showed the Add client dialog relying on placeholders for Client name, VAT ID, credit limit, and default rate; the country selector only showed its current value. The accessibility tree exposed these as unnamed controls. This makes field purpose unclear to assistive technology and less scannable in a compact form.

## Scope

- Add small visible labels associated with each of the five fields.
- Keep the existing two-column compact layout and current defaults/validation.
- Give the dialog an accessible name and the close icon an accessible label.
- Add a no-write render regression test for the labels and dialog semantics.

## Verification

- Focused AddClientModal test checks all field labels, dialog naming, close-button naming, and that rendering does not create a client.
- Run the focused test, full Workspaces frontend suite, and Workspaces TypeScript check.
- Do not submit the form or create a live workspace client.

## Acceptance checks

- All fields have visible associated labels and useful controls remain compact.
- Dialog and close action have accessible names.
- Existing field defaults and `useCreateClient` payload remain unchanged.
- No live client data is changed during verification.
