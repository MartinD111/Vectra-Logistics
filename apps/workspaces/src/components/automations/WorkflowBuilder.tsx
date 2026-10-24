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
    iconColor: 'text-yellow-500',
    iconBg: 'bg-yellow-100 dark:bg-yellow-900/30',
    config: {},
  },
  {
    id: 'notify-1',
    type: 'action',
    kind: 'action.notification.create',
    title: 'Create Notification',
    description: 'Sends an in-app notification to the current user.',
    icon: Bell,
    iconColor: 'text-blue-500',
    iconBg: 'bg-blue-100 dark:bg-blue-900/30',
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
        iconColor: 'text-indigo-500',
        iconBg: 'bg-indigo-100 dark:bg-indigo-900/30',
        config: { event_name: dispatchTrigger.config.event_name },
      }
    : {
        id: manualTrigger?.id || 'trigger-1',
        type: 'trigger',
        kind: 'trigger.manual',
        title: 'Manual Trigger',
        description: 'Runs when a dispatcher clicks Run Now.',
        icon: Zap,
        iconColor: 'text-yellow-500',
        iconBg: 'bg-yellow-100 dark:bg-yellow-900/30',
        config: {},
      };

  const actionNode: WorkflowNode = action?.kind === 'action.program.run' ? {
    id: action.id, type: 'action', kind: 'action.program.run', title: 'Zaženi mini program',
    description: 'Izbrani vhodni posnetek → izračun → shranjen rezultat.', icon: Blocks,
    iconColor: 'text-primary-500', iconBg: 'bg-primary-50 dark:bg-primary-900/30', config: action.config,
  } : {
    id: action?.id || 'notify-1',
    type: 'action',
    kind: 'action.notification.create',
    title: 'Create Notification',
    description: 'Sends an in-app notification to the current user.',
    icon: Bell,
    iconColor: 'text-blue-500',
    iconBg: 'bg-blue-100 dark:bg-blue-900/30',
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
      .catch(error => { if (live) setProgramError(error instanceof Error ? error.message : 'Programov ni mogoče naložiti.'); });
    return () => { live = false; };
  }, [programReload]);

  useEffect(() => {
    const loaded = nodesFromWorkflow(workflow);
    onNodesChange(loaded);
    setSelectedNode(loaded.find(node => node.type === 'action')?.id ?? null);
  }, [workflow, onNodesChange]);

  useEffect(() => {
    const style = document.createElement('style');
    style.textContent = `
      .custom-grid-pattern {
        background-image: radial-gradient(circle, #e2e8f0 1px, transparent 1px);
        background-size: 24px 24px;
      }
      .dark .custom-grid-pattern {
        background-image: radial-gradient(circle, #334155 1px, transparent 1px);
      }
    `;
    document.head.appendChild(style);
    return () => { document.head.removeChild(style); };
  }, []);

  function updateActionConfig(key: 'title' | 'body', value: string) {
    onNodesChange(nodes.map((node) => (
      node.kind === 'action.notification.create'
        ? { ...node, config: { ...node.config, [key]: value, target: 'self' } }
        : node
    )));
  }

  function updateTriggerConfig(key: 'event_name', value: string) {
    onNodesChange(
      nodes.map((node) =>
        node.kind === 'trigger.dispatch'
          ? { ...node, config: { ...node.config, [key]: value as any } }
          : node
      )
    );
  }

  const selected = nodes.find((node) => node.id === selectedNode);

  return (
    <div className="flex-1 flex min-w-0 flex-col lg:flex-row overflow-y-auto lg:overflow-hidden">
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

      <div className="flex-1 min-w-0 min-h-[20rem] bg-gray-50/30 dark:bg-dark-bg/50 relative overflow-y-auto overflow-x-hidden WorkflowCanvas p-4 lg:p-8 pb-12 lg:pb-32 flex justify-center custom-grid-pattern">
        {!isSidebarOpen && (
          <button onClick={() => setIsSidebarOpen(true)} className="fixed bottom-6 left-6 z-20 bg-white dark:bg-dark-card shadow-lg border border-gray-200 dark:border-dark-border text-gray-700 dark:text-gray-300 rounded-lg px-4 py-3 font-bold text-sm flex items-center gap-2 hover:bg-gray-50 dark:hover:bg-slate-800 transition">
            <Plus className="w-5 h-5" /> Tool Palette
          </button>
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
                  aria-label={`Nastavitve: ${node.title}`}
                  aria-pressed={isSelected}
                  onKeyDown={event => {
                    if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setSelectedNode(node.id); }
                  }}
                  className={`w-full max-w-md bg-white dark:bg-dark-card rounded-lg border-2 transition-all cursor-pointer shadow-sm relative group
                    ${isSelected ? 'border-primary-500 shadow-md ring-4 ring-primary-500/10' : 'border-gray-200 dark:border-dark-border hover:border-gray-300 dark:hover:border-slate-600 hover:shadow-md'}`}
                >
                  <div className={`absolute -top-3 left-6 px-3 py-0.5 rounded-full text-[10px] font-black uppercase border
                    ${node.type === 'trigger' ? 'bg-yellow-50 text-yellow-700 border-yellow-200 dark:bg-yellow-900/40 dark:text-yellow-400 dark:border-yellow-800/50' : 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-900/40 dark:text-blue-400 dark:border-blue-800/50'}`}>
                    {node.type}
                  </div>

                  {node.type !== 'trigger' && (
                    <button
                      onClick={(event) => {
                        event.stopPropagation();
                        onNodesChange(nodes.filter((item) => item.id !== node.id));
                        setSelectedNode(null);
                      }}
                      className="absolute -top-3 -right-3 w-7 h-7 bg-white dark:bg-dark-card border border-gray-200 dark:border-dark-border rounded-full flex items-center justify-center text-gray-400 hover:text-red-500 hover:border-red-500 shadow-sm opacity-0 group-hover:opacity-100 transition-opacity z-10"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}

                  <div className="p-5 flex items-start gap-4">
                    <div className={`w-12 h-12 rounded-lg flex items-center justify-center flex-shrink-0 ${node.iconBg} ${node.iconColor}`}>
                      <Icon className="w-6 h-6" />
                    </div>
                    <div className="flex-1 mt-0.5 min-w-0">
                      <h4 className="font-bold text-gray-900 dark:text-white text-base leading-tight mb-1 flex items-center justify-between">
                        {node.title}
                        <MoreHorizontal className="w-4 h-4 text-gray-300 dark:text-slate-600" />
                      </h4>
                      <p className="text-xs font-medium text-gray-500 line-clamp-2">{node.description}</p>
                    </div>
                  </div>

                  {isSelected && (
                    <div className="bg-gray-50 dark:bg-slate-800/50 p-3 border-t border-gray-100 dark:border-dark-border rounded-b-lg flex items-center justify-between text-xs font-semibold text-gray-500">
                      <span className="flex items-center gap-1.5"><Settings className="w-3.5 h-3.5" /> Configured for MVP</span>
                    </div>
                  )}
                </div>

                {index < nodes.length - 1 && (
                  <div className="flex flex-col items-center">
                    <div className="h-4 w-px bg-gray-300 dark:bg-slate-600"></div>
                    <div className="w-7 h-7 rounded-full flex items-center justify-center bg-white dark:bg-dark-card border-2 border-gray-300 dark:border-slate-600 text-gray-400 z-10">
                      <ArrowDown className="w-3.5 h-3.5" />
                    </div>
                    <div className="h-4 w-px bg-gray-300 dark:bg-slate-600"></div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {selected?.kind === 'action.notification.create' && (
        <div className="w-full lg:w-80 shrink-0 bg-white dark:bg-dark-card border-l border-gray-200 dark:border-dark-border p-5 space-y-4">
          <div>
            <h2 className="font-black text-gray-900 dark:text-white">Notification Action</h2>
            <p className="text-xs text-gray-500 mt-1">Target is fixed to the current signed-in user for the MVP.</p>
          </div>
          <label className="block">
            <span className="text-xs font-bold uppercase text-gray-500">Title</span>
            <input
              value={selected.config.title ?? ''}
              onChange={(event) => updateActionConfig('title', event.target.value)}
              className="mt-1 w-full bg-gray-50 dark:bg-slate-900 border border-gray-200 dark:border-slate-700 rounded-lg py-2 px-3 text-sm focus:ring-2 focus:ring-primary-500 dark:text-white"
            />
          </label>
          <label className="block">
            <span className="text-xs font-bold uppercase text-gray-500">Body</span>
            <textarea
              value={selected.config.body ?? ''}
              onChange={(event) => updateActionConfig('body', event.target.value)}
              rows={5}
              className="mt-1 w-full bg-gray-50 dark:bg-slate-900 border border-gray-200 dark:border-slate-700 rounded-lg py-2 px-3 text-sm focus:ring-2 focus:ring-primary-500 dark:text-white"
            />
          </label>
        </div>
      )}

      {selected?.kind === 'action.program.run' && (
        <div className="w-full lg:w-80 shrink-0 bg-white dark:bg-dark-card border-l border-gray-200 dark:border-dark-border p-5 space-y-4 overflow-y-auto">
          <h2 className="font-bold">Mini program</h2>
          <label className="block text-sm">Izbrani program
            <select value={selected.config.program_id ?? ''} onChange={event => onNodesChange(nodes.map(node => node.id === selected.id ? { ...node, config: { program_id: event.target.value } } : node))}
              className="mt-2 w-full rounded-lg border border-gray-300 dark:border-slate-700 bg-white dark:bg-dark-bg p-2">
              <option value="">Izberi mini program</option>
              {programs.map(program => <option key={program.id} value={program.id}>{program.name}</option>)}
            </select>
          </label>
          {programError && <div role="alert" className="text-sm text-red-500">{programError} <button type="button" onClick={() => setProgramReload(value => value + 1)} className="underline">Ponovi nalaganje</button></div>}
          <p className="text-sm text-gray-500">Ob zagonu izbereš svoj shranjeni vhodni posnetek. Uporabita se njegova različica programa in podatki. Izračun teče v odprtem brskalniku.</p>
        </div>
      )}

      {selected?.kind === 'trigger.dispatch' && (
        <div className="w-full lg:w-80 shrink-0 bg-white dark:bg-dark-card border-l border-gray-200 dark:border-dark-border p-5 space-y-4">
          <div>
            <h2 className="font-black text-gray-900 dark:text-white">Dispatch Event Trigger</h2>
            <p className="text-xs text-gray-500 mt-1">
              Fires automatically when a dispatch event is published via the outbox engine.
            </p>
          </div>
          <label className="block">
            <span className="text-xs font-bold uppercase text-gray-500">Event Subscription</span>
            <select
              value={selected.config.event_name ?? 'dispatch.load.assigned'}
              onChange={(event) => updateTriggerConfig('event_name', event.target.value)}
              className="mt-1 w-full bg-gray-50 dark:bg-slate-900 border border-gray-200 dark:border-slate-700 rounded-lg py-2 px-3 text-sm focus:ring-2 focus:ring-primary-500 dark:text-white"
            >
              <option value="dispatch.load.assigned">Load Assigned (Equipment Attached)</option>
              <option value="dispatch.load.dispatched">Load Dispatched (In Transit)</option>
              <option value="dispatch.load.completed">Load Completed (Delivered)</option>
              <option value="dispatch.exception.alert">Dispatch Exception Alert</option>
              <option value="dispatch.*">Any Dispatch Event (dispatch.*)</option>
            </select>
          </label>

          <div className="pt-2 border-t border-gray-100 dark:border-dark-border">
            <span className="text-xs font-bold uppercase text-gray-500 block mb-2">Available Template Variables</span>
            <p className="text-xs text-gray-500 mb-2.5">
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
                  className="px-2 py-1 bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-900/30 dark:hover:bg-indigo-900/50 text-indigo-700 dark:text-indigo-300 font-mono text-[11px] rounded border border-indigo-200 dark:border-indigo-800 transition"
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
