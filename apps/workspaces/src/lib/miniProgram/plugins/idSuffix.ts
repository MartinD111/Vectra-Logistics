// D-13 id-collision-avoidance helper for the AI plugin authoring flow
// (Plan 38-05/38-06 consume this). A newly-saved AI plugin always starts at
// version 1.0.0; if the (possibly user-edited) candidate id collides with an
// existing plugin_id visible to that company, auto-append/increment a
// disambiguating suffix rather than blocking Save with an error.
//
// This is a client-side UX courtesy only — the real uniqueness backstop is
// the backend's DB-level UNIQUE NULLS NOT DISTINCT
// (publisher_company_id, plugin_id, version) constraint on plugin_versions
// (Plan 38-01), which this function cannot see or guarantee against (a
// concurrent save from another tab could still race past this check; the
// backend's 409 response is the authoritative signal in that rare case).

export function suggestUniquePluginId(candidateId: string, existingIds: string[]): string {
  const taken = new Set(existingIds);
  if (!taken.has(candidateId)) return candidateId;

  let n = 2;
  let suggestion = `${candidateId}-${n}`;
  while (taken.has(suggestion)) {
    n += 1;
    suggestion = `${candidateId}-${n}`;
  }
  return suggestion;
}
