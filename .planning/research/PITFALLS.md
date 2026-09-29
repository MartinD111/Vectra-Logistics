# Pitfalls for Autonomous Dispatch & Load Tendering

## 1. Margin Threshold Rules
**Pitfall: Conflicting Margin Logic Across Microservices**
*   **Warning Signs:** Loads rejected by new margin rules but accepted by the Python matching engine; dispatchers seeing different margin calculations on the UI versus what the backend API enforces.
*   **Prevention Strategy:** Ensure margin threshold logic is evaluated at a single point of truth (e.g., API gateway or the Matching Engine core). The logic must strictly return a deterministic pass/fail along with the calculated margin before tendering initiates, avoiding duplicate business logic.
*   **Target Phase:** Implementation & Matching Engine Integration Phase.

## 2. Trusted Carrier Ranking
**Pitfall: Carrier Starvation and Feedback Loops**
*   **Warning Signs:** A high concentration of loads being tendered to a small subset of top-ranked carriers, leading to carrier fatigue (too many tenders resulting in rejections), while newly onboarded carriers receive zero tendering volume.
*   **Prevention Strategy:** Introduce an "exploration vs. exploitation" factor or randomized weighting in the ranking algorithm. Apply concurrency caps on how many active tenders a top carrier can receive simultaneously to ensure load distribution.
*   **Target Phase:** Algorithm Design & Carrier Ranking Phase.

## 3. Time-Based Waterfall Tendering
**Pitfall: The "Agent Bullwhip Effect" & Tender Flooding**
*   **Warning Signs:** Carriers complaining about spam or overlapping tenders; a high rate of expired tenders; race conditions where a carrier accepts a load just as the timeout expires and it gets tendered to the next carrier.
*   **Prevention Strategy:** Implement strict, atomic state machines for load tendering (e.g., Tendered -> Accepted/Rejected/Expired). Ensure timeout intervals account for EDI processing delays. Add database-level locks (e.g., Postgres SELECT FOR UPDATE) to prevent double-booking.
*   **Target Phase:** State Machine & Tendering Workflow Phase.

## 4. Automated Email/EDI Dispatch Packets
**Pitfall: Silent Failures and Inconsistent State Integration**
*   **Warning Signs:** Discrepancies between system status ("Dispatched") and carrier reality ("Never received the EDI/Email"); high volume of unnoticed dead-letter queue messages leading to stranded loads.
*   **Prevention Strategy:** Use reliable message queues (e.g., BullMQ) with automatic retries and dead-letter queues. The load state should only change to "Dispatched" upon explicit ACK from the EDI provider or a successful email delivery webhook. Implement proactive alerting for failed deliveries.
*   **Target Phase:** Infrastructure & EDI/Notification Integration Phase.

## 5. Monitoring Dashboard
**Pitfall: "Black Box" Decision-Making & Eroded Trust**
*   **Warning Signs:** Dispatchers manually bypassing or overriding the autonomous system frequently; complaints about the system making "random" or opaque decisions.
*   **Prevention Strategy:** The dashboard must include detailed audit logs explaining the decision-making process in plain language (e.g., "Skipped Carrier A due to Margin Threshold < 15%", "Tendered to Carrier B due to Rank 1"). Provide easy "override" tracking to monitor why humans intervene.
*   **Target Phase:** UI/UX & Dashboard Development Phase.

## 6. General System Architecture
**Pitfall: Deterministic Planning in Stochastic Environments**
*   **Warning Signs:** Broken schedules and stalled workflows when edge cases occur (e.g., sudden weather delays or immediate tender rejections).
*   **Prevention Strategy:** Always design for a "Human-in-the-Loop" exception handling fallback. If an automated tender sequence completely fails or stalls, route it directly to a human dispatcher queue with all historical context and attempted actions attached.
*   **Target Phase:** System Architecture & Requirements Phase.
