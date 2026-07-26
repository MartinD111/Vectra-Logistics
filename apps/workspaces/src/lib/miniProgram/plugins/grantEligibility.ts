// Pure eligibility check for the "Grant capabilities" affordance
// (InstalledPluginsCard.tsx, AIP-03). Scoped to origin === 'ai' only:
// Plan 38-02's authorAndInstall() is the only write path that ever produces
// a declared-but-ungranted install (D-09's deliberate confirmedActionKinds:
// [] exception). Every other origin's install()/upgrade() already enforces
// confirmed_action_kinds === declared_action_kinds at write time, so this
// condition should structurally never be true for them — but the explicit
// origin check keeps this function correct even if that invariant is ever
// violated elsewhere.
//
// Dependency-free by design (no import of InstalledPlugin from
// plugins.api.ts), matching this app's convention of small standalone
// plugins/*.ts utility modules. The call site passes a real InstalledPlugin,
// which structurally satisfies this shape.
export function needsGrantCapabilities(install: {
  origin: string;
  manifest: { durableAction?: { kind: string } };
  granted_action_kinds: string[];
}): boolean {
  if (install.origin !== 'ai') return false;
  const declared = install.manifest.durableAction ? [install.manifest.durableAction.kind] : [];
  if (declared.length === 0) return false;
  const granted = new Set(install.granted_action_kinds);
  return declared.some((kind) => !granted.has(kind));
}
