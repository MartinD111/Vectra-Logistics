'use client';

import { useEffect, useRef, useState } from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import WorkflowBuilder, { builderGraphFromState, WorkflowNode } from '@/components/automations/WorkflowBuilder';
import Link from 'next/link';
import { AlertCircle, ArrowLeft, CheckCircle2, Loader2, Play, Save } from 'lucide-react';
import { VxButton } from '@vectra/ui';
import { Workflow, workflowsApi } from '@/lib/api/workflows.api';
import { useAuth } from '@/context/AuthContext';

export default function WorkflowBuilderPage() {
  const { user } = useAuth();
  const query = useSearchParams();
  const { slug } = useParams<{ slug: string }>();
  return <ScopedWorkflowBuilderPage key={`${slug}:${user?.company_id}:${user?.id}:${query.get('id') ?? 'new'}`} slug={slug} />;
}

function ScopedWorkflowBuilderPage({ slug }: { slug: string }) {
  const params = useSearchParams();
  const workflowId = params.get('id');
  const [workflow, setWorkflow] = useState<Workflow | null>(null);
  const [workflowName, setWorkflowName] = useState('Untitled Workflow');
  const [nodes, setNodes] = useState<WorkflowNode[]>([]);
  const [loading, setLoading] = useState(!!workflowId);
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const active = useRef(true);
  useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);

  useEffect(() => {
    if (!workflowId) {
      setLoading(false);
      return;
    }

    const id = workflowId;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const loaded = await workflowsApi.get(id);
        if (!active.current) return;
        setWorkflow(loaded);
        setWorkflowName(loaded.name);
      } catch (err) {
        if (active.current) setError(err instanceof Error ? err.message : 'Unable to load workflow');
      } finally {
        if (active.current) setLoading(false);
      }
    }

    void load();
  }, [workflowId]);

  async function saveDraft(): Promise<Workflow | null> {
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      const graph = builderGraphFromState(nodes);
      const saved = workflow
        ? await workflowsApi.update(workflow.id, { name: workflowName, graph })
        : await workflowsApi.create({ name: workflowName, graph });
      if (!active.current) return null;
      setWorkflow(saved);
      setMessage('Draft saved');
      return saved;
    } catch (err) {
      if (active.current) setError(err instanceof Error ? err.message : 'Unable to save workflow');
      return null;
    } finally {
      if (active.current) setSaving(false);
    }
  }

  async function publish() {
    setPublishing(true);
    setError(null);
    setMessage(null);
    try {
      const saved = await saveDraft();
      if (!saved || !active.current) return;
      const published = await workflowsApi.publish(saved.id);
      if (!active.current) return;
      setWorkflow(published);
      setMessage('Workflow published and ready for manual runs');
    } catch (err) {
      if (active.current) setError(err instanceof Error ? err.message : 'Unable to publish workflow');
    } finally {
      if (active.current) setPublishing(false);
    }
  }

  return (
    <div className="min-h-screen bg-vx-canvas text-vx-ink flex flex-col">
      <div className="min-h-16 py-3 bg-vx-surface border-b border-vx-line flex flex-wrap gap-3 items-center justify-between px-4 lg:px-6 shadow-vx-1 z-10 relative">
        <div className="flex flex-1 basis-56 items-center gap-3 min-w-0">
          <Link
            href={`/w/${encodeURIComponent(slug)}/automations`}
            aria-label="Back to automations"
            className="inline-flex min-h-11 min-w-11 items-center justify-center text-vx-ink-2 hover:text-vx-ink hover:bg-vx-surface-2 rounded-vx-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vx-accent transition"
          >
            <ArrowLeft className="w-5 h-5" aria-hidden="true" />
          </Link>
          <div className="h-6 w-px bg-vx-line" aria-hidden="true" />
          <input
            type="text"
            aria-label="Workflow name"
            value={workflowName}
            onChange={(event) => setWorkflowName(event.target.value)}
            className="min-h-11 font-semibold text-vx-heading text-vx-ink bg-transparent border-0 rounded-vx-md px-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vx-accent min-w-0 w-full max-w-md placeholder:text-vx-ink-3"
            placeholder="Name your automation…"
          />
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {message && (
            <span role="status" className="hidden md:flex items-center gap-1.5 text-vx-label font-semibold text-vx-st-delivered-fg">
              <CheckCircle2 className="w-4 h-4" aria-hidden="true" /> {message}
            </span>
          )}
          <VxButton
            variant="secondary"
            className="min-h-11"
            loading={saving}
            disabled={saving || loading}
            leftIcon={<Save className="w-4 h-4" aria-hidden="true" />}
            onClick={() => void saveDraft()}
          >
            Save
          </VxButton>
          <VxButton
            variant="primary"
            className="min-h-11"
            loading={publishing}
            disabled={publishing || loading}
            leftIcon={<Play className="w-4 h-4" aria-hidden="true" />}
            onClick={() => void publish()}
          >
            Publish
          </VxButton>
        </div>
      </div>

      {error && (
        <p
          role="alert"
          className="flex items-center gap-2 border-b border-vx-risk-r-dot bg-vx-risk-r-bg px-4 py-3 text-vx-body text-vx-risk-r-fg break-words"
        >
          <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </p>
      )}

      {loading ? (
        <div role="status" className="flex-1 grid place-items-center text-vx-ink-2 font-semibold">
          <span className="flex items-center gap-2">
            <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" /> Loading workflow…
          </span>
        </div>
      ) : (
        <div className="flex-1 relative overflow-hidden flex">
          <WorkflowBuilder workflow={workflow} nodes={nodes} onNodesChange={setNodes} />
        </div>
      )}
    </div>
  );
}
