'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTheme } from 'next-themes';
import { ArrowUpRight, FileText, Search, Store } from 'lucide-react';
import {
  VxButton,
  VxDialog,
  VxEmptyState,
  VxKbd,
  VxSkeleton,
  crossAppUrl,
  useT,
} from '@vectra/ui';
import { AvatarMenu } from '../components/shell/AvatarMenu';
import { LaunchTile } from '../components/launch/LaunchTile';
import { useAuth } from '../context/AuthContext';
import type { WorkspaceKind } from '../lib/api/tenantWorkspace.api';
import { useCreateWorkspaceKind, useWorkspaceBySlug } from '../lib/hooks/useWorkspaces';
import { dayPart, firstNameFor, greetingKey } from '../lib/shell/greeting';
import {
  clearLastSlug,
  pickLastUsed,
  readLastSlug,
  resolveLandingSlug,
  writeLastSlug,
} from '../lib/shell/lastWorkspace';
import { companyNameFrom, deriveTiles, tileAction, type Tile } from '../lib/shell/launch';
import { landingPath } from '../lib/shell/navModel';
import { useShellOverlays } from '../lib/shell/ShellOverlaysContext';
import { buildWsHref } from '../lib/shell/wsPath';

const INTRO_KEY = 'vx.launch.intro';

function localStore(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}

type IntroMode = 'pending' | 'play' | 'done';

