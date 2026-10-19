// Items for the "/" slash-command menu. Derived from
// PAGE_BLOCK_REGISTRY — the registry is one-entry-per-kind, so variants like
// Heading 1/2/3 and Bulleted/Numbered list are expanded here with their own
// create() closures. Keywords power fuzzy-ish filtering (case-insensitive
// substring over title + keywords).

import {
  uid, pageBlockDef,
  type PageBlock, type PageBlockGroup, type PageBlockKind,
} from './blocks';
import { pageBlockRegistry } from './registry';
import { buildPaletteItems } from '@/lib/workspaceEngine';

export interface SlashMenuItem {
  id: string;
  kind: PageBlockKind;
  title: string;
  description: string;
  keywords: string[];
  /** lucide icon name (resolved via PageBlockIcon). */
  icon: string;
  group: PageBlockGroup;
  create: () => PageBlock;
  /** A host-owned action, never a persisted block or a nested insertion. */
  action?: 'ask-ai';
}

const EXTRA_KEYWORDS: Partial<Record<PageBlockKind, string[]>> = {
  'rich-text': ['text', 'paragraph', 'note', 'write'],
  'kanban': ['board', 'columns', 'cards', 'tasks'],
  'collection-view': ['board', 'kanban', 'columns', 'cards', 'view', 'database', 'tasks'],
  'mini-program': ['program', 'embed', 'app', 'tool'],
  'kpi-grid': ['kpi', 'live', 'metrics', 'targets'],
  'stat-cards': ['stats', 'counters', 'numbers'],
  'chart': ['graph', 'bar', 'line'],
  'activity-timeline': ['feed', 'history', 'log'],
  'people': ['team', 'members'],
  'calendar': ['meetings', 'events', 'outlook'],
  'email-campaign': ['mail', 'outreach'],
  'program-link': ['link', 'shortcut'],
  'divider': ['rule', 'separator', 'line', 'hr'],
  'fleet-telematics': ['fleet', 'trucks', 'telematics', 'gps', 'tachograph', 'aetr', 'eta', 'geotab', 'samsara'],
  'spot-quote': ['quote', 'rate', 'price', 'calculator', 'toll', 'fuel', 'break-even', 'cost'],
  'exception-radar': ['exception', 'radar', 'alerts', 'crisis', 'delays', 'incidents', 'border', 'congestion'],
  'omni-chat': ['chat', 'messages', 'whatsapp', 'email', 'omnichannel', 'communication', 'translate'],
  'smart-inbox': ['inbox', 'email', 'parse', 'ai', 'extract', 'broker', 'draft', 'load'],
  'drafts-kanban': ['drafts', 'board', 'kanban', 'shipments', 'review', 'pipeline', 'loads'],
  'yard-map': ['yard', 'map', 'floor', 'slots', 'zones', 'parking', 'container', 'gate', 'anpr', 'spatial'],
  'railway-terminal': ['railway', 'rail', 'wagons', 'terminal', 'train', 'intermodal', 'loading'],
  'pod-tracker': ['pod', 'proof', 'delivery', 'driver', 'photo', 'scan', 'field', 'signature'],
  'omni-docs': ['documents', 'docs', 'cim', 'cuv', 'cit', 'consignment', 'rail', 'pdf', 'generate', 'port'],
  'crm-clients': ['crm', 'clients', 'customers', 'credit', 'limit', 'balance', 'companies'],
  'vat-matrix': ['vat', 'tax', 'reverse', 'charge', 'export', 'matrix', 'rate'],
  'invoices': ['invoices', 'billing', 'receivables', 'approve', 'paid', 'quote-to-cash', 'money'],
  'ltl-matches': ['ltl', 'matches', 'partial', 'consolidation', 'empty', 'space', 'detour', 'backhaul', 'optimize'],
  'checklist': ['todo', 'checkbox', 'task', 'to-do'],
  'quote': ['blockquote', 'citation'],
  'code': ['snippet', 'syntax', 'programming', 'fenced'],
  'table': ['grid', 'spreadsheet', 'rows', 'columns'],
  'image': ['picture', 'photo', 'img'],
  'file': ['attachment', 'document', 'upload'],
  'video': ['youtube', 'vimeo', 'mp4', 'clip'],
  'bookmark': ['link', 'url', 'card'],
  'embed': ['iframe', 'external'],
  'sub-page': ['page', 'child', 'nested', 'link'],
  'toggle': ['collapse', 'expand', 'accordion', 'section'],
  'columns': ['layout', 'side-by-side', 'lanes', 'grid'],
};

