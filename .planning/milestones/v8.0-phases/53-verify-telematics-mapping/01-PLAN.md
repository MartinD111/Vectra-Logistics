---
phase: "53-verify-telematics-mapping"
plan: "01"
type: "execute"
requirements: ["EXEC-03", "EXEC-04"]
must_haves:
  truths:
    - ".planning/phases/53-verify-telematics-mapping/53-RESEARCH.md"
  artifacts:
    - "apps/workspaces/src/components/maps/LiveTrackingMap.tsx"
    - "apps/workspaces/src/components/maps/LoadMarker.tsx"
    - "apps/workspaces/src/components/maps/LiveTrackingMap.test.ts"
    - "apps/api/src/domains/connectors/webhooks/telematics.webhooks.test.ts"
    - ".planning/phases/53-verify-telematics-mapping/53-VERIFICATION.md"
  key_links: []
---

<plan>
  <objective>Verify real-time map views and automated arrival via Samsara/Geotab webhooks (EXEC-03, EXEC-04), closing verification gaps from Phase 47.</objective>

  <execution_context>
    <environment>Local development</environment>
    <tools_required>Node.js, npm, npx</tools_required>
  </execution_context>

  <context>
    <description>Phase 53 addresses verification gaps from Phase 47, specifically for EXEC-03 and EXEC-04.</description>
  </context>

  <interfaces>
    <interface>
      <name>Map UI</name>
      <description>Frontend React map components for displaying live loads.</description>
    </interface>
    <interface>
      <name>Webhooks</name>
      <description>Backend telematics connector API routes for Samsara and Geotab.</description>
    </interface>
  </interfaces>

  <tasks>
    <task type="auto">
      <id>53-01</id>
      <name>Map Component Coordinate Safeguards</name>
      <description>Update the frontend Map UI components to handle null, undefined, or malformed coordinate objects gracefully without crashing.</description>
      <read_first>
        - apps/workspaces/src/components/maps/LoadMarker.tsx
        - apps/workspaces/src/components/maps/LiveTrackingMap.tsx
      </read_first>
      <action>
        Modify `apps/workspaces/src/components/maps/LoadMarker.tsx`:
        - Add an early return before rendering the marker: `if (!coordinates || typeof coordinates.lat !== 'number' || typeof coordinates.lng !== 'number' || isNaN(coordinates.lat) || isNaN(coordinates.lng)) return null;`
        
        Modify `apps/workspaces/src/components/maps/LiveTrackingMap.tsx`:
        - Filter `activeLoads` before rendering: `const validActiveLoads = activeLoads.filter((item) => item.coordinates && typeof item.coordinates.lat === 'number' && typeof item.coordinates.lng === 'number' && !isNaN(item.coordinates.lat) && !isNaN(item.coordinates.lng));`
        - Render the `LoadMarker` components by mapping over `validActiveLoads` instead of `activeLoads`.
        - Render the "No active GPS signals" overlay conditionally based on `validActiveLoads.length === 0`.
      </action>
      <acceptance_criteria>
        - `grep -q "isNaN(coordinates.lat)" apps/workspaces/src/components/maps/LoadMarker.tsx` exits with 0.
        - `grep -q "validActiveLoads" apps/workspaces/src/components/maps/LiveTrackingMap.tsx` exits with 0.
      </acceptance_criteria>
      <verify>
        <automated>grep -q "isNaN(coordinates.lat)" apps/workspaces/src/components/maps/LoadMarker.tsx &amp;&amp; grep -q "validActiveLoads" apps/workspaces/src/components/maps/LiveTrackingMap.tsx</automated>
      </verify>
      <done>false</done>
    </task>

    <task type="auto">
      <id>53-02</id>
      <name>Map UI Unit Tests</name>
      <description>Create plain-Node assert smoke tests for the LiveTrackingMap logic to verify coordinate validation and filtering logic.</description>
      <read_first>
        - apps/workspaces/src/components/maps/LiveTrackingMap.tsx
      </read_first>
      <action>
        Create `apps/workspaces/src/components/maps/LiveTrackingMap.test.ts`:
        - Implement a pure function or isolated test asserting the filtering logic used in `LiveTrackingMap` (extract the filtering logic into an exported pure function in `LiveTrackingMap.tsx` if needed, e.g., `export function filterValidLoads(loads: any[])`).
        - Write a Node `assert` block (using `node:assert`) testing an array of mock loads:
          1. valid coordinates (`lat: 45.0, lng: 15.0`)
          2. invalid coordinates (`lat: null, lng: 15.0`)
          3. missing coordinates
          4. `NaN` coordinates
        - Assert that only the load with valid coordinates passes the filter.
      </action>
      <acceptance_criteria>
        - File `apps/workspaces/src/components/maps/LiveTrackingMap.test.ts` exists.
        - File contains `import assert from 'node:assert'`.
      </acceptance_criteria>
      <verify>
        <automated>npx ts-node apps/workspaces/src/components/maps/LiveTrackingMap.test.ts</automated>
      </verify>
      <done>false</done>
    </task>

    <task type="auto">
      <id>53-03</id>
      <name>Webhook Backend Unit Tests</name>
      <description>Create a backend test suite to verify Samsara and Geotab webhook payload parsing, signature verification, and manual override handling.</description>
      <read_first>
        - apps/api/src/domains/connectors/webhooks/index.ts
        - apps/api/src/domains/connectors/webhooks/samsara.ts
        - apps/api/src/domains/connectors/webhooks/geotab.ts
      </read_first>
      <action>
        Create `apps/api/src/domains/connectors/webhooks/telematics.webhooks.test.ts` using the native Node test runner (`node:test` and `node:assert`).
        Write test blocks for:
        - `validateAndParseSamsara` or relevant functions testing Samsara's logic:
          - Verify valid HMAC signature logic and correct payload normalization (entry/exit) using a valid mock payload.
        - `validateAndParseGeotab` or relevant functions testing Geotab's logic:
          - Verify valid signature logic and correct payload normalization using a valid mock payload.
        - `handleWebhook` logic test:
          - Verify that a load payload with `manual_override: true` results in suppression of the socket broadcast.
          - Verify fallback coordinates logic (`{ lat: 45.0, lng: 15.0 }`) when coordinates are missing in the payload.
      </action>
      <acceptance_criteria>
        - File `apps/api/src/domains/connectors/webhooks/telematics.webhooks.test.ts` exists.
        - File uses `import { test, describe } from 'node:test'`.
      </acceptance_criteria>
      <verify>
        <automated>npx ts-node --test apps/api/src/domains/connectors/webhooks/telematics.webhooks.test.ts</automated>
      </verify>
      <done>false</done>
    </task>

    <task type="auto">
      <id>53-04</id>
      <name>Generate 53-VERIFICATION.md</name>
      <description>Generate the verification document proving EXEC-03 and EXEC-04 are fulfilled based on the newly written tests.</description>
      <read_first>
        - .planning/phases/53-verify-telematics-mapping/53-RESEARCH.md
        - .planning/REQUIREMENTS.md
      </read_first>
      <action>
        Create `.planning/phases/53-verify-telematics-mapping/53-VERIFICATION.md`.
        Include:
        - A section for `EXEC-03 Verification`: Document the test results from `telematics.webhooks.test.ts` proving webhooks automatically update statuses, parse payloads, and handle overrides correctly. Include command output of the backend test run `npx ts-node --test apps/api/src/domains/connectors/webhooks/telematics.webhooks.test.ts`.
        - A section for `EXEC-04 Verification`: Document the test results from `LiveTrackingMap.test.ts` proving empty states and invalid coordinate safeguards are enforced. Include command output of the frontend test run `npx ts-node apps/workspaces/src/components/maps/LiveTrackingMap.test.ts`.
      </action>
      <acceptance_criteria>
        - File `.planning/phases/53-verify-telematics-mapping/53-VERIFICATION.md` exists.
      </acceptance_criteria>
      <verify>
        <automated>grep -q "EXEC-03 Verification" .planning/phases/53-verify-telematics-mapping/53-VERIFICATION.md &amp;&amp; grep -q "EXEC-04 Verification" .planning/phases/53-verify-telematics-mapping/53-VERIFICATION.md</automated>
      </verify>
      <done>false</done>
    </task>
  </tasks>

  <threat_model>
    <threat>
      <stride_category>Spoofing</stride_category>
      <description>Invalid webhooks might be parsed as genuine telematics updates</description>
      <mitigation>Verify signature payloads in the webhook tests.</mitigation>
    </threat>
    <threat>
      <stride_category>Denial of Service</stride_category>
      <description>Malformed coordinates can crash the map frontend</description>
      <mitigation>Add rigorous `NaN` and type validations to `LoadMarker` and `LiveTrackingMap`.</mitigation>
    </threat>
  </threat_model>

  <verification>
    <criteria>All tests pass and the map component logic does not crash on malformed payloads.</criteria>
  </verification>

  <success_criteria>
    <criterion>Map component handles invalid coordinates.</criterion>
    <criterion>Unit tests created and passing for Map UI filtering.</criterion>
    <criterion>Unit tests created and passing for Telematics webhooks.</criterion>
    <criterion>53-VERIFICATION.md is created with proof.</criterion>
  </success_criteria>

  <output>
    <artifact>apps/workspaces/src/components/maps/LiveTrackingMap.test.ts</artifact>
    <artifact>apps/api/src/domains/connectors/webhooks/telematics.webhooks.test.ts</artifact>
    <artifact>.planning/phases/53-verify-telematics-mapping/53-VERIFICATION.md</artifact>
  </output>
</plan>
