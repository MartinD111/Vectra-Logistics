'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { buildWsHref, isValidSlug } from '@/lib/shell/wsPath';
import {
  X,
  Zap,
  Radio,
  Clock,
  Plus,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  ExternalLink,
  ChevronDown,
  ChevronRight,
  ShieldCheck,
  RefreshCw,
  Loader2,
  Globe,
} from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { workflowsApi } from '@/lib/api/workflows.api';
import {
  useWebhookSubscriptions,
  useCreateWebhookSubscription,
  useDeleteWebhookSubscription,
  useWebhookDeliveryLogs,
  useDispatchOutbox,
} from '@/lib/hooks/useDispatchAutomations';

interface DispatchAutomationsDrawerProps {
  isOpen: boolean;
  onClose: () => void;
}

export function DispatchAutomationsDrawer({ isOpen, onClose }: DispatchAutomationsDrawerProps) {
  const params = useParams<{ slug?: string | string[] }>();
  const rawSlug = Array.isArray(params?.slug) ? params.slug[0] : params?.slug;
  const automationsHref = rawSlug && isValidSlug(rawSlug) ? buildWsHref(rawSlug, '/automations') : '/automations';
  const [activeTab, setActiveTab] = useState<'automations' | 'webhooks' | 'outbox'>('automations');

  // Webhook form state
  const [webhookName, setWebhookName] = useState('');
  const [webhookUrl, setWebhookUrl] = useState('');
  const [webhookSecret, setWebhookSecret] = useState('');
  const [selectedEvents, setSelectedEvents] = useState<string[]>(['dispatch.load.assigned', 'dispatch.exception.alert']);
  const [webhookError, setWebhookError] = useState<string | null>(null);

  // Expanded payloads in outbox stream
  const [expandedEvents, setExpandedEvents] = useState<Record<string, boolean>>({});

  // Queries & Mutations
  const { data: workflows, isLoading: workflowsLoading, refetch: refetchWorkflows } = useQuery({
    queryKey: ['workflows'],
    queryFn: workflowsApi.list,
    enabled: isOpen && activeTab === 'automations',
  });

  const { data: webhooks, isLoading: webhooksLoading, refetch: refetchWebhooks } = useWebhookSubscriptions();
  const createWebhookMutation = useCreateWebhookSubscription();
  const deleteWebhookMutation = useDeleteWebhookSubscription();
  const { data: deliveryLogs, isLoading: logsLoading, refetch: refetchLogs } = useWebhookDeliveryLogs(15);
  const { data: outboxEvents, isLoading: outboxLoading, refetch: refetchOutbox } = useDispatchOutbox(30);

  if (!isOpen) return null;

  const dispatchWorkflows = workflows?.filter((w) =>
    w.graph?.nodes?.some((n) => n.kind === 'trigger.dispatch')
  ) || [];

  const handleAddWebhook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!webhookName.trim() || !webhookUrl.trim()) {
      setWebhookError('Webhook name and destination URL are required.');
      return;
    }
    if (selectedEvents.length === 0) {
      setWebhookError('Please select at least one dispatch event.');
      return;
    }

    try {
      setWebhookError(null);
      await createWebhookMutation.mutateAsync({
        name: webhookName.trim(),
        url: webhookUrl.trim(),
        secret: webhookSecret.trim() || undefined,
        events: selectedEvents,
      });

      setWebhookName('');
      setWebhookUrl('');
      setWebhookSecret('');
    } catch (err: any) {
      setWebhookError(err?.message || 'Failed to create webhook subscription');
    }
  };

  const toggleEventCheckbox = (evt: string) => {
    if (selectedEvents.includes(evt)) {
      setSelectedEvents(selectedEvents.filter((e) => e !== evt));
    } else {
      setSelectedEvents([...selectedEvents, evt]);
    }
  };

  const toggleExpandEvent = (eventId: string) => {
    setExpandedEvents((prev) => ({ ...prev, [eventId]: !prev[eventId] }));
  };

  return (
    <div className="fixed inset-0 z-50 overflow-hidden">
      <div className="absolute inset-0 bg-black/50 backdrop-blur-sm transition-opacity" onClick={onClose} />

      <div className="fixed inset-y-0 right-0 max-w-full flex pl-10">
        <div className="w-screen max-w-2xl bg-card border-l border-border shadow-2xl flex flex-col">
          {/* Header */}
          <div className="p-5 border-b border-border bg-muted/20 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-lg bg-indigo-500/10 text-indigo-500">
                <Zap className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-foreground">
                  Dispatch Automations & Webhooks
                </h3>
                <p className="text-xs text-muted-foreground">
                  Durable event engine, workflow subscriptions, and outbound webhook delivery.
                </p>
              </div>
            </div>
            <button
              onClick={onClose}
              className="p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Navigation Tabs */}
          <div className="flex items-center border-b border-border px-5 bg-muted/10 gap-6">
            <button
              onClick={() => setActiveTab('automations')}
              className={`py-3 text-xs font-semibold border-b-2 flex items-center gap-1.5 transition ${
                activeTab === 'automations'
                  ? 'border-primary text-primary'
                  : 'border-transparent text-muted-foreground hover:text-foreground'
              }`}
            >
              <Zap className="w-3.5 h-3.5" />
              Workflows ({dispatchWorkflows.length})
            </button>
            <button
              onClick={() => setActiveTab('webhooks')}
              className={`py-3 text-xs font-semibold border-b-2 flex items-center gap-1.5 transition ${
                activeTab === 'webhooks'
                  ? 'border-primary text-primary'
                  : 'border-transparent text-muted-foreground hover:text-foreground'
              }`}
            >
              <Globe className="w-3.5 h-3.5" />
              Outbound Webhooks ({webhooks?.length || 0})
            </button>
            <button
              onClick={() => setActiveTab('outbox')}
              className={`py-3 text-xs font-semibold border-b-2 flex items-center gap-1.5 transition ${
                activeTab === 'outbox'
                  ? 'border-primary text-primary'
                  : 'border-transparent text-muted-foreground hover:text-foreground'
              }`}
            >
              <Clock className="w-3.5 h-3.5" />
              Outbox Event Stream ({outboxEvents?.length || 0})
            </button>
          </div>

          {/* Tab Content */}
          <div className="flex-1 overflow-y-auto p-5">
            {/* ── TAB 1: WORKFLOWS ──────────────────────────────────────────────── */}
            {activeTab === 'automations' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <p className="text-xs text-muted-foreground">
                    Active workflows listening to real-time dispatch outbox events.
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => refetchWorkflows()}
                      className="p-1.5 text-muted-foreground hover:text-foreground rounded-md hover:bg-muted"
                      title="Refresh"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                    </button>
                    <Link
                      href={automationsHref}
                      className="flex items-center gap-1 text-xs px-3 py-1.5 rounded-md bg-primary text-primary-foreground font-semibold hover:bg-primary/90 transition shadow-sm"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      New Automation
                    </Link>
                  </div>
                </div>

                {workflowsLoading ? (
                  <div className="py-12 flex justify-center text-muted-foreground">
                    <Loader2 className="w-6 h-6 animate-spin" />
                  </div>
                ) : dispatchWorkflows.length === 0 ? (
                  <div className="text-center py-12 border border-dashed border-border rounded-xl p-6 bg-muted/10">
                    <Zap className="w-8 h-8 text-muted-foreground mx-auto mb-2 opacity-50" />
                    <h4 className="text-xs font-semibold text-foreground">No Dispatch Workflows Configured</h4>
                    <p className="text-xs text-muted-foreground mt-1 max-w-sm mx-auto">
                      Create a workflow triggered by load assignment, dispatch status transitions, or transit exceptions.
                    </p>
                    <Link
                      href={automationsHref}
                      className="inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-md bg-primary text-primary-foreground font-medium mt-4"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Open Workflow Builder
                    </Link>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {dispatchWorkflows.map((wf) => {
                      const dispatchTrigger = wf.graph?.nodes?.find((n) => n.kind === 'trigger.dispatch');
                      const eventName = (dispatchTrigger as any)?.config?.event_name || 'dispatch.*';

                      return (
                        <div
                          key={wf.id}
                          className="p-4 rounded-xl bg-card border border-border hover:border-primary/40 transition shadow-sm"
                        >
                          <div className="flex items-start justify-between">
                            <div>
                              <div className="flex items-center gap-2">
                                <span className="font-semibold text-xs text-foreground">{wf.name}</span>
                                <span
                                  className={`text-[10px] uppercase font-bold px-1.5 py-0.2 rounded ${
                                    wf.status === 'active'
                                      ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20'
                                      : 'bg-muted text-muted-foreground'
                                  }`}
                                >
                                  {wf.status}
                                </span>
                              </div>
                              <div className="flex items-center gap-2 mt-1.5">
                                <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20">
                                  {eventName}
                                </span>
                                {wf.last_run_status && (
                                  <span className="text-[11px] text-muted-foreground">
                                    Last Run: <strong className="text-foreground">{wf.last_run_status}</strong>
                                  </span>
                                )}
                              </div>
                            </div>
                            <Link
                              href={automationsHref}
                              className="p-1.5 rounded text-muted-foreground hover:text-foreground hover:bg-muted transition"
                              title="Edit in Workflow Builder"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </Link>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* ── TAB 2: WEBHOOKS ──────────────────────────────────────────────── */}
            {activeTab === 'webhooks' && (
              <div className="space-y-6">
                {/* Create Webhook Form */}
                <form onSubmit={handleAddWebhook} className="p-4 rounded-xl bg-muted/20 border border-border space-y-3 text-xs">
                  <div className="flex items-center justify-between">
                    <h4 className="font-semibold text-foreground flex items-center gap-1.5">
                      <Plus className="w-3.5 h-3.5 text-primary" />
                      Register Outbound Webhook
                    </h4>
                  </div>

                  {webhookError && (
                    <div className="p-2.5 rounded bg-rose-500/10 border border-rose-500/20 text-rose-500 text-xs">
                      {webhookError}
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-muted-foreground mb-1 font-medium">Webhook Name</label>
                      <input
                        type="text"
                        value={webhookName}
                        onChange={(e) => setWebhookName(e.target.value)}
                        placeholder="e.g. Carrier Dispatch API"
                        className="w-full px-3 py-2 rounded-md border border-border bg-background text-foreground text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-muted-foreground mb-1 font-medium">Secret Key (HMAC)</label>
                      <input
                        type="text"
                        value={webhookSecret}
                        onChange={(e) => setWebhookSecret(e.target.value)}
                        placeholder="Optional shared secret"
                        className="w-full px-3 py-2 rounded-md border border-border bg-background text-foreground text-xs font-mono"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-muted-foreground mb-1 font-medium">Destination URL</label>
                    <input
                      type="url"
                      value={webhookUrl}
                      onChange={(e) => setWebhookUrl(e.target.value)}
                      placeholder="https://api.external.com/webhooks/vectra"
                      className="w-full px-3 py-2 rounded-md border border-border bg-background text-foreground text-xs font-mono"
                    />
                  </div>

                  <div>
                    <label className="block text-muted-foreground mb-1.5 font-medium">Subscribed Events</label>
                    <div className="flex flex-wrap gap-2">
                      {[
                        'dispatch.load.assigned',
                        'dispatch.load.dispatched',
                        'dispatch.load.completed',
                        'dispatch.exception.alert',
                        'dispatch.*',
                      ].map((evt) => (
                        <button
                          key={evt}
                          type="button"
                          onClick={() => toggleEventCheckbox(evt)}
                          className={`px-2.5 py-1 rounded-md text-[11px] font-mono transition border ${
                            selectedEvents.includes(evt)
                              ? 'bg-primary text-primary-foreground border-primary font-semibold'
                              : 'bg-background hover:bg-muted text-muted-foreground border-border'
                          }`}
                        >
                          {evt}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="pt-2 flex justify-end">
                    <button
                      type="submit"
                      disabled={createWebhookMutation.isPending}
                      className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-primary text-primary-foreground font-semibold text-xs hover:bg-primary/90 disabled:opacity-50 transition"
                    >
                      {createWebhookMutation.isPending && <Loader2 className="w-3 h-3 animate-spin" />}
                      Register Subscription
                    </button>
                  </div>
                </form>

                {/* Subscriptions List */}
                <div className="space-y-3">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    Active Endpoints ({webhooks?.length || 0})
                  </h4>

                  {webhooksLoading ? (
                    <div className="py-8 flex justify-center text-muted-foreground">
                      <Loader2 className="w-5 h-5 animate-spin" />
                    </div>
                  ) : webhooks?.length === 0 ? (
                    <p className="text-xs text-muted-foreground italic">No webhook endpoints registered.</p>
                  ) : (
                    webhooks?.map((wh) => (
                      <div key={wh.id} className="p-3.5 rounded-xl bg-card border border-border space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-xs text-foreground">{wh.name}</span>
                          <button
                            onClick={() => deleteWebhookMutation.mutate(wh.id)}
                            disabled={deleteWebhookMutation.isPending}
                            className="p-1 rounded text-muted-foreground hover:text-rose-500 transition"
                            title="Delete Webhook"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <div className="text-[11px] font-mono text-muted-foreground truncate">{wh.url}</div>
                        <div className="flex flex-wrap gap-1 pt-1">
                          {wh.events?.map((ev) => (
                            <span
                              key={ev}
                              className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-muted text-muted-foreground border border-border"
                            >
                              {ev}
                            </span>
                          ))}
                        </div>
                      </div>
                    ))
                  )}
                </div>

                {/* Delivery Logs */}
                <div className="space-y-3 pt-2">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                      Recent Webhook Deliveries
                    </h4>
                    <button
                      onClick={() => refetchLogs()}
                      className="p-1 text-muted-foreground hover:text-foreground"
                      title="Refresh Logs"
                    >
                      <RefreshCw className="w-3 h-3" />
                    </button>
                  </div>

                  {logsLoading ? (
                    <div className="py-6 flex justify-center text-muted-foreground">
                      <Loader2 className="w-4 h-4 animate-spin" />
                    </div>
                  ) : deliveryLogs?.length === 0 ? (
                    <p className="text-xs text-muted-foreground italic">No webhook events delivered yet.</p>
                  ) : (
                    <div className="space-y-1.5 text-xs font-mono">
                      {deliveryLogs?.map((log) => (
                        <div
                          key={log.id}
                          className="p-2 rounded-lg bg-muted/20 border border-border flex items-center justify-between text-[11px]"
                        >
                          <div className="flex items-center gap-2">
                            <span
                              className={`w-2 h-2 rounded-full ${
                                log.status === 'delivered' ? 'bg-emerald-500' : 'bg-rose-500'
                              }`}
                            />
                            <span className="font-semibold text-foreground">{log.event_name}</span>
                            <span className="text-muted-foreground">({log.status_code || 'N/A'})</span>
                          </div>
                          <span className="text-muted-foreground text-[10px]">
                            {new Date(log.created_at).toLocaleTimeString()}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* ── TAB 3: OUTBOX STREAM ─────────────────────────────────────────── */}
            {activeTab === 'outbox' && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <p className="text-xs text-muted-foreground">
                    Live transactional outbox stream for dispatch operations.
                  </p>
                  <button
                    onClick={() => refetchOutbox()}
                    className="p-1.5 text-muted-foreground hover:text-foreground rounded-md hover:bg-muted"
                    title="Refresh Stream"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                  </button>
                </div>

                {outboxLoading ? (
                  <div className="py-12 flex justify-center text-muted-foreground">
                    <Loader2 className="w-6 h-6 animate-spin" />
                  </div>
                ) : outboxEvents?.length === 0 ? (
                  <div className="text-center py-12 border border-dashed border-border rounded-xl p-6 bg-muted/10 text-xs text-muted-foreground">
                    No dispatch events found in the outbox.
                  </div>
                ) : (
                  <div className="space-y-2 text-xs">
                    {outboxEvents?.map((evt) => {
                      const isExpanded = expandedEvents[evt.event_id];
                      const payload = evt.payload || {};

                      const badgeColor =
                        evt.event_name === 'dispatch.load.assigned'
                          ? 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20'
                          : evt.event_name === 'dispatch.load.dispatched'
                          ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20'
                          : evt.event_name === 'dispatch.load.completed'
                          ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20'
                          : 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/20';

                      return (
                        <div
                          key={evt.id}
                          className="rounded-xl border border-border bg-card p-3.5 space-y-2 hover:border-border/80 transition"
                        >
                          <div
                            className="flex items-center justify-between cursor-pointer"
                            onClick={() => toggleExpandEvent(evt.event_id)}
                          >
                            <div className="flex items-center gap-2">
                              {isExpanded ? (
                                <ChevronDown className="w-3.5 h-3.5 text-muted-foreground" />
                              ) : (
                                <ChevronRight className="w-3.5 h-3.5 text-muted-foreground" />
                              )}
                              <span className={`px-2 py-0.5 rounded-full text-[10px] font-mono border font-semibold ${badgeColor}`}>
                                {evt.event_name}
                              </span>
                              <span className="text-foreground font-semibold">
                                {String(payload.load_number || evt.object_id)}
                              </span>
                            </div>
                            <div className="flex items-center gap-2 text-[10px] text-muted-foreground">
                              <span>{new Date(evt.created_at).toLocaleTimeString()}</span>
                              <span className="px-1.5 py-0.2 rounded bg-muted uppercase font-bold text-[9px]">
                                {evt.status}
                              </span>
                            </div>
                          </div>

                          {isExpanded && (
                            <pre className="p-2.5 rounded-lg bg-muted/40 text-[11px] font-mono overflow-x-auto text-foreground mt-2 border border-border">
                              {JSON.stringify(payload, null, 2)}
                            </pre>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
