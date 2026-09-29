# Research: Autonomous Dispatch & Load Tendering Features

This document details the expected behaviors, market positioning, and implementation complexities of features required for an Autonomous Dispatch and Load Tendering system, specifically contextualized for Vectra's existing architecture (EDI, LTL algorithms, Python Matching Engine).

## 1. Margin Threshold Rules
**How it typically works:**
The system evaluates the expected profit margin (shipper rate minus proposed carrier cost) for a given load-to-carrier match. It applies predefined rules to determine if the load can be auto-tendered or requires human review.

**Expected behavior:**
- **Auto-Approve:** If the margin exceeds the required threshold (e.g., >15%), the system automatically initiates tendering.
- **Manual Review:** If the margin is below the threshold or negative, the load is flagged and routed to a dispatcher's queue for manual intervention.

**Consumer Breakdown:**
- **Table Stakes:** Static percentage or flat-rate minimum margin rules.
- **Differentiators:** Dynamic thresholds based on lane density, seasonal volatility, customer tier, or urgency (e.g., accepting lower margins for same-day recovery).
- **Anti-features:** Rigid hard-blocks with no bypass mechanism for dispatchers handling strategic loss-leaders.

**Complexity & Dependencies:**
- **Complexity:** Low to Medium.
- **Dependencies:** Relies heavily on the **Python Matching Engine** to provide accurate cost estimates and the pricing service to supply the shipper rate.

## 2. Trusted Carrier Ranking
**How it typically works:**
Carriers are scored and sorted based on historical performance metrics (on-time delivery, acceptance rate, bounce rate, safety scores).

**Expected behavior:**
When a load is ready for tendering, the system queries available carriers and sorts them descending by their trust/performance score to determine the tendering order.

**Consumer Breakdown:**
- **Table Stakes:** Manual assigning of tiers (e.g., Core, Backup, Spot).
- **Differentiators:** Algorithmic scoring that dynamically updates based on recent performance, automated penalties/rewards using real-time EDI signals.
- **Anti-features:** "Black box" scores where dispatchers cannot see *why* a carrier was ranked poorly.

**Complexity & Dependencies:**
- **Complexity:** High (requires continuous data aggregation and calculation).
- **Dependencies:** Integrates with the **LTL algorithms / Matching Engine** to order the output. Depends on **EDI** (specifically status updates like 214s) to calculate actual on-time performance.

## 3. Time-Based Waterfall Tendering
**How it typically works:**
An automated state machine that offers a load to a carrier for a specific time window. If the carrier rejects or fails to respond within the window, the tender is automatically withdrawn and offered to the next carrier in the routing guide.

**Expected behavior:**
- Send tender (e.g., via EDI 204 or email) to Carrier #1.
- Wait `X` minutes.
- If no acceptance (EDI 990), cancel tender and move to Carrier #2.

**Consumer Breakdown:**
- **Table Stakes:** Sequential, single-carrier linear tendering with fixed timeouts.
- **Differentiators:** Group broadcasting (tier 1 gets it first, then broadcast to all tier 2), adaptive timeouts (shorter timeouts as pickup time approaches).
- **Anti-features:** Infinite loops, or overly aggressive timeouts that don't give human dispatchers at the carrier time to review.

**Complexity & Dependencies:**
- **Complexity:** High. Requires robust background job scheduling and state management (e.g., BullMQ workers in Vectra) to handle timeouts accurately without race conditions.
- **Dependencies:** Heavily dependent on **EDI** for rapid tender/response cycles. Consumes the ranked list from the **Trusted Carrier Ranking** logic.

## 4. Automated Email/EDI Dispatch Packets
**How it typically works:**
Once a tender is accepted, the system automatically generates and transmits all necessary documentation and instructions to the carrier without human input.

**Expected behavior:**
Upon receipt of an acceptance signal, the system compiles the Rate Confirmation, Bill of Lading (BOL), and facility instructions, sending them instantly via EDI or email with PDF attachments.

**Consumer Breakdown:**
- **Table Stakes:** Basic email templates with PDF Rate Cons attached.
- **Differentiators:** Full EDI integration (no emails required), smart parsing of email replies, secure portal links instead of raw file attachments.
- **Anti-features:** Uncompressed, massive PDF files, or sending packets before final shipper approval is definitively recorded.

**Complexity & Dependencies:**
- **Complexity:** Medium.
- **Dependencies:** Plugs directly into the existing **EDI** infrastructure. Requires PDF generation libraries (like `pdfkit` or `jspdf` already in the Vectra stack).

## 5. Monitoring Dashboard
**How it typically works:**
A real-time control tower interface for dispatchers to supervise the autonomous system, viewing the funnel of loads from matched to tendered to accepted.

**Expected behavior:**
Users see a live board of loads categorizing them by state: Auto-Tendering, Manual Review (Margin Failure), Rejected (Waterfall Exhausted), and Booked. Alerts pop up for exceptions.

**Consumer Breakdown:**
- **Table Stakes:** Standard list/grid views with status filtering and manual override buttons.
- **Differentiators:** Real-time WebSocket updates, visual flowcharts/funnels of the tendering state machine, predictive alerts for loads at risk of missing pickup.
- **Anti-features:** Alarm fatigue (too many non-actionable alerts), UI blocking during automated updates.

**Complexity & Dependencies:**
- **Complexity:** Medium to High (frontend visualization and real-time backend synchronization).
- **Dependencies:** Requires integration with the backend state machine and existing WebSocket/Socket.io infrastructure for real-time UI updates, pulling data from the matching engine.
