# Quick 261022-w59: Recover from invalid AI workflow JSON

## Goal
Prevent truncated or malformed planning responses from stopping the Mini Program conversation with a raw JSON syntax error, including the user's detailed DVH brief.

## Tasks
1. Normalize planning parse errors, increase response capacity, and regenerate invalid planning output once using the original requirements and contract.
2. Preserve cancellation, immutable draft review, bounded requests, and explicit unsupported capabilities. Do not infer missing JSON locally.
3. Check targeted workflow regressions and the production build, restart localhost, and exercise the reported brief in the browser without saving a generated program.

## Completion
Malformed planning output recovers once or reports a useful failure, cancellation prevents late results, and the live interface handles the DVH brief without exposing an unterminated JSON error.
