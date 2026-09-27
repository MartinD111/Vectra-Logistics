# Research Synthesis: Autonomous Dispatch & Load Tendering

This document synthesizes the research findings across feature requirements, tech stack additions, architecture, and risk mitigation for the new Autonomous Dispatch & Load Tendering system.

## 1. Core Features & Tech Stack

The system is built around five core capabilities, heavily leveraging the existing Vectra architecture (Node.js API, Python Matching Engine, BullMQ, Redis, PostgreSQL) and adhering to strict project constraints (no new ORMs, message brokers, or redundant UI libraries).

*   **Margin Threshold Rules**
    *   **Feature:** Automatically approves loads that exceed profit margin thresholds (with dynamic capabilities) or routes them for manual review.
    *   **Stack:** Implemented entirely using the existing Node.js stack, PostgreSQL (pg), and zod for rule validation.
    *   **Pitfalls:** Conflicting margin logic across microservices.
    *   **Mitigation:** Evaluate margin logic at a single point of truth (API gateway or Matching Engine core) returning deterministic pass/fail states.

*   **Trusted Carrier Ranking**
    *   **Feature:** Dynamically scores and ranks available carriers based on historical EDI performance metrics (on-time delivery, acceptance rate).
    *   **Stack:** Enhances the Python Matching Engine with numpy and pandas for algorithmic scoring and matrix operations.
    *   **Pitfalls:** Carrier starvation (over-utilizing top carriers while neglecting new ones).
    *   **Mitigation:** Introduce "exploration vs. exploitation" factors in the algorithm and concurrency caps on active tenders per carrier.

*   **Time-Based Waterfall Tendering**
    *   **Feature:** An automated state machine that sequences load offers to ranked carriers, withdrawing and moving to the next upon timeout.
    *   **Stack:** Exclusively uses the existing Redis + bullmq setup. BullMQ's native delayed jobs handle timeouts effectively without requiring new schedulers.
    *   **Pitfalls:** The "Agent Bullwhip Effect" (tender flooding, overlapping tenders, and double-booking).
    *   **Mitigation:** Implement strict atomic state transitions and database-level locks (e.g., Postgres SELECT FOR UPDATE).

*   **Automated Email/EDI Dispatch Packets**
    *   **Feature:** Instantly generates and transmits Rate Confirmations and BOLs via EDI or email upon tender acceptance.
    *   **Stack:** Utilizes Microsoft Graph API (@microsoft/microsoft-graph-client, @azure/msal-node) to ensure automated emails sync with dispatchers' Outlook Sent folders, alongside existing pdfkit for PDFs.
    *   **Pitfalls:** Silent delivery failures leading to stranded loads.
    *   **Mitigation:** Require explicit ACKs (EDI) or webhook deliveries before advancing load state to "Dispatched"; utilize BullMQ dead-letter queues.

*   **Monitoring Dashboard**
    *   **Feature:** A real-time control tower interface for dispatchers to supervise the tendering funnel and handle manual interventions.
    *   **Stack:** Subscribes to backend Socket.io events for real-time updates and visualizes metrics using the existing recharts library.
    *   **Pitfalls:** Dispatcher distrust due to opaque "black box" decisions.
    *   **Mitigation:** Provide plain-language audit logs explaining algorithmic decisions (e.g., "Skipped Carrier A due to Margin Threshold < 15%") and track manual overrides.

## 2. General System & Architectural Guidelines

*   **Human-in-the-Loop Fallback:** The system must gracefully handle stochastic edge cases (e.g., sudden rejections or weather delays) by routing stalled automated workflows directly to a human dispatcher queue with full historical context.
*   **Architecture & Extensibility:** Parallel architectural work on the **v7.0 Mini Program v3 & Connector Lifecycle** provides a robust foundation for integration. Any integration with external systems (like Microsoft Graph for emails or EDI webhooks) should align with the new generalized connectors domain and connections table rather than legacy credential tables. Action invocations (such as triggering a workflow or updating a record) must route through the newly proposed unified actions domain to ensure consistent idempotency, capability checks, and durable audit logs.
