'use client';

import { useState } from 'react';
import { Bell, Blocks, Plus, Search, Truck, X, Zap } from 'lucide-react';
import { WorkflowNode } from './WorkflowBuilder';

const AVAILABLE_NODES: Omit<WorkflowNode, 'id'>[] = [
  {
    type: 'action',
    kind: 'action.program.run',
    title: 'Run Mini Program',
    description: 'Run a calculation manually from saved inputs with execution history.',
    icon: Blocks,
    iconColor: 'text-vx-accent',
    iconBg: 'bg-vx-accent-soft',
    config: {},
  },
  {
    type: 'trigger',
    kind: 'trigger.manual',
    title: 'Manual Trigger',
    description: 'Starts when a dispatcher clicks Run Now.',
    icon: Zap,
    iconColor: 'text-vx-risk-a-fg',
    iconBg: 'bg-vx-risk-a-bg',
    config: {},
  },
  {
    type: 'trigger',
    kind: 'trigger.dispatch',
    title: 'Dispatch Event',
    description: 'Runs automatically when a load is assigned, dispatched, completed, or triggers an exception.',
    icon: Truck,
    iconColor: 'text-vx-st-assigned-fg',
    iconBg: 'bg-vx-st-assigned-bg',
    config: { event_name: 'dispatch.load.assigned' },
  },
  {
    type: 'action',
    kind: 'action.notification.create',
    title: 'Create Notification',
    description: 'Creates a durable in-app notification for yourself.',
    icon: Bell,
    iconColor: 'text-vx-st-transit-fg',
    iconBg: 'bg-vx-st-transit-bg',
    config: { title: 'Workflow ran', body: 'Manual workflow completed.', target: 'self' },
  },
];

interface Props {
  isOpen: boolean;
  onSelectNode: (node: Omit<WorkflowNode, 'id'>) => void;
  onClose: () => void;
}

export default function NodeSidebar({ isOpen, onSelectNode, onClose }: Props) {
  const [searchTerm, setSearchTerm] = useState('');

  if (!isOpen) return null;

  const filteredNodes = AVAILABLE_NODES.filter((node) => node.title.toLowerCase().includes(searchTerm.toLowerCase()));
  const triggers = filteredNodes.filter((node) => node.type === 'trigger');
  const actions = filteredNodes.filter((node) => node.type === 'action');

  return (
    <div className="w-full lg:w-80 shrink-0 bg-vx-surface border-b lg:border-b-0 lg:border-r border-vx-line text-vx-ink flex flex-col h-auto lg:h-full z-20 shadow-vx-1 lg:shadow-none">
      <div className="p-4 border-b border-vx-line flex items-center justify-between">
        <h2 className="text-vx-heading font-semibold text-vx-ink">Tool Palette</h2>
        <button
          type="button"
          aria-label="Close tool palette"
          onClick={onClose}
          className="inline-flex min-h-11 min-w-11 items-center justify-center text-vx-ink-2 hover:text-vx-ink rounded-vx-md hover:bg-vx-surface-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vx-accent transition"
        >
          <X className="w-5 h-5" aria-hidden="true" />
        </button>
      </div>

      <div className="p-4 border-b border-vx-line">
        <div className="relative">
          <Search className="w-4 h-4 text-vx-ink-3 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
          <input
            type="text"
            aria-label="Search modules"
            placeholder="Search modules…"
            value={searchTerm}
            onChange={(event) => setSearchTerm(event.target.value)}
            className="w-full min-h-11 bg-vx-surface-2 border border-vx-line-strong rounded-vx-md py-2 pl-9 pr-4 text-vx-body text-vx-ink placeholder:text-vx-ink-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vx-accent transition"
          />
        </div>
      </div>

      <div className="flex-1 max-h-72 lg:max-h-none overflow-y-auto p-4 space-y-6">
        {triggers.length > 0 && (
          <div>
            <h3 className="text-vx-label font-semibold uppercase text-vx-ink-2 mb-3 ml-1">Triggers</h3>
            <div className="space-y-2">
              {triggers.map((node) => (
                <NodeDraggableCard key={node.kind} node={node} onClick={() => onSelectNode(node)} />
              ))}
            </div>
          </div>
        )}

        {actions.length > 0 && (
          <div>
            <h3 className="text-vx-label font-semibold uppercase text-vx-ink-2 mb-3 ml-1">Actions</h3>
            <div className="space-y-2">
              {actions.map((node) => (
                <NodeDraggableCard key={node.kind} node={node} onClick={() => onSelectNode(node)} />
              ))}
            </div>
          </div>
        )}

        {triggers.length === 0 && actions.length === 0 && (
          <p className="px-1 text-vx-label text-vx-ink-2">No modules match your search.</p>
        )}
      </div>
    </div>
  );
}

function NodeDraggableCard({ node, onClick }: { node: Omit<WorkflowNode, 'id'>; onClick: () => void }) {
  const Icon = node.icon;
  return (
    <button
      type="button"
      onClick={onClick}
      className="w-full min-h-11 text-left p-3 bg-vx-surface border border-vx-line rounded-vx-md hover:border-vx-accent hover:bg-vx-surface-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vx-accent transition-all group relative flex items-start gap-3"
    >
      <div className={`w-10 h-10 rounded-vx-md flex items-center justify-center flex-shrink-0 ${node.iconBg} ${node.iconColor}`}>
        <Icon className="w-5 h-5" aria-hidden="true" />
      </div>
      <div className="min-w-0 pr-7">
        <h4 className="font-semibold text-vx-ink text-vx-body mb-0.5 group-hover:text-vx-accent transition-colors">{node.title}</h4>
        <p className="text-vx-label text-vx-ink-2 line-clamp-2 leading-tight">{node.description}</p>
      </div>
      <div className="absolute top-1/2 -translate-y-1/2 right-3 opacity-0 group-hover:opacity-100 transition-opacity" aria-hidden="true">
        <div className="w-6 h-6 rounded-vx-full bg-vx-surface-2 border border-vx-line flex items-center justify-center text-vx-ink-2">
          <Plus className="w-4 h-4" />
        </div>
      </div>
    </button>
  );
}
