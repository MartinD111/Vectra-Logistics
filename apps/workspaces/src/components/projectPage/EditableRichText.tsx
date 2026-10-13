'use client';

// contentEditable surface for rich-text and list blocks on the live canvas,
// extracted from PageBuilder and extended with the "/" slash-command trigger
// and the "@" inline-mention trigger. Deliberately no editor library
// (tiptap/slate) — each trigger only fires on a literal "/" or "@" typed at
// block start or after whitespace, and bails out (closing the menu, leaving
// text untouched) on any Selection/Range inconsistency.

import { useCallback, useEffect, useRef, useState } from 'react';
import DOMPurify from 'dompurify';
import { filterSlashMenuItems, type SlashMenuItem } from '@/lib/projectPage/slashMenu';
import { buildMentionItems, type MentionMenuItem } from '@/lib/projectPage/mentionMenu';
import { SlashMenuPanel, type MenuPosition } from './SlashMenu';
import { MentionMenuPanel } from './MentionMenu';

export interface SlashSelectContext {
  /** Block HTML after the "/query" text was removed and sanitized. */
  cleanHtml: string;
  /** True when the block has no visible text left — the host may transform it in place. */
  isEmpty: boolean;
}

interface SlashState {
  node: Text;
  /** Index of the "/" character inside `node`. */
  offset: number;
  position: MenuPosition;
}

interface MentionState {
  node: Text;
  /** Index of the "@" character inside `node`. */
  offset: number;
  position: MenuPosition;
}

// data-* attributes stamped onto rendered mention spans — must survive both
// sanitize call-sites in this file (commit + selectItem) as well as the
// read-mode sanitize call-site in pageBlockViews.tsx's `clean()` helper.
const MENTION_ADD_ATTR = ['data-mention-type', 'data-mention-id'];

function caretPoint(): { node: Node; offset: number; range: Range } | null {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0 || !sel.isCollapsed) return null;
  const range = sel.getRangeAt(0);
  return { node: range.startContainer, offset: range.startOffset, range };
}

function menuPositionFor(range: Range, fallback: HTMLElement): MenuPosition {
  let rect = range.getBoundingClientRect();
  if (rect.width === 0 && rect.height === 0 && rect.top === 0) rect = fallback.getBoundingClientRect();
  const menuWidth = Math.min(360, Math.max(0, window.innerWidth - 24));
  const left = Math.max(12, Math.min(rect.left, window.innerWidth - menuWidth - 12));
  const openUp = rect.bottom + Math.min(360, window.innerHeight - 24) > window.innerHeight;
  return { left, top: openUp ? rect.top - 6 : rect.bottom + 6, openUp };
}