export function buildSlashMenuItems(options: { includeAi?: boolean } = {}): SlashMenuItem[] {
  const items: SlashMenuItem[] = [];
  if (options.includeAi) items.push({
    id: 'ask-page-ai', kind: 'rich-text', action: 'ask-ai', title: 'Describe a block with Vectra AI',
    description: 'Describe one filled block, then review it before inserting.',
    keywords: ['ai', 'chat', 'describe', 'generate', 'prompt'], icon: 'Sparkles', group: 'content',
    create: () => { throw new Error('AI is an action. Review a proposal before inserting content.'); },
  });

  // Heading variants replace the single registry "heading" entry.
  ([1, 2, 3] as const).forEach((level) => {
    items.push({
      id: `heading-${level}`, kind: 'heading',
      title: `Heading ${level}`,
      description: level === 1 ? 'A large section title.' : level === 2 ? 'A medium section title.' : 'A small section title.',
      keywords: ['heading', 'title', `h${level}`],
      icon: `Heading${level}`, group: 'content',
      create: () => ({ id: uid(), kind: 'heading', span: 'full', text: '', level }),
    });
  });

  // List variants replace the single registry "list" entry.
  items.push({
    id: 'list-bulleted', kind: 'list', title: 'Bulleted list',
    description: 'A simple bulleted list.',
    keywords: ['list', 'bullet', 'ul'],
    icon: 'List', group: 'content',
    create: () => ({ id: uid(), kind: 'list', span: 'full', style: 'bulleted', html: '<ul><li></li></ul>' }),
  });
  items.push({
    id: 'list-numbered', kind: 'list', title: 'Numbered list',
    description: 'A list with numbering.',
    keywords: ['list', 'numbered', 'ordered', 'ol'],
    icon: 'ListOrdered', group: 'content',
    create: () => ({ id: uid(), kind: 'list', span: 'full', style: 'numbered', html: '<ol><li></li></ol>' }),
  });

  // Derived from the page block registry (one entry per kind). Heading and list
  // are hand-expanded into variants above, so skip their single registry entries.
  for (const item of buildPaletteItems(pageBlockRegistry)) {
    const kind = item.key as PageBlockKind;
    if (kind === 'heading' || kind === 'list') continue;
    items.push({
      id: kind, kind, title: item.title, description: item.description,
      keywords: [item.title.toLowerCase(), ...(EXTRA_KEYWORDS[kind] ?? [])],
      icon: item.icon, group: item.group as PageBlockGroup,
      create: item.create,
    });
  }
  return items;
}

export function filterSlashMenuItems(items: SlashMenuItem[], query: string): SlashMenuItem[] {
  const q = query.trim().toLowerCase();
  if (!q) return items;
  return items.filter((it) =>
    it.title.toLowerCase().includes(q) || it.description.toLowerCase().includes(q) || it.keywords.some((k) => k.includes(q)));
}

/** Content kinds may transform the current (empty) text block in place; widgets always insert below. */
export function isContentItem(item: SlashMenuItem): boolean {
  return !item.action && item.group === 'content';
}

/** Blocks insertable as a nested child of a toggle/columns block — reads PageBlockDef.nestable, not group. */
export function isNestableItem(item: SlashMenuItem): boolean {
  return !item.action && pageBlockDef(item.kind)?.nestable === true;
}
