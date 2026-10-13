---
id: 261006-erv
status: complete
workstream: workspace-notion-ai-rework
---

# Modernize the Vectra Workspaces UI

## Goal

Make the signed-in Workspaces app feel like a contemporary, calm logistics workspace with the focus and direct manipulation of Notion. Apply the visual system to the shared shell, navigation, mini-program editor, project canvas and dashboard without changing business behavior or stored schemas.

## Decisions

- Keep the existing React, Tailwind and lucide stack and the current Inter font.
- Use a quiet cool-neutral workspace surface, crisp white documents, restrained forest-green actions and readable logistics status colors.
- Make the global header compact regardless of how many projects and folders exist; desktop workspace hierarchy lives in the sidebar, with a navigable drawer on mobile.
- Separate Programs and Automations navigation and give each its own route.
- Preserve all existing uncommitted work and data; avoid broad mechanical rewrites.

## Tasks

1. Restyle the shared Workspaces shell, header, sidebar and small-screen navigation. Remove duplicate Programs/Automations entries and noisy future badges.
2. Apply the same document-first visual language to the mini-program editor and project-page canvas, including calm block rows, inline settings and responsive controls.
3. Align the dashboard and common workspace surfaces with the new hierarchy and color/type/spacing tokens; review the live page in the browser.

## Verification

- Inspect the live Workspaces program editor and dashboard at desktop size; review authored responsive rules. A narrow-viewport browser capture remains unverified.
- Confirm the desktop header no longer expands with project count, sidebar routes are distinct, and mobile navigation remains available.
- Do not claim full milestone completion; Phase 5's broader accessibility and cross-device audit remains separate unless explicitly completed.
