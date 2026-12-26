'use client';

import { useEffect, useState } from 'react';
import NodeSidebar from '@/components/automations/NodeSidebar';
import { Workflow, WorkflowGraphV1 } from '@/lib/api/workflows.api';
import { projectsApi } from '@/lib/api/projects.api';
import {
  ArrowDown,
  Bell,
  Blocks,
  LucideIcon,
  MoreHorizontal,
  Plus,
  Settings,
  Truck,
  X,
  Zap,
} from 'lucide-react';
import { VxBadge, VxButton } from '@vectra/ui';

export type NodeType = 'trigger' | 'action';
export type WorkflowNodeKind = 'trigger.manual' | 'trigger.dispatch' | 'action.notification.create' | 'action.program.run';

export interface WorkflowNode {
  id: string;
  type: NodeType;
  kind: WorkflowNodeKind;
  title: string;
  description: string;
  icon: LucideIcon;
  iconColor: string;
  iconBg: string;
  config: {
    program_id?: string;
    title?: string;
    body?: string;
    target?: 'self';
    event_name?:
      | 'dispatch.load.assigned'
      | 'dispatch.load.dispatched'
      | 'dispatch.load.completed'
      | 'dispatch.exception.alert'
      | 'dispatch.*';
  };
}

const defaultNodes: WorkflowNode[] = [
  {
    id: 'trigger-1',
    type: 'trigger',
    kind: 'trigger.manual',
    title: 'Manual Trigger',
    description: 'Runs when a dispatcher clicks Run Now.',
    icon: Zap,
    iconColor: 'text-vx-risk-a-fg',
    iconBg: 'bg-vx-risk-a-bg',
    config: {},
  },
  {
    id: 'notify-1',
    type: 'action',
    kind: 'action.notification.create',
    title: 'Create Notification',
    description: 'Sends an in-app notification to the current user.',
    icon: Bell,
    iconColor: 'text-vx-st-transit-fg',
    iconBg: 'bg-vx-st-transit-bg',
    config: { title: 'Workflow ran', body: 'Manual workflow completed.', target: 'self' },
  },
];

export function nodesFromWorkflow(workflow: Workflow | null): WorkflowNode[] {
  if (!workflow) return defaultNodes;
  const dispatchTrigger = workflow.graph.nodes.find((n) => n.kind === 'trigger.dispatch');
  const manualTrigger = workflow.graph.nodes.find((n) => n.kind === 'trigger.manual');
  const action = workflow.graph.nodes.find((n) => n.kind === 'action.notification.create' || n.kind === 'action.program.run');

  const triggerNode: WorkflowNode = dispatchTrigger
    ? {
        id: dispatchTrigger.id,
        type: 'trigger',
        kind: 'trigger.dispatch',
        title: 'Dispatch Event',
        description: 'Runs on dispatch event emission.',
        icon: Truck,
        iconColor: 'text-vx-st-assigned-fg',
        iconBg: 'bg-vx-st-assigned-bg',
        config: { event_name: dispatchTrigger.config.event_name },
      }
    : {
        id: manualTrigger?.id || 'trigger-1',
        type: 'trigger',
        kind: 'trigger.manual',
        title: 'Manual Trigger',
        description: 'Runs when a dispatcher clicks Run Now.',
        icon: Zap,
        iconColor: 'text-vx-risk-a-fg',
        iconBg: 'bg-vx-risk-a-bg',
        config: {},
      };

  const actionNode: WorkflowNode = action?.kind === 'action.program.run'
    ? {
        id: action.id,
        type: 'action',
        kind: 'action.program.run',
        title: 'Run Mini Program',
        description: 'Selected input snapshot → calculation → saved result.',
        icon: Blocks,
        iconColor: 'text-vx-accent',
        iconBg: 'bg-vx-accent-soft',
        config: action.config,
      }
    : {
        id: action?.id || 'notify-1',
        type: 'action',
        kind: 'action.notification.create',
        title: 'Create Notification',
        description: 'Sends an in-app notification to the current user.',
        icon: Bell,
        iconColor: 'text-vx-st-transit-fg',
        iconBg: 'bg-vx-st-transit-bg',
        config: action?.kind === 'action.notification.create' ? action.config : { title: 'Workflow ran', body: 'Manual workflow completed.', target: 'self' },
      };

  return [triggerNode, actionNode];
}

