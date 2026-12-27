# Quick Task Context: Mini Program AI chat and attachments

**Date:** 2026-10-22

## User intent

- Make the program AI interface simpler and more like a chat.
- Guide each request through Discuss, Plan, then Execute.
- Let users attach Excel, CSV, and PDF files as context.
- Fix the visible invalid `accept` proposal error for `file-input` blocks.

## Decisions

- Discuss and Plan are conversational AI steps; Execute generates a constrained declarative proposal using the existing `aiPatch` contract.
- Keep proposed changes reviewable and require explicit user action before applying them to the draft. Do not auto-run, save, or publish a program.
- Parse supported files in the browser, show attached file names, and include extracted text only when a chat/AI action is submitted. Do not persist original files or their text in program configuration.
- Reuse `xlsx` for Excel and CSV. Use PDF.js for text extraction from PDFs. Bound extracted text to keep prompts manageable and report unsupported, scanned, invalid, or oversized files clearly.
- Keep the visible interface focused on the current phase, conversation, composer, attachment chips, and next action; move provider/privacy implementation details out of the primary flow.
- Constrain generated `file-input.accept` to the supported array shape and values (`xlsx`, `csv`, `zip`).

## Existing contracts

- `MiniProgramBuilderView` owns the authoritative draft, revision, save, history, and apply lifecycle.
- `AiGeneratePanel` and `aiPatch` own proposal validation, stale protection, selective apply, and reject behavior.
- AI cannot author JavaScript/plugins, silently mutate, run, save, or publish a program.

## Deferred

- OCR for scanned PDFs, arbitrary file formats, multi-turn chat persistence across reloads, and autonomous execution are out of scope.