export function EditableRichText({
  html, onChange, placeholder, slashItems, onSlashSelect, ctx, editorRef,
}: {
  html: string;
  onChange: (html: string) => void;
  placeholder?: string;
  /** Providing items enables the "/" menu. */
  slashItems?: SlashMenuItem[];
  onSlashSelect?: (item: SlashMenuItem, ctx: SlashSelectContext) => void;
  /** Scopes the "@page" mention search — see mentionMenu.ts's buildMentionItems. */
  ctx?: { projectId?: string };
  /** Optional host ref for restoring focus when the last canvas block is removed. */
  editorRef?: (node: HTMLDivElement | null) => void;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  // IMEs can dispatch input both during and immediately after composition.
  // Command characters produced by that transaction remain ordinary text.
  const composing = useRef(false);
  const pendingSlash = useRef(false);
  const [slash, setSlash] = useState<SlashState | null>(null);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);

  const pendingMention = useRef(false);
  const [mention, setMention] = useState<MentionState | null>(null);
  const [mentionQuery, setMentionQuery] = useState('');
  const [mentionItems, setMentionItems] = useState<MentionMenuItem[]>([]);
  const [mentionActiveIndex, setMentionActiveIndex] = useState(0);
  // Guards against a stale, slower fetch clobbering a newer one's results.
  const mentionFetchSeq = useRef(0);

  const [empty, setEmpty] = useState(() => stripText(html) === '');

  const filtered = slashItems ? filterSlashMenuItems(slashItems, query) : [];

  // Fully uncontrolled contentEditable: React renders an empty div and we own
  // its DOM. (dangerouslySetInnerHTML is unusable here — React re-applies it on
  // re-renders, wiping whatever the user typed since the last commit.) Sync the
  // DOM from the html prop only while the element is not focused.
  useEffect(() => {
    const el = ref.current;
    if (!el || document.activeElement === el) return;
    const target = html ? DOMPurify.sanitize(html, { ADD_ATTR: MENTION_ADD_ATTR }) : '<p><br></p>';
    if (el.innerHTML !== target) {
      el.innerHTML = target;
      setEmpty((el.textContent ?? '').trim() === '');
    }
  }, [html]);

  const closeMenu = useCallback(() => {
    setSlash(null);
    setQuery('');
    setActiveIndex(0);
  }, []);

  const closeMentionMenu = useCallback(() => {
    setMention(null);
    setMentionQuery('');
    setMentionItems([]);
    setMentionActiveIndex(0);
  }, []);

  const commit = useCallback(() => {
    const raw = ref.current ? DOMPurify.sanitize(ref.current.innerHTML, { ADD_ATTR: MENTION_ADD_ATTR }) : html;
    // Don't persist the empty-state scaffold rendered for html === ''.
    const clean = raw === '<p><br></p>' ? '' : raw;
    if (clean !== html) onChange(clean);
  }, [html, onChange]);

  // Commit while typing too (debounced) — blur-only commits lose the last
  // block's text when the user types and immediately navigates/reloads.
  const commitRef = useRef(commit);
  commitRef.current = commit;
  const commitTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const commandOpen = useRef(false);
  commandOpen.current = !!slash || !!mention;
  const scheduleCommit = useCallback(() => {
    if (commitTimer.current) clearTimeout(commitTimer.current);
    // Materialising the empty-page editor while its command menu is open
    // would unmount it and dismiss the menu before the user can choose.
    commitTimer.current = setTimeout(() => {
      if (!commandOpen.current) commitRef.current();
    }, 500);
  }, []);
  useEffect(() => {
    if (!slash && !mention && commitTimer.current) scheduleCommit();
  }, [slash, mention, scheduleCommit]);
  useEffect(() => () => {
    if (commitTimer.current) {
      clearTimeout(commitTimer.current);
      commitRef.current(); // best-effort flush on unmount
    }
  }, []);

  const selectItem = useCallback((item: SlashMenuItem) => {
    const el = ref.current;
    if (!slash || !el) return;
    try {
      // Remove the "/query" trigger text.
      const caret = caretPoint();
      const end = caret && caret.node === slash.node ? caret.offset : slash.offset + 1 + query.length;
      const range = document.createRange();
      range.setStart(slash.node, slash.offset);
      range.setEnd(slash.node, Math.min(end, slash.node.length));
      range.deleteContents();
    } catch {
      // Selection went inconsistent — keep the text as-is rather than corrupt it.
    }
    const cleanHtml = DOMPurify.sanitize(el.innerHTML, { ADD_ATTR: MENTION_ADD_ATTR });
    const isEmpty = stripText(cleanHtml) === '';
    closeMenu();
    onSlashSelect?.(item, { cleanHtml, isEmpty });
  }, [slash, query, closeMenu, onSlashSelect]);

  // Mention selection does NOT reuse selectItem's shape — it edits inline
  // (inserts a styled span) instead of replacing/transforming the whole block.
  const selectMentionItem = useCallback((item: MentionMenuItem) => {
    const el = ref.current;
    if (!mention || !el) return;
    try {
      const caret = caretPoint();
      const end = caret && caret.node === mention.node ? caret.offset : mention.offset + 1 + mentionQuery.length;
      const range = document.createRange();
      range.setStart(mention.node, mention.offset);
      range.setEnd(mention.node, Math.min(end, mention.node.length));
      range.deleteContents();

      const spanEl = document.createElement('span');
      spanEl.contentEditable = 'false';
      spanEl.dataset.mentionType = item.type;
      spanEl.dataset.mentionId = item.mentionId;
      spanEl.textContent = `@${item.label}`;
      spanEl.className = item.type === 'date'
        ? 'font-semibold text-primary-600 dark:text-primary-400 cursor-default no-underline'
        : 'font-semibold text-primary-600 dark:text-primary-400 cursor-pointer hover:underline';
      range.insertNode(spanEl);

      range.setStartAfter(spanEl);
      range.collapse(true);
      const sel = window.getSelection();
      sel?.removeAllRanges();
      sel?.addRange(range);
    } catch {
      // Selection went inconsistent — keep the text as-is rather than corrupt it.
    }
    closeMentionMenu();
    scheduleCommit();
  }, [mention, mentionQuery, closeMentionMenu, scheduleCommit]);

  // Re-fetch mention candidates whenever the "@query" text changes.
  useEffect(() => {
    const seq = ++mentionFetchSeq.current;
    if (!mention) return;
    let active = true;
    buildMentionItems(mentionQuery, { projectId: ctx?.projectId }).then((items) => {
      if (!active || mentionFetchSeq.current !== seq) return; // a newer query, close, or unmount superseded this fetch
      setMentionItems(items);
      setMentionActiveIndex(0);
    });
    return () => { active = false; };
  }, [mention, mentionQuery, ctx?.projectId]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (composing.current || e.nativeEvent.isComposing) return;
    if (mention) {
      if (e.key === 'ArrowDown') { e.preventDefault(); setMentionActiveIndex((i) => (i + 1) % Math.max(mentionItems.length, 1)); return; }
      if (e.key === 'ArrowUp') { e.preventDefault(); setMentionActiveIndex((i) => (i - 1 + Math.max(mentionItems.length, 1)) % Math.max(mentionItems.length, 1)); return; }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        if (mentionItems[mentionActiveIndex]) selectMentionItem(mentionItems[mentionActiveIndex]);
        else closeMentionMenu();
        return;
      }
      if (e.key === 'Escape') { e.preventDefault(); closeMentionMenu(); return; }
      return;
    }
    if (slash) {
      if (e.key === 'ArrowDown') { e.preventDefault(); setActiveIndex((i) => (i + 1) % Math.max(filtered.length, 1)); return; }
      if (e.key === 'ArrowUp') { e.preventDefault(); setActiveIndex((i) => (i - 1 + Math.max(filtered.length, 1)) % Math.max(filtered.length, 1)); return; }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        if (filtered[activeIndex]) selectItem(filtered[activeIndex]);
        else closeMenu();
        return;
      }
      if (e.key === 'Escape') { e.preventDefault(); closeMenu(); return; }
      return;
    }
    if (e.key === '/' && slashItems && onSlashSelect) {
      const caret = caretPoint();
      if (!caret) return;
      // Only trigger at block start or after whitespace — never inside a word.
      if (caret.node.nodeType === Node.TEXT_NODE && caret.offset > 0) {
        const prev = (caret.node.textContent ?? '')[caret.offset - 1];
        if (prev && !/[\s ]/.test(prev)) return;
      }
      pendingSlash.current = true;
      return;
    }
    if (e.key === '@') {
      const caret = caretPoint();
      if (!caret) return;
      // Only trigger at block start or after whitespace — never inside a word.
      if (caret.node.nodeType === Node.TEXT_NODE && caret.offset > 0) {
        const prev = (caret.node.textContent ?? '')[caret.offset - 1];
        if (prev && !/[\s ]/.test(prev)) return;
      }
      pendingMention.current = true;
    }
  };

  const handleInput = (e: React.FormEvent<HTMLDivElement>) => {
    const el = ref.current;
    if (!el) return;
    setEmpty(el.textContent?.trim() === '');
    scheduleCommit();

    if (composing.current || (e.nativeEvent as InputEvent).isComposing) {
      pendingSlash.current = false;
      pendingMention.current = false;
      return;
    }

    if (pendingSlash.current) {
      pendingSlash.current = false;
      const caret = caretPoint();
      if (caret && caret.node.nodeType === Node.TEXT_NODE && caret.offset > 0
        && (caret.node.textContent ?? '')[caret.offset - 1] === '/') {
        setSlash({
          node: caret.node as Text,
          offset: caret.offset - 1,
          position: menuPositionFor(caret.range, el),
        });
        setQuery('');
        setActiveIndex(0);
      }
      return;
    }

    if (pendingMention.current) {
      pendingMention.current = false;
      const caret = caretPoint();
      if (caret && caret.node.nodeType === Node.TEXT_NODE && caret.offset > 0
        && (caret.node.textContent ?? '')[caret.offset - 1] === '@') {
        setMention({
          node: caret.node as Text,
          offset: caret.offset - 1,
          position: menuPositionFor(caret.range, el),
        });
        setMentionQuery('');
        setMentionActiveIndex(0);
      }
      return;
    }

    if (slash) {
      const caret = caretPoint();
      const text = slash.node.textContent ?? '';
      if (!caret || caret.node !== slash.node || caret.offset <= slash.offset || text[slash.offset] !== '/') {
        closeMenu();
        return;
      }
      const q = text.slice(slash.offset + 1, caret.offset);
      if (q.length > 24) { closeMenu(); return; }
      setQuery(q);
      setActiveIndex(0);
      return;
    }

    if (mention) {
      const caret = caretPoint();
      const text = mention.node.textContent ?? '';
      if (!caret || caret.node !== mention.node || caret.offset <= mention.offset || text[mention.offset] !== '@') {
        closeMentionMenu();
        return;
      }
      const q = text.slice(mention.offset + 1, caret.offset);
      if (q.length > 24) { closeMentionMenu(); return; }
      setMentionQuery(q);
    }
  };

  return (
    <>
      <div className="relative">
        {/* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions */}
        <div
          ref={node => { ref.current = node; editorRef?.(node); }}
          contentEditable
          suppressContentEditableWarning
          className="prose prose-sm dark:prose-invert max-w-none min-h-[2rem] rounded-lg px-2 py-1 -mx-2 -my-1 focus:outline-none focus:ring-2 focus:ring-primary-200 dark:focus:ring-primary-900"
          onKeyDown={handleKeyDown}
          onInput={handleInput}
          onCompositionStart={() => {
            composing.current = true;
            pendingSlash.current = false;
            pendingMention.current = false;
          }}
          onCompositionEnd={() => {
            composing.current = false;
            const el = ref.current;
            if (!el) return;
            setEmpty(el.textContent?.trim() === '');
            scheduleCommit();
          }}
          onBlur={() => {
            if (commitTimer.current) clearTimeout(commitTimer.current);
            closeMenu();
            closeMentionMenu();
            commit();
          }}
        />
        {empty && placeholder && (
          <span className="pointer-events-none absolute left-2 top-1 -mx-2 -my-1 px-2 py-1 text-sm text-gray-400 select-none">
            {placeholder}
          </span>
        )}
      </div>
      {slash && (
        <SlashMenuPanel
          position={slash.position}
          items={filtered}
          activeIndex={activeIndex}
          onHover={setActiveIndex}
          onSelect={selectItem}
        />
      )}
      {mention && (
        <MentionMenuPanel
          position={mention.position}
          items={mentionItems}
          activeIndex={mentionActiveIndex}
          onHover={setMentionActiveIndex}
          onSelect={selectMentionItem}
        />
      )}
    </>
  );
}

function stripText(htmlStr: string): string {
  if (typeof window === 'undefined') return htmlStr;
  const div = document.createElement('div');
  div.innerHTML = htmlStr;
  return (div.textContent ?? '').trim();
}