export function builderGraphFromState(nodes: WorkflowNode[]): WorkflowGraphV1 {
  const dispatchTrigger = nodes.find((node) => node.kind === 'trigger.dispatch');
  const manualTrigger = nodes.find((node) => node.kind === 'trigger.manual');
  const program = nodes.find(node => node.kind === 'action.program.run');
  if (program) {
    if (dispatchTrigger || !manualTrigger) throw new Error('Mini program potrebuje ročni sprožilec.');
    if (!program.config.program_id) throw new Error('Izberi mini program.');
    return { version: 1, nodes: [
      { id: manualTrigger.id, kind: 'trigger.manual', config: {} },
      { id: program.id, kind: 'action.program.run', config: { program_id: program.config.program_id } },
    ], edges: [{ from: manualTrigger.id, to: program.id }] };
  }
  const action = nodes.find((node) => node.kind === 'action.notification.create') ?? defaultNodes[1];

  if (dispatchTrigger) {
    return {
      version: 1,
      nodes: [
        {
          id: dispatchTrigger.id,
          kind: 'trigger.dispatch',
          config: {
            event_name: dispatchTrigger.config.event_name || 'dispatch.load.assigned',
          },
        },
        {
          id: action.id,
          kind: 'action.notification.create',
          config: {
            title: action.config.title || 'Dispatch Alert',
            body: action.config.body || undefined,
            target: 'self',
          },
        },
      ],
      edges: [{ from: dispatchTrigger.id, to: action.id }],
    };
  }

  const trigger = manualTrigger ?? defaultNodes[0];
  return {
    version: 1,
    nodes: [
      { id: trigger.id, kind: 'trigger.manual', config: {} },
      {
        id: action.id,
        kind: 'action.notification.create',
        config: {
          title: action.config.title || 'Workflow ran',
          body: action.config.body || undefined,
          target: 'self',
        },
      },
    ],
    edges: [{ from: trigger.id, to: action.id }],
  };
}

interface Props {
  workflow: Workflow | null;
  nodes: WorkflowNode[];
  onNodesChange: (nodes: WorkflowNode[]) => void;
}

