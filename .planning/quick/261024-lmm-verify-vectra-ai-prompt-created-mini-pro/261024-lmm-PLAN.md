---
id: 261024-lmm
status: complete
---

# Live prompt-created Mini Program acceptance

User clarified that Vectra AI must create the example program from a prompt, then authorized trying it and continuing the live test. This workflow records browser evidence; the program definition must come from the real Vectra AI UI, without manually injecting configuration or implementing a Toyota-specific program.

1. Sign in through the normal UI (user completed login), create a separate synthetic program and submit a natural-language request through Vectra AI. Inspect the returned proposal before acceptance.
2. Check that the running frontend exposes current generic capabilities. Resolve stale local development output with a frontend restart and repeat the same bounded prompt.
3. Accept the AI-generated proposal, enter synthetic tabular fixtures, check order/values/nonmatches and duplicate-key blocking, download basic XLSX, save and reopen the program definition, then verify the saved player with the same fixtures.
4. Ask the real AI to disclose remaining unsupported Toyota features without modifying the saved program. Record limits and evidence without closing broader 97.8/97.10 or production UAT.
