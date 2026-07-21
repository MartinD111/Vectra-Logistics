// Genuinely new redaction logic — RESEARCH.md confirms no existing helper
// redacts anything anywhere in the codebase today (activityLog.ts, outbox.ts,
// workflows.repository.ts::insertStep all persist payloads verbatim). This is
// the single place ACT-04's "no secret-shaped field reaches storage or the
// audit trail unredacted" is enforced.
const SENSITIVE_KEY_PATTERN = /password|secret|token|api[_-]?key|credential|authorization|ssn|card[_-]?number|private[_-]?key/i;

function redactValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(redactValue);
  }
  if (value !== null && typeof value === 'object') {
    const result: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      result[key] = SENSITIVE_KEY_PATTERN.test(key) ? '[REDACTED]' : redactValue(val);
    }
    return result;
  }
  return value;
}

/**
 * Recursively redacts any key matching SENSITIVE_KEY_PATTERN at any nesting
 * depth. Only ever called from actions.service.ts with already-object-shaped
 * Zod-parsed input or handler-output records, so the Record<string, unknown>
 * cast on the (always-object) return value is safe by construction.
 */
export function redactPayload(value: unknown): Record<string, unknown> {
  return redactValue(value) as Record<string, unknown>;
}