export default function WorkflowBuilder({ workflow, nodes, onNodesChange }: Props) {
  const [selectedNode, setSelectedNode] = useState<string | null>('notify-1');
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [programs, setPrograms] = useState<{ id: string; name: string }[]>([]);
  const [programError, setProgramError] = useState('');
  const [programReload, setProgramReload] = useState(0);

  useEffect(() => {
    let live = true;
    setProgramError('');
    void projectsApi.navigationSummary().then(value => { if (live) setPrograms(value.programs); })
      .catch(error => { if (live) setProgramError(error instanceof Error ? error.message : 'Unable to load mini programs.'); });
    return () => { live = false; };
  }, [programReload]);

  useEffect(() => {
    const loaded = nodesFromWorkflow(workflow);
    onNodesChange(loaded);
    setSelectedNode(loaded.find(node => node.type === 'action')?.id ?? null);
  }, [workflow, onNodesChange]);

  function updateActionConfig(key: 'title' | 'body', value: string) {
    onNodesChange(nodes.map((node) => (
      node.kind === 'action.notification.create'
        ? { ...node, config: { ...node.config, [key]: value, target: 'self' } }
        : node
    )));
  }

  function updateTriggerConfig(key: 'event_name', value: NonNullable<WorkflowNode['config']['event_name']>) {
    onNodesChange(
      nodes.map((node) =>
        node.kind === 'trigger.dispatch'
          ? { ...node, config: { ...node.config, [key]: value } }
          : node
      )
    );
  }

  const selected = nodes.find((node) => node.id === selectedNode);

  return (
    <div className="flex-1 flex min-w-0 flex-col lg:flex-row overflow-y-auto lg:overflow-hidden bg-vx-canvas text-vx-ink">
      <NodeSidebar
        isOpen={isSidebarOpen}
        onSelectNode={(node) => {
          if (node.type === 'trigger') {
            const nonTriggers = nodes.filter((n) => n.type !== 'trigger');
            const newNode: WorkflowNode = {
              ...node,
              id: `${node.kind}-${Date.now()}`,
              type: 'trigger',
              kind: node.kind as WorkflowNodeKind,
            };
            onNodesChange([newNode, ...nonTriggers]);
            setSelectedNode(newNode.id);
          } else {
            if (!nodes.some((existing) => existing.kind === node.kind)) {
              const newNode: WorkflowNode = {
                ...node,
                id: `${node.kind}-${Date.now()}`,
                type: 'action',
                kind: node.kind as WorkflowNodeKind,
              };
              onNodesChange([...nodes.filter(item => item.type !== 'action'), newNode]);
              setSelectedNode(newNode.id);
            }
          }
        }}
        onClose={() => setIsSidebarOpen(false)}
      />

      <div
        className="flex-1 min-w-0 min-h-[20rem] bg-vx-canvas relative overflow-y-auto overflow-x-hidden WorkflowCanvas p-4 lg:p-8 pb-12 lg:pb-32 flex justify-center"
        style={{ backgroundImage: 'radial-gradient(circle, var(--vx-line-strong) 1px, transparent 1px)', backgroundSize: '24px 24px' }}
      >
        {!isSidebarOpen && (
          <VxButton
            variant="secondary"
            size="lg"
            className="fixed bottom-6 left-6 z-20 min-h-11 shadow-vx-2"
            leftIcon={<Plus className="w-5 h-5" aria-hidden="true" />}
            onClick={() => setIsSidebarOpen(true)}
          >
            Tool Palette
          </VxButton>
        )}

        <div className="flex flex-col items-center w-full max-w-2xl relative z-10 pt-12">
          {nodes.map((node, index) => {
            const Icon = node.icon;
            const isSelected = selectedNode === node.id;
            return (
              <div key={node.id} className="flex flex-col items-center w-full relative">
                <div
                  onClick={() => setSelectedNode(node.id)}
                  role="button"
                  tabIndex={0}
                  aria-label={`Configure: ${node.title}`}
                  aria-pressed={isSelected}
                  onKeyDown={event => {
                    if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setSelectedNode(node.id); }
                  }}
                  className={`w-full max-w-md bg-vx-surface rounded-vx-lg border-2 transition-all cursor-pointer relative group focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vx-accent
                    ${isSelected ? 'border-vx-accent shadow-vx-2' : 'border-vx-line hover:border-vx-line-strong hover:shadow-vx-1'}`}
                >
                  <VxBadge
                    variant={node.type === 'trigger' ? 'accent' : 'neutral'}
                    className={`absolute -top-3 left-6 uppercase border ${
                      node.type === 'trigger'
                        ? 'bg-vx-risk-a-bg text-vx-risk-a-fg border-vx-risk-a-dot'
                        : 'bg-vx-st-assigned-bg text-vx-st-assigned-fg border-vx-st-assigned-dot'
                    }`}
                  >
                    {node.type}
                  </VxBadge>

                  {node.type !== 'trigger' && (
                    <button
                      type="button"
                      aria-label={`Remove ${node.title}`}
                      onClick={(event) => {
                        event.stopPropagation();
                        onNodesChange(nodes.filter((item) => item.id !== node.id));
                        setSelectedNode(null);
                      }}
                      className="absolute -top-4 -right-4 min-h-11 min-w-11 bg-vx-surface border border-vx-line rounded-vx-full flex items-center justify-center text-vx-ink-2 hover:text-vx-danger hover:border-vx-danger shadow-vx-1 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vx-accent transition-opacity z-10"
                    >
                      <X className="w-4 h-4" aria-hidden="true" />
                    </button>
                  )}

                  <div className="p-5 flex items-start gap-4">
                    <div className={`w-12 h-12 rounded-vx-md flex items-center justify-center flex-shrink-0 ${node.iconBg} ${node.iconColor}`}>
                      <Icon className="w-6 h-6" aria-hidden="true" />
                    </div>
                    <div className="flex-1 mt-0.5 min-w-0">
                      <h4 className="font-semibold text-vx-ink text-vx-heading leading-tight mb-1 flex items-center justify-between gap-2">
                        <span>{node.title}</span>
                        <MoreHorizontal className="w-4 h-4 text-vx-ink-3 shrink-0" aria-hidden="true" />
                      </h4>
                      <p className="text-vx-label font-medium text-vx-ink-2 line-clamp-2">{node.description}</p>
                    </div>
                  </div>

                  {isSelected && (
                    <div className="bg-vx-surface-2 p-3 border-t border-vx-line rounded-b-vx-lg flex items-center justify-between text-vx-label font-semibold text-vx-ink-2">
                      <span className="flex items-center gap-1.5">
                        <Settings className="w-3.5 h-3.5" aria-hidden="true" /> Configured for MVP
                      </span>
                    </div>
                  )}
                </div>

                {index < nodes.length - 1 && (
                  <div className="flex flex-col items-center" aria-hidden="true">
                    <div className="h-4 w-px bg-vx-line-strong" />
                    <div className="w-7 h-7 rounded-vx-full flex items-center justify-center bg-vx-surface border-2 border-vx-line-strong text-vx-ink-2 z-10">
                      <ArrowDown className="w-3.5 h-3.5" />
                    </div>
                    <div className="h-4 w-px bg-vx-line-strong" />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {selected?.kind === 'action.notification.create' && (
        <div className="w-full lg:w-80 shrink-0 bg-vx-surface border-t lg:border-t-0 lg:border-l border-vx-line p-5 space-y-4">
          <div>
            <h2 className="text-vx-heading font-semibold text-vx-ink">Notification Action</h2>
            <p className="text-vx-label text-vx-ink-2 mt-1">Target is fixed to the current signed-in user for the MVP.</p>
          </div>
          <label className="block">
            <span className="text-vx-label font-semibold uppercase text-vx-ink-2">Title</span>
            <input
              value={selected.config.title ?? ''}
              onChange={(event) => updateActionConfig('title', event.target.value)}
              className="mt-1 min-h-11 w-full bg-vx-surface-2 border border-vx-line-strong rounded-vx-md py-2 px-3 text-vx-body text-vx-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vx-accent"
            />
          </label>
          <label className="block">
            <span className="text-vx-label font-semibold uppercase text-vx-ink-2">Body</span>
            <textarea
              value={selected.config.body ?? ''}
              onChange={(event) => updateActionConfig('body', event.target.value)}
              rows={5}
              className="mt-1 w-full bg-vx-surface-2 border border-vx-line-strong rounded-vx-md py-2 px-3 text-vx-body text-vx-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vx-accent"
            />
          </label>
        </div>
      )}

      {selected?.kind === 'action.program.run' && (
        <div className="w-full lg:w-80 shrink-0 bg-vx-surface border-t lg:border-t-0 lg:border-l border-vx-line p-5 space-y-4 overflow-y-auto">
          <h2 className="text-vx-heading font-semibold text-vx-ink">Mini Program</h2>
          <label className="block text-vx-label font-semibold uppercase text-vx-ink-2">
            Selected program
            <select
              value={selected.config.program_id ?? ''}
              onChange={event => onNodesChange(nodes.map(node => node.id === selected.id ? { ...node, config: { program_id: event.target.value } } : node))}
              className="mt-2 min-h-11 w-full rounded-vx-md border border-vx-line-strong bg-vx-surface-2 p-2 text-vx-body font-normal normal-case text-vx-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vx-accent"
            >
              <option value="">Select mini program</option>
              {programs.map(program => <option key={program.id} value={program.id}>{program.name}</option>)}
            </select>
          </label>
          {programError && (
            <div role="alert" className="text-vx-label text-vx-danger">
              {programError}{' '}
              <button
                type="button"
                onClick={() => setProgramReload(value => value + 1)}
                className="inline-flex min-h-11 items-center underline font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vx-accent"
              >
                Retry loading
              </button>
            </div>
          )}
          <p className="text-vx-label text-vx-ink-2">
            When executed, select a saved input snapshot. Its program version and data are used, and evaluation runs in the browser.
          </p>
        </div>
      )}

      {selected?.kind === 'trigger.dispatch' && (
        <div className="w-full lg:w-80 shrink-0 bg-vx-surface border-t lg:border-t-0 lg:border-l border-vx-line p-5 space-y-4">
          <div>
            <h2 className="text-vx-heading font-semibold text-vx-ink">Dispatch Event Trigger</h2>
            <p className="text-vx-label text-vx-ink-2 mt-1">
              Fires automatically when a dispatch event is published via the outbox engine.
            </p>
          </div>
          <label className="block">
            <span className="text-vx-label font-semibold uppercase text-vx-ink-2">Event Subscription</span>
            <select
              value={selected.config.event_name ?? 'dispatch.load.assigned'}
              onChange={(event) => updateTriggerConfig('event_name', event.target.value as NonNullable<WorkflowNode['config']['event_name']>)}
              className="mt-1 min-h-11 w-full bg-vx-surface-2 border border-vx-line-strong rounded-vx-md py-2 px-3 text-vx-body text-vx-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vx-accent"
            >
              <option value="dispatch.load.assigned">Load Assigned (Equipment Attached)</option>
              <option value="dispatch.load.dispatched">Load Dispatched (In Transit)</option>
              <option value="dispatch.load.completed">Load Completed (Delivered)</option>
              <option value="dispatch.exception.alert">Dispatch Exception Alert</option>
              <option value="dispatch.*">Any Dispatch Event (dispatch.*)</option>
            </select>
          </label>

          <div className="pt-2 border-t border-vx-line">
            <span className="text-vx-label font-semibold uppercase text-vx-ink-2 block mb-2">Available Template Variables</span>
            <p className="text-vx-label text-vx-ink-2 mb-2.5">
              Click a variable to insert into the notification action body:
            </p>
            <div className="flex flex-wrap gap-1.5">
              {[
                '{{load_number}}',
                '{{carrier_name}}',
                '{{driver_name}}',
                '{{tractor_plate}}',
                '{{trailer_plate}}',
                '{{exception_type}}',
                '{{severity}}',
                '{{location}}',
              ].map((pill) => (
                <button
                  key={pill}
                  type="button"
                  onClick={() => {
                    const actionNode = nodes.find((n) => n.kind === 'action.notification.create');
                    if (actionNode) {
                      const curBody = actionNode.config.body || '';
                      updateActionConfig('body', curBody ? `${curBody} ${pill}` : pill);
                    }
                  }}
                  className="min-h-11 px-2.5 py-1.5 bg-vx-accent-soft hover:brightness-95 text-vx-accent font-mono text-vx-label rounded-vx-sm border border-vx-line transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vx-accent"
                  title="Click to append to notification body"
                >
                  {pill}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
