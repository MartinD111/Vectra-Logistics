'use client';

// Plugin registry — the set of plugin block kinds available to the builder.
// Seeded with built-in examples; AI-authored (Phase J) and marketplace-installed
// (Phase K) plugins register here too. A manifest is validated before it is
// accepted, so a malformed plugin can never reach the renderers or the sandbox.
//
// For now this is an in-memory, process-wide store. Company-scoped persistence
// (load a company's installed plugins on boot; install/uninstall) is Phase K —
// this module is the single seam that change will plug into.

import { useSyncExternalStore } from 'react';
import type { PluginBlockManifest } from './manifest';
import { validateManifest } from './manifest';
import { BUILTIN_PLUGIN_SNAPSHOT } from './builtinSnapshot';
import { pluginsApi } from '../../api/plugins.api';

export class PluginRegistry {
  private plugins = new Map<string, PluginBlockManifest>();
  private listeners = new Set<() => void>();
  private snapshot: PluginBlockManifest[] = [];

  constructor(seed: PluginBlockManifest[] = []) {
    seed.forEach((m) => this.registerUnsafe(m));
    this.recompute();
  }

  /** Register a manifest after structural validation. Returns validation errors (empty = success). */
  register(manifest: PluginBlockManifest): string[] {
    const v = validateManifest(manifest);
    if (!v.ok) return v.errors;
    this.registerUnsafe(manifest);
    this.recompute();
    this.emit();
    return [];
  }

  private registerUnsafe(m: PluginBlockManifest) {
    this.plugins.set(m.id, m);
  }

  /**
   * Additive-only hydration seam for backend-installed manifests
   * (Plan 37-08's install flow, hydrateInstalledPlugins() below). Never
   * replaces the builtin-only constructor seed. Skips validateManifest() —
   * backend-installed manifests were already validated at install time — and
   * batches a single recompute()/emit() regardless of array length (including
   * zero), matching the constructor's own batching convention.
   */
  hydrate(manifests: PluginBlockManifest[]): void {
    manifests.forEach((m) => this.registerUnsafe(m));
    this.recompute();
    this.emit();
  }

  unregister(id: string) {
    if (this.plugins.delete(id)) { this.recompute(); this.emit(); }
  }

  get(id: string): PluginBlockManifest | undefined {
    return this.plugins.get(id);
  }

  list(): PluginBlockManifest[] {
    return this.snapshot;
  }

  // ── external-store plumbing (so React palettes update on install) ──────────
  private recompute() { this.snapshot = Array.from(this.plugins.values()); }
  private emit() { this.listeners.forEach((l) => l()); }
  subscribe = (l: () => void): (() => void) => { this.listeners.add(l); return () => this.listeners.delete(l); };
  getSnapshot = (): PluginBlockManifest[] => this.snapshot;
}

export const pluginRegistry = new PluginRegistry(BUILTIN_PLUGIN_SNAPSHOT);

/** React hook: the current list of installed plugin manifests (re-renders on change). */
export function usePlugins(): PluginBlockManifest[] {
  return useSyncExternalStore(pluginRegistry.subscribe, pluginRegistry.getSnapshot, pluginRegistry.getSnapshot);
}

/** Resolve a single manifest by id (non-reactive). */
export function getPlugin(id: string): PluginBlockManifest | undefined {
  return pluginRegistry.get(id);
}

// Guards against duplicate concurrent hydration — multiple mount points
// (e.g. RuntimeProvider mounting more than once per page) calling this
// function should trigger at most one network fetch.
let hydrationAttempted = false;
let hydrationPromise: Promise<void> | null = null;

/**
 * Fetches this company's installed (non-builtin) plugins from the backend
 * and additively hydrates the registry. Never blocks initial render — the
 * builtin-only seed is already visible synchronously at construction time,
 * before this promise resolves. On any failure (backend unreachable, etc.)
 * this silently keeps the builtin-only snapshot — D-06: the palette must
 * never go fully empty, and no error is ever surfaced to a caller.
 */
export async function hydrateInstalledPlugins(): Promise<void> {
  if (hydrationPromise) return hydrationPromise;
  if (hydrationAttempted) return;
  hydrationAttempted = true;
  hydrationPromise = (async () => {
    try {
      const { installs } = await pluginsApi.listInstalls();
      pluginRegistry.hydrate(installs.map((i) => i.manifest));
    } catch {
      // Keep builtins available and permit a later mount/run to retry.
      hydrationAttempted = false;
    } finally { hydrationPromise = null; }
  })();
  return hydrationPromise;
}
