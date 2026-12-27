---
id: 261022-ut3
status: complete
---

# Summary

- Replaced the Mini Program AI's single large prompt panel with a compact Discuss → Plan → Execute chat flow. Execute still creates a validated proposal for inspection and explicit application.
- Added local extraction for Excel (`.xlsx`, `.xls`), CSV, and text-based PDF files. The chat shows file chips, supports removal, caps uploads at 10 MB each and extracted text at 6,000 characters, and explains when text cannot be extracted.
- Added PDF.js (`pdfjs-dist`) for browser-side PDF text extraction; original files remain in the browser.
- Strengthened the generated block instructions and normalized common `file-input.accept` strings/MIME types into the supported `xlsx`/`csv`/`zip` array.
- Kept the project-page AI adapter on its existing one-shot review flow.

## Validation

- Automated tests, type checks, and browser checks were not run.
- Reviewed the changed interaction path and preserved the existing validation/revision/apply boundary in code. Human browser acceptance remains outstanding.
