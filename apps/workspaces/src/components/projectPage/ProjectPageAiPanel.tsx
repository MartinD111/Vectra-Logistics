'use client';

import { useState } from 'react';
import { InlinePatchCopilot, type PatchReviewAdapter } from '@/components/miniProgram/AiGeneratePanel';
import { useAiComplete } from '@/lib/hooks/useAi';
import { applyPagePatch, buildPagePatchRequest, describePageOperation, isAiPageKind, parsePageProposal, type PageAiDocument, type PagePatchOperation } from '@/lib/projectPage/aiPatch';
import { pageBlockDef } from '@/lib/projectPage/blocks';

export const pageReviewAdapter: PatchReviewAdapter<PageAiDocument, PagePatchOperation> = {
  selected: (doc, id) => { const block = doc.config.blocks.find(item => item.id === id); return block && isAiPageKind(block.kind) ? { name: pageBlockDef(block.kind)?.title ?? block.kind } : undefined; },
  buildRequest: buildPagePatchRequest,
  parse: parsePageProposal,
  apply: (doc, operations, selectedId) => ({ ...doc, config: applyPagePatch(doc.config, operations, selectedId) }),
  describe: describePageOperation,
  copy: {
    'programs.ai.panelLabel': 'Vectra AI for this page',
    'programs.ai.conversationTitle': 'Vectra AI',
    'programs.ai.task.create': 'Draft page content',
    'programs.ai.task.change': 'Change page',
    'programs.ai.contextProgram': 'Current page content',
    'programs.ai.promptPlaceholder': 'For example, draft a project handover page with headings, a checklist and a static table.',
    'programs.ai.privacy': 'Your prompt, page title and supported content from this page are sent to your workspace AI. Other pages, attachments, records and widget settings are not included. Page content can contain sensitive information.',
    'programs.ai.sensitive': 'Supported: text, headings, lists, checklists, callouts, quotes, dividers and static tables. Live data views, links, embedded content and operational actions are not supported by this AI flow.',
    'programs.ai.reviewBody': 'Nothing has been applied. Review and explicitly accept or reject these changes. Accepted changes autosave through this page; Undo restores the previous content. Save now completes pending saves.',
  },
};

export default function ProjectPageAiPanel({ document, revision, selectedId, onApply, onClose }: {
  document: PageAiDocument;
  revision: number;
  selectedId: string | null;
  onApply: (operations: PagePatchOperation[], baseRevision: number, target: string | null) => string | null;
  onClose: () => void;
}) {
  const [initialTask] = useState<'create' | 'change'>(() => document.config.blocks.length ? 'change' : 'create');
  return <InlinePatchCopilot config={document} revision={revision} selectedId={selectedId}
    initialTask={initialTask} adapter={pageReviewAdapter}
    capability={useAiComplete()} onApply={onApply} onClose={onClose}
    contextLabel={`Destination: ${document.title || 'Untitled'} · Project ${document.projectId} · Page ${document.pageId}`} />;
}