/** Launch screen: always shown to a signed-in user, never auto-enters a workspace. */
export default function LaunchPage() {
  const { t, tn } = useT();
  const router = useRouter();
  const { user, isLoading, logout } = useAuth();
  const { resolvedTheme, setTheme } = useTheme();
  const { openPalette, setLaunchPickHandler } = useShellOverlays();
  const { workspaces, state, refetch } = useWorkspaceBySlug(null);
  const createKind = useCreateWorkspaceKind();

  const [storedSlug, setStoredSlug] = useState<string | null>(null);
  const [intro, setIntro] = useState<IntroMode>('pending');
  const [creatingKind, setCreatingKind] = useState<WorkspaceKind | null>(null);
  const [createError, setCreateError] = useState<WorkspaceKind | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);

  useEffect(() => {
    setStoredSlug(readLastSlug(localStore()));
    let mode: IntroMode = 'done';
    try {
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (!reduced && !window.sessionStorage.getItem(INTRO_KEY)) {
        window.sessionStorage.setItem(INTRO_KEY, '1');
        mode = 'play';
      }
    } catch {
      mode = 'done';
    }
    setIntro(mode);
  }, []);

  useEffect(() => {
    if (!isLoading && !user) router.replace('/auth');
  }, [isLoading, user, router]);

  const isAdmin = user?.role === 'admin';
  const lastUsedSlug = pickLastUsed(workspaces, storedSlug);
  const tiles = deriveTiles(workspaces, { isAdmin, creatingKind, lastUsedSlug });
  const ready = state === 'ready';

  const enter = useCallback(
    (slug: string, kind: WorkspaceKind, modules: readonly string[]) => {
      writeLastSlug(localStore(), slug);
      const target = user?.role === 'driver' ? '/driver' : landingPath(kind, modules);
      router.push(buildWsHref(slug, target));
    },
    [router, user?.role],
  );

  const create = useCallback(
    async (kind: WorkspaceKind) => {
      setCreateError(null);
      setCreatingKind(kind);
      try {
        const result = await createKind.mutateAsync(kind);
        enter(result.workspace.slug, result.workspace.kind, result.workspace.enabled_modules);
      } catch {
        setCreateError(kind);
      } finally {
        setCreatingKind(null);
      }
    },
    [createKind, enter],
  );

  const activate = useCallback(
    (tile: Tile | undefined) => {
      if (!tile) return;
      const action = tileAction(tile);
      switch (action.type) {
        case 'enter':
          if (tile.workspace) enter(action.slug, tile.workspace.kind, tile.workspace.enabled_modules);
          break;
        case 'create':
          void create(action.kind);
          break;
        case 'setup-wizard':
          router.push('/setup');
          break;
        case 'roadmap-dialog':
          setDialogOpen(true);
          break;
        default:
          break;
      }
    },
    [create, enter, router],
  );

  const activateRef = useRef(activate);
  const tilesRef = useRef(tiles);
  activateRef.current = activate;
  tilesRef.current = tiles;

  const pickEnabled = ready && !creatingKind && !dialogOpen;
  useEffect(() => {
    setLaunchPickHandler(pickEnabled ? (index) => activateRef.current(tilesRef.current[index]) : null);
    return () => setLaunchPickHandler(null);
  }, [pickEnabled, setLaunchPickHandler]);

  if (isLoading || !user) return null;

  const isDark = resolvedTheme === 'dark';
  const name = [user.first_name, user.last_name].filter(Boolean).join(' ') || user.email;
  const company = companyNameFrom(workspaces);

  const openDispatcher = () => {
    setDialogOpen(false);
    activate(tiles[0]);
  };

  return (
    <div className="launch-root overflow-x-hidden" data-intro={intro === 'pending' ? 'done' : intro} data-ws="dispatcher">
      <div className="launch-glow" aria-hidden="true" />
      <header className="launch-topbar flex-wrap gap-x-3 gap-y-2 px-4 py-4 sm:flex-nowrap sm:gap-4 sm:px-8 sm:py-6">
        <span className="min-w-0 max-w-full truncate text-vx-body text-vx-ink-2">
          {ready ? tn('launch.topbar.workspaceCount', workspaces.length, { company }) : ''}
        </span>
        <div className="ml-auto flex max-w-full shrink-0 items-center gap-2 sm:gap-3">
          <button
            type="button"
            onClick={openPalette}
            aria-label={t('launch.search')}
            className="launch-pill inline-flex h-10 shrink-0 items-center gap-2 rounded-vx-full border border-vx-line-strong px-3 text-vx-body text-vx-ink-2 sm:px-4"
          >
            <Search size={16} aria-hidden="true" />
            <span className="launch-search-label hidden sm:inline">{t('launch.search')}</span>
            <span className="launch-search-kbd hidden sm:inline-flex">
              <VxKbd keys="Mod+K" />
            </span>
          </button>
          <AvatarMenu
            triggerVariant="pill"
            name={name}
            email={user.email}
            companyName={company}
            slug={resolveLandingSlug(workspaces, readLastSlug(localStore()))}
            isDark={isDark}
            onToggleTheme={() => setTheme(isDark ? 'light' : 'dark')}
            onSignOut={() => {
              clearLastSlug(localStore());
              logout();
              router.replace('/auth');
            }}
            onNavigate={(href) => router.push(href)}
          />
        </div>
      </header>

      <main className="relative mx-auto flex max-w-[1080px] flex-col items-center gap-10 px-4 pb-16 pt-6 sm:px-6">
        <div className="launch-wordmark-wrap max-w-full">
          <img src="/brand/vectra-wordmark.png" alt={t('auth.wordmark.alt')} className="launch-wordmark max-w-full object-contain" />
          <span className="launch-sweep" aria-hidden="true" />
        </div>

        <div className="launch-greeting flex flex-col items-center gap-1 text-center">
          <h1 className="text-vx-display font-semibold text-vx-ink">
            {t(greetingKey(dayPart(new Date())), { name: firstNameFor(user) })}
          </h1>
          <p className="text-vx-heading text-vx-ink-2">{t('launch.prompt')}</p>
        </div>

        {createError ? (
          <div
            role="alert"
            className="flex w-full items-center justify-between gap-4 rounded-vx-md border border-vx-line-strong bg-vx-surface px-4 py-3 text-vx-body text-vx-ink"
          >
            <span>{t('launch.createError.body', { kind: t(`shell.kind.name.${createError}`) })}</span>
            <VxButton variant="ghost" onClick={() => void create(createError)}>
              {t('common.action.tryAgain')}
            </VxButton>
          </div>
        ) : null}

        {state === 'loading' ? (
          <div className="launch-grid w-full" aria-busy="true">
            <span className="sr-only">{t('launch.loading')}</span>
            {[0, 1, 2].map((i) => (
              <VxSkeleton key={i} shape="block" height={340} />
            ))}
          </div>
        ) : state === 'error' ? (
          <VxEmptyState variant="error" onRetry={refetch} className="w-full" />
        ) : (
          <div className="launch-grid w-full">
            {tiles.map((tile) => (
              <div key={tile.kind} className="launch-item">
                <LaunchTile tile={tile} onActivate={() => activate(tile)} />
              </div>
            ))}
          </div>
        )}

        <section className="launch-also w-full">
          <h2 className="mb-3 text-vx-heading font-semibold text-vx-ink">{t('launch.also.title')}</h2>
          <div className="launch-also-grid">
            <a
              href={crossAppUrl('marketplace', '/board')}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-3 rounded-vx-lg border border-vx-line bg-vx-surface p-4"
            >
              <span className="inline-flex h-10 w-10 items-center justify-center rounded-vx-md bg-vx-surface-2 text-vx-ink-2" aria-hidden="true">
                <Store size={20} strokeWidth={1.75} />
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="text-vx-body font-semibold text-vx-ink">
                  {t('launch.also.marketplace.title')}
                  <span className="sr-only"> {t('shell.nav.newTab')}</span>
                </span>
                <span className="text-vx-label text-vx-ink-2">{t('launch.also.marketplace.body')}</span>
              </span>
              <ArrowUpRight size={14} aria-hidden="true" className="text-vx-ink-2" />
            </a>
            <a
              href={crossAppUrl('cmr', '/')}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-3 rounded-vx-lg border border-vx-line bg-vx-surface p-4"
            >
              <span className="inline-flex h-10 w-10 items-center justify-center rounded-vx-md bg-vx-surface-2 text-vx-ink-2" aria-hidden="true">
                <FileText size={20} strokeWidth={1.75} />
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="text-vx-body font-semibold text-vx-ink">
                  {t('launch.also.cmr.title')}
                  <span className="sr-only"> {t('shell.nav.newTab')}</span>
                </span>
                <span className="text-vx-label text-vx-ink-2">{t('launch.also.cmr.body')}</span>
              </span>
              <ArrowUpRight size={14} aria-hidden="true" className="text-vx-ink-2" />
            </a>
          </div>
        </section>
      </main>

      <VxDialog
        open={dialogOpen}
        title={t('launch.delivery.title')}
        confirmLabel={t('launch.delivery.confirm')}
        dismissLabel={t('launch.delivery.dismiss')}
        onConfirm={openDispatcher}
        onDismiss={() => setDialogOpen(false)}
      >
        <p className="text-vx-body text-vx-ink-2">{t('launch.delivery.body')}</p>
      </VxDialog>
    </div>
  );
}
