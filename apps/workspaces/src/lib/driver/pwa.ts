'use client';

import { clearAllDriverOfflineData } from './offlineQueue';

let registered = false;

export function registerDriverServiceWorker(): void {
  if (registered) return;
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
  if (window.location.protocol !== 'https:' && window.location.hostname !== 'localhost' && window.location.hostname !== '127.0.0.1') {
    return;
  }
  registered = true;
  void navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {
    registered = false;
  });
}

/**
 * Purges Service Worker shell caches and all driver IndexedDB queues/snapshots.
 * Called on sign-out and user identity switch to prevent cross-driver leakage
 * on shared cab phones/tablets.
 */
export async function clearDriverOfflineCaches(): Promise<void> {
  await clearAllDriverOfflineData();
  if (typeof window === 'undefined') return;
  try {
    if ('serviceWorker' in navigator) {
      const registration = await navigator.serviceWorker.getRegistration('/');
      registration?.active?.postMessage({ type: 'VECTRA_CLEAR_CACHE' });
      navigator.serviceWorker.controller?.postMessage({ type: 'VECTRA_CLEAR_CACHE' });
    }
    if ('caches' in window) {
      const cacheNames = await window.caches.keys();
      await Promise.all(
        cacheNames
          .filter((name) => name.startsWith('vectra-driver-'))
          .map((name) => window.caches.delete(name)),
      );
    }
  } catch {
    // Best-effort cache invalidation.
  }
}
