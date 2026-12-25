'use client';

import { useState } from 'react';
import { InlinePatchCopilot, type PageWorkflowAdapter, type PatchReviewAdapter } from '@/components/miniProgram/AiGeneratePanel';
import { useAiComplete } from '@/lib/hooks/useAi';
import { applyPagePatch, buildPagePatchRequest, describePageOperation, isEditablePageBlock, parsePageProposal, previewPagePatch, type PageAiDocument, type PagePatchOperation } from '@/lib/projectPage/aiPatch';
import { pageBlockDef } from '@/lib/projectPage/blocks';
import { runPageWorkflow } from '../../lib/projectPage/aiWorkflow';

const pageWorkflowAdapter: PageWorkflowAdapter<PageAiDocument, PagePatchOperation> = {
  run: runPageWorkflow,
};

export const pageReviewAdapter: PatchReviewAdapter<PageAiDocument, PagePatchOperation> = {
  selected: (doc, id) => { const block = doc.config.blocks.find(item => item.id === id); return doc.insertionIndex === undefined && block && isEditablePageBlock(block) ? { name: pageBlockDef(block.kind)?.title ?? block.kind } : undefined; },
  buildRequest: buildPagePatchRequest,
  parse: parsePageProposal,
  apply: (doc, operations, selectedId) => ({ ...doc, config: applyPagePatch(doc.config, operations, selectedId, doc.insertionIndex) }),
  describe: describePageOperation,
  preview: previewPagePatch,
  copy: {
    'programs.ai.panelLabel': 'Vectra AI for this page',
    'programs.ai.conversationTitle': 'Vectra AI',
    'programs.ai.task.create': 'Draft page content',
    'programs.ai.task.change': 'Change page',
    'programs.ai.contextProgram': 'Current page content',
    'programs.ai.promptPlaceholder': 'For example, draft a project handover page with headings, a checklist and a static table.',
    'programs.ai.privacy': 'Your prompt, page title and supported content from this page are sent to your workspace AI. Other pages, attachments, records and widget settings are not included. Page content can contain sensitive information.',
    'programs.ai.sensitive': 'Supported: text, headings, lists, checklists, callouts, quotes, dividers, static tables, CRM client list (displays the live workspace client list; never invents fake client records) and unconfigured mini-program spaces. A board plan is static content; live boards are added manually with /. Program building/running, live data, links and operational actions are outside this page AI flow.',
    'programs.ai.reviewBody': 'Review changes in order. Each preview includes earlier selected changes. Applied changes autosave together. Undo restores the previous page content.',
  },
};

export default function ProjectPageAiPanel({ document, revision, selectedId, onApply, onClose }: {
  document: PageAiDocument;
  revision: number;
  selectedId: string | null;
  onApply: (operations: PagePatchOperation[], baseRevision: number, target: string | null) => string | null;
  onClose: () => void;
}) {
  const [initialTask] = useState<'create' | 'change'>(() => document.insertionIndex !== undefined || !document.config.blocks.length ? 'create' : 'change');
  const adapter: typeof pageReviewAdapter = document.insertionIndex === undefined ? pageReviewAdapter : {
    ...pageReviewAdapter, tasks: ['create'], copy: { ...pageReviewAdapter.copy,
      'programs.ai.task.create': 'Create one filled block', 'programs.ai.contextProgram': `New block at position ${document.insertionIndex + 1}`,
      'programs.ai.promptPlaceholder': 'Describe the block and the content you want it to contain.',
    },
  };
  return <InlinePatchCopilot config={document} revision={revision} selectedId={selectedId}
    initialTask={initialTask} adapter={adapter} pageWorkflow={pageWorkflowAdapter} presentation="page"
    capability={useAiComplete()} onApply={onApply} onClose={onClose}
    contextLabel={`Destination: ${document.title || 'Untitled'}`} />;
}
