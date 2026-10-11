import type { WorkspaceKind, WorkspaceListItem } from '@/lib/api/tenantWorkspace.api';

export const KIND_ORDER: readonly WorkspaceKind[] = ['dispatcher', 'spedition', 'delivery'];

export type TileState = 'open' | 'setup' | 'askAdmin' | 'roadmap' | 'creating';

export interface Tile {
  key: 1 | 2 | 3;
  kind: WorkspaceKind;
  state: TileState;
  workspace: WorkspaceListItem | null;
  isLastUsed: boolean;
}

export type TileAction =
  | { type: 'enter'; slug: string }
  | { type: 'setup-wizard' }
  | { type: 'create'; kind: WorkspaceKind }
  | { type: 'roadmap-dialog' }
  | { type: 'ask-admin' }
  | { type: 'none' };

function oldestOfKind(
  list: readonly WorkspaceListItem[],
  kind: WorkspaceKind,
): WorkspaceListItem | null {
  const rows = list.filter((w) => w.kind === kind);
  if (!rows.length) return null;
  return [...rows].sort((a, b) => a.created_at.localeCompare(b.created_at))[0];
}

export function deriveTiles(
  list: readonly WorkspaceListItem[],
  opts: { isAdmin: boolean; creatingKind: WorkspaceKind | null; lastUsedSlug: string | null },
): Tile[] {
  return KIND_ORDER.map((kind, i) => {
    const workspace = oldestOfKind(list, kind);
    let state: TileState;
    if (opts.creatingKind === kind) state = 'creating';
    else if (workspace) state = 'open';
    else if (kind === 'delivery') state = 'roadmap';
    else state = opts.isAdmin ? 'setup' : 'askAdmin';
    return {
      key: (i + 1) as 1 | 2 | 3,
      kind,
      state,
      workspace,
      isLastUsed: !!workspace && !!opts.lastUsedSlug && workspace.slug === opts.lastUsedSlug,
    };
  });
}

export function tileAction(tile: Pick<Tile, 'kind' | 'state' | 'workspace'>): TileAction {
  switch (tile.state) {
    case 'open':
      return tile.workspace ? { type: 'enter', slug: tile.workspace.slug } : { type: 'none' };
    case 'setup':
      return tile.kind === 'dispatcher'
        ? { type: 'setup-wizard' }
        : { type: 'create', kind: tile.kind };
    case 'roadmap':
      return { type: 'roadmap-dialog' };
    case 'askAdmin':
      return { type: 'ask-admin' };
    default:
      return { type: 'none' };
  }
}

export function missingKinds(list: readonly Pick<WorkspaceListItem, 'kind'>[]): WorkspaceKind[] {
  return KIND_ORDER.filter((k) => !list.some((w) => w.kind === k));
}

/** AuthUser carries no company name; the dispatcher workspace is named after the company at signup. */
export function companyNameFrom(list: readonly WorkspaceListItem[]): string {
  return (oldestOfKind(list, 'dispatcher') ?? [...list].sort((a, b) => a.created_at.localeCompare(b.created_at))[0])?.name ?? '';
}
