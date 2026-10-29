# Private process sources

Source connections, accepted definitions and published automation are separate. Creating a connection, probing it, accepting a proposal or manually uploading an example does not start intake. Explicit publication and browser-independent SQL/BullMQ delivery are implemented; see [PROCESS-AUTOMATION.md](PROCESS-AUTOMATION.md). The setup and source records are private to both company and creator.

## Incoming Outlook

Choose the actual connected mailbox, an incoming folder and an explicit first-sync cutoff (`since-cutoff`). Incoming access requires current `integration.admin`, a non-demo encrypted connection matching that mailbox and an actual granted `Mail.Read` or `Mail.ReadWrite` scope. Existing CRM sent-mail synchronization is unchanged. Non-admin delegation/shared-mailbox support is not implied by a company CRM connection.

The probe reads the authenticated Graph profile and selected folder. Intake requests full plain-text bodies and original attachment bytes. It uses `Prefer: IdType="ImmutableId"` on every request. Next/delta URLs must remain on `https://graph.microsoft.com` and the exact bound folder delta resource; redirects are disabled. Official slash/OData path forms and case variation of static path segments are supported; folder identifiers stay case-sensitive. Well-known folder aliases are resolved through a fixed Graph folder request before accepting a canonical ID. No token is sent to a model-provided URL. Initial cutoff is retained when expired cursors resynchronize. Graph's filtered initial enumeration has a 5,000-item ceiling; saturation blocks with `needs_mapping` and asks for a narrower folder/cutoff, rather than claiming complete coverage.

Each page's private assets, receipt identities/versions, normalized rows/provenance and next cursor commit in one PostgreSQL transaction. A lease token/version rejects stale pollers. A fetch failure keeps the last committed cursor. Identical messages replay without additional originals; changed content becomes a revision or waits for review according to the confirmed mapping policy. Tombstones retain existing history. Unsupported messages/attachments are explicit quarantined receipts; transient network/permission/rate-limit failures defer the page. No source deletes business records.

Limits: 25 messages/page, bounded 1 MiB JSON responses, 8 seconds/request and a bounded page processing window. Six attachments/message, 10 MiB/file and 20 MiB total attachments. Nested item/reference attachments require another adapter and are quarantined. A provider ignoring these bounds does not silently truncate content.

Official references checked 2026-10-29: [folder delta](https://learn.microsoft.com/en-us/graph/api/message-delta?view=graph-rest-1.0), [immutable IDs](https://learn.microsoft.com/en-us/graph/outlook-immutable-id), [attachments](https://learn.microsoft.com/en-us/graph/api/message-list-attachments?view=graph-rest-1.0).

## Mounted MSG folder

An operator mounts an incoming directory read-only into the API/worker environment and sets `PROCESS_MSG_ROOTS`. It is a JSON object of root aliases with an absolute server `path`, `companyId` and explicit `userIds`. The API accepts only an authorized alias plus a relative subdirectory. No personal desktop path is committed or assumed reachable from a remote server. Compose contains an opt-in mount example; no mount is enabled automatically.

The source setup also confirms file-path versus Internet Message-ID identity, message-received versus file-modified cutoff time, and Unicode-only versus a declared Windows encoding. File-modified time is labeled as filesystem evidence, never ETA/arrival/departure. Roots are creator/company restricted; realpath containment, directory symlink/junction checks and file descriptor identity checks reject escapes and changed reads. Only ordinary stable `.msg` snapshots are read, after two matching observations and at least two seconds without a detected write. Originals are never moved/deleted. Checkpointed processed metadata avoids rereading unchanged files after restart.

Limits: 200 directory entries, ten file reads and 20 MiB scanned bytes/poll, 10 MiB/original, six attachments and 20 MiB extracted attachments. A durable round-robin cursor prevents older files starving later arrivals. Stable snapshots are hashed again, so a content correction preserving file timestamps/size is still detected. Corrupt/unsupported snapshots are quarantined and do not stop independent valid messages. Originals and extracted attachment bytes are saved privately in PostgreSQL alongside receipt provenance.

MSG is binary OLE/CFB. Runtime package `@kenjiuno/msgreader` is pinned to **1.29.0**, Apache-2.0, Node >=10. Dependencies inspected: `@kenjiuno/decompressrtf` 0.1.4 (BSD-2-Clause), `iconv-lite` 0.6.3 (MIT), `safer-buffer` 2.1.2 (MIT). Scoped npm audit on 2026-10-29 listed no advisories for these packages; the existing repository dependency gate remains open. `cfb` 1.2.2 is an explicit dev dependency for generating synthetic binary fixtures, not the runtime parser.

The parser runs in at most two isolated worker threads, with a five-second deadline and V8 heap/stack limits. Preflight bounds CFB sector counts, stream allocations, directory size/depth and graph cycles before parser allocation. No compressed RTF expansion is performed. Nested MSG, RTF/HTML-only body without plain-text evidence, encrypted content, malformed CFB or missing configured encoding/time/identity remain explicit unsupported/setup states. Actual supplied variants still require acceptance.

Official parser [usage](https://github.com/HiraokaHyperTools/msgreader), [license](https://github.com/HiraokaHyperTools/msgreader/blob/master/LICENSE), and Microsoft [CFB header](https://learn.microsoft.com/en-us/openspecs/windows_protocols/ms-cfb/05060311-bfce-4b12-874d-71fd4ce63aea) and [directory format](https://learn.microsoft.com/en-us/openspecs/windows_protocols/ms-cfb/60fe8611-66c3-496b-b70d-a504c94c9ace) were checked before installation/implementation.

## Mapping, privacy and recovery

TXT mappings declare encoding, literal delimiter/header or fixed character positions, required fields/conversions and identity/correction policy. Subject/body selectors use literal anchors. Unknown columns, ambiguous anchors/encoding, missing fields and changed layouts stop affected processing. Evidence never authorizes publication or generated code.

Each source/catalog/asset reference is bound by composite company+creator+process foreign keys; mappings also bind their source key. Downloads require current authenticated membership and process ownership. Poll commits recheck current membership and source capabilities inside the transaction. Probe states are `ready`, `needs_connection`, `needs_mapping`, `inaccessible`, or `unsupported`; ready connectivity alone does not imply watching or a running automation. Errors omit tokens, complete bodies and personal filesystem paths.

Deterministic test fixtures use fake Graph, temporary folders, generated binary Unicode/TXT MSG and local isolated `vectra_test`. No live mailbox or operational database is used to establish these automated checks. Real source selection, actual input layouts and document/process acceptance remain open.
