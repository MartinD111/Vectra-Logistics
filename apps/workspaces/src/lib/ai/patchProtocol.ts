/** Shared inert patch protocol. Document adapters validate each operation's schema. */
export type PatchObject = Record<string, unknown>;

/** Generation aid only. Both document adapters still validate and apply each operation. */
export function localPatchSchema<T extends PatchObject>(block: T, operations: readonly string[]) {
  return {
    type: 'object', additionalProperties: false, required: ['version', 'operations'],
    properties: {
      version: { type: 'integer', enum: [1] },
      operations: {
        type: 'array', minItems: 1, maxItems: 30,
        items: {
          type: 'object', required: ['op'], additionalProperties: false,
          properties: {
            op: { type: 'string', enum: operations }, index: { type: 'integer' },
            block, targetId: { type: 'string' }, changes: { type: 'object' },
          },
        },
      },
    },
  };
}
export const patchObject = (value: unknown): value is PatchObject => !!value && typeof value === 'object' && !Array.isArray(value);
export const patchIdentifier = (value: unknown): value is string => typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(value);
export function patchFail(message: string): never { throw new Error(message); }
export function patchKeys(value: PatchObject, allowed: readonly string[]) {
  for (const key of Object.keys(value)) if (!allowed.includes(key)) patchFail(`Unsupported field "${key}".`);
}
export function safePatchValue(value: unknown, depth = 0): void {
  if (depth > 30) patchFail('Proposal nesting is too deep.');
  if (Array.isArray(value)) value.forEach(item => safePatchValue(item, depth + 1));
  else if (patchObject(value)) for (const [key, item] of Object.entries(value)) {
    if (['__proto__', 'prototype', 'constructor'].includes(key)) patchFail('Unsafe object key.');
    safePatchValue(item, depth + 1);
  }
}
export function parsePatchEnvelope<O>(raw: string, validate: (value: unknown) => void): { version: 1; operations: O[] } {
  if (raw.length > 64_000) patchFail('Proposal is too large. Ask for fewer changes.');
  let value: unknown;
  try { value = JSON.parse(raw); } catch { return patchFail('Proposal must be a complete JSON object.'); }
  safePatchValue(value);
  if (!patchObject(value)) patchFail('Invalid proposal envelope.');
  patchKeys(value, ['version', 'operations']);
  if (value.version !== 1 || !Array.isArray(value.operations) || !value.operations.length || value.operations.length > 30) patchFail('Proposal must contain 1–30 version 1 operations.');
  value.operations.forEach(validate);
  return value as unknown as { version: 1; operations: O[] };
}
