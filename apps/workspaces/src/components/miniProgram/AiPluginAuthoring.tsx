'use client';

// "Describe a plugin → build it" AI plugin authoring flow (AIP-01/AIP-02).
// Self-contained trigger + modal, mirroring AiGeneratePanel.tsx's shape:
// own `open` state, fixed-inset modal overlay, edit/preview two-step flow,
// `showRaw` debug toggle, "not configured" amber notice. Generation goes
// through useAiComplete() (cloud proxy or local direct — never a raw
// /api/v1/ai/complete fetch, so on-prem local-provider companies work
// correctly). The parsed AI output is validated through the exact same
// validateManifest() a human-authored manifest uses (D-05/D-07: a JSON-parse
// failure and a validateManifest() failure render through the SAME error-list
// UI branch). Nothing is persisted until the user explicitly clicks Save
// (D-11); a colliding plugin id — AI-suggested or user-edited — is
// transparently re-suffixed and retried, never surfaced as a blocking error
// (D-13, see authorSave.ts).

import { useRef, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { buildWsHref, isValidSlug } from '@/lib/shell/wsPath';
import { Sparkles, Loader2, X, AlertTriangle, Wand2, Settings, ChevronDown, Info } from 'lucide-react';
import { ApiError } from '@vectra/api-client';
import { useAiComplete } from '@/lib/hooks/useAi';
import { useRuntime, columnsOf } from '@/lib/miniProgram/runtime';
import { validateManifest, type PluginBlockManifest } from '@/lib/miniProgram/plugins/manifest';
import { buildAuthoringSystemPrompt, parseGeneratedManifest } from '@/lib/miniProgram/plugins/aiGenerator';
import { suggestUniquePluginId } from '@/lib/miniProgram/plugins/idSuffix';
import { useAuthorPlugin } from '@/lib/hooks/usePluginInstalls';
import { pluginsApi } from '@/lib/api/plugins.api';
import { pluginRegistry } from '@/lib/miniProgram/plugins/registry';
import { buildAuthorPayload, classifySaveError, nextIdAfterCollision, MAX_COLLISION_RETRIES } from '@/lib/miniProgram/plugins/authorSave';

function errMsg(e: unknown, fallback: string): string {
  if (e instanceof ApiError) return e.message;
  if (e instanceof Error) return e.message;
  return fallback;
}

type Step = 'edit' | 'preview';

export default function AiPluginAuthoring() {
  const params = useParams<{ slug?: string | string[] }>();
  const rawSlug = Array.isArray(params?.slug) ? params.slug[0] : params?.slug;
  const settingsHref = rawSlug && isValidSlug(rawSlug) ? buildWsHref(rawSlug, '/settings') : '/settings';
  const { complete, config: aiConfig } = useAiComplete();
  const runtime = useRuntime();
  const authorPlugin = useAuthorPlugin();

  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<Step>('edit');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [raw, setRaw] = useState<string | null>(null);
  const [showRaw, setShowRaw] = useState(false);
  const [manifest, setManifest] = useState<PluginBlockManifest | null>(null);
  const [pluginId, setPluginId] = useState('');
  const [triedIds, setTriedIds] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  // WR-02: bumped by reset() (called from close(), which fires on Discard,
  // the header X, and the backdrop click alike — none of which currently
  // guard on `saving`) to invalidate any in-flight attemptSave()/collision-
  // retry chain. Without this, a Save that is still pending when the user
  // closes the modal keeps running against stale closures: it can still
  // install the plugin after the user believed they discarded it, or
  // corrupt a freshly reopened session's state via
  // setSaveError/setPluginId/setTriedIds.
  const saveGenerationRef = useRef(0);

  const configured = !!aiConfig && (aiConfig.hasApiKey || aiConfig.provider === 'local');

  function reset() {
    saveGenerationRef.current += 1;
    setStep('edit'); setDescription(''); setBusy(false); setErrors([]); setRaw(null); setShowRaw(false);
    setManifest(null); setPluginId(''); setTriedIds([]); setSaving(false); setSaveError(null);
  }
  function close() { setOpen(false); reset(); }

  async function generate() {
    if (!description.trim()) return;
    setBusy(true); setErrors([]); setRaw(null); setSaveError(null);
    try {
      const datasetColumns = columnsOf(runtime.result.final);
      const res = await complete({
        system: buildAuthoringSystemPrompt(datasetColumns),
        prompt: description.trim(),
        json: true,
        maxTokens: 4096,
      });
      setRaw(res.text);

      const parsed = parseGeneratedManifest(res.text);
      if (!parsed.ok || !parsed.manifest) {
        // D-07: stay on (or fall back to) the edit step, where the unified
        // error-list UI branch lives — Regenerate can fail from the preview
        // step too, and the error must still be visible.
        setErrors([parsed.error ?? 'Could not parse a plugin manifest from the response.']);
        setStep('edit');
        return;
      }

      const validation = validateManifest(parsed.manifest);
      if (!validation.ok) {
        // D-05: same single error-list UI branch as the parse-failure case above.
        setErrors(validation.errors);
        setStep('edit');
        return;
      }

      const validManifest = parsed.manifest as PluginBlockManifest;
      const { plugins } = await pluginsApi.listAvailable();
      const suggestedId = suggestUniquePluginId(validManifest.id, plugins.map((p) => p.plugin_id));

      setManifest(validManifest);
      setPluginId(suggestedId);
      setTriedIds([]);
      setStep('preview');
    } catch (e) {
      setErrors([errMsg(e, 'Generation failed.')]);
      setStep('edit');
    } finally {
      setBusy(false);
    }
  }

  function discard() {
    close();
  }

  // WR-01: `tried` is threaded through as a local variable rather than read
  // from `triedIds` state — the recursive calls below happen synchronously
  // within the same event-handler invocation (no re-render occurs between
  // them), so every recursive call would otherwise see the same stale
  // `triedIds` value that was current when onSave() first fired
  // (setTriedIds updates are batched/async and never observed mid-chain).
  // `setTriedIds` is still called on every attempt purely to keep the
  // component's displayed state in sync — it is never read back inside
  // this recursion.
  async function attemptSave(id: string, attempt: number, tried: string[], generation: number): Promise<void> {
    if (!manifest) return;
    try {
      const response = await authorPlugin.mutateAsync(buildAuthorPayload(id, manifest));
      // WR-02: the session that started this Save may have been discarded
      // (or reset for a new draft) while the network call was in flight —
      // bail out instead of hydrating the registry / closing a modal the
      // user already believes is closed, or clobbering a new session.
      if (generation !== saveGenerationRef.current) return;
      pluginRegistry.hydrate([response.install.manifest]);
      close();
    } catch (e) {
      if (generation !== saveGenerationRef.current) return;
      const classification = classifySaveError(e);
      if (classification.kind === 'collision' && attempt < MAX_COLLISION_RETRIES) {
        const nextTried = [...tried, id];
        const next = nextIdAfterCollision(id, nextTried);
        setTriedIds(nextTried);
        setPluginId(next);
        await attemptSave(next, attempt + 1, nextTried, generation);
        return;
      }
      setSaveError(classification.message);
    }
  }

  async function onSave() {
    if (!manifest || !pluginId.trim() || saving) return;
    setSaving(true);
    setSaveError(null);
    const generation = saveGenerationRef.current;
    try {
      await attemptSave(pluginId.trim(), 0, [], generation);
    } finally {
      // A discard/reset mid-flight already reset `saving` to false via its
      // own generation bump — never let a stale finally re-toggle it for a
      // session the user has already left.
      if (generation === saveGenerationRef.current) setSaving(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex items-center gap-2 text-left text-xs px-2 py-1.5 rounded-lg text-violet-600 dark:text-violet-400 hover:bg-violet-50 dark:hover:bg-violet-900/15 font-medium"
      >
        <Sparkles className="w-3.5 h-3.5" /> Generate with AI
      </button>

      {open && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm" onClick={close}>
          <div
            className="bg-white dark:bg-dark-card w-full max-w-2xl rounded-2xl shadow-2xl border border-gray-200 dark:border-dark-border max-h-[90vh] overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100 dark:border-dark-border">
              <h3 className="text-lg font-bold flex items-center gap-2 dark:text-white">
                <Sparkles className="w-5 h-5 text-violet-500" /> Generate plugin with AI
              </h3>
              <button onClick={close} className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"><X className="w-5 h-5" /></button>
            </div>

            <div className="p-6 overflow-y-auto space-y-4">
              {!configured ? (
                <div className="rounded-xl bg-amber-50 dark:bg-amber-900/15 border border-amber-200 dark:border-amber-800/40 p-4 text-sm text-amber-800 dark:text-amber-300">
                  <p className="font-semibold flex items-center gap-2 mb-1"><Settings className="w-4 h-4" /> No AI provider configured</p>
                  <p>An admin needs to set an AI provider (OpenAI, Gemini, or a local model) before you can generate plugins.{' '}
                    <Link href={settingsHref} className="underline font-semibold">Open Settings</Link>.</p>
                </div>
              ) : step === 'edit' ? (
                <>
                  <div>
                    <span className="label-xs">Describe the plugin block you want</span>
                    <textarea
                      rows={5}
                      className="saas-input text-sm mt-1"
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder="e.g. A block that flags rows where the weight column exceeds 24000 and shows a badge with the count."
                    />
                  </div>
                  {errors.length > 0 && (
                    <div className="rounded-xl bg-red-50 dark:bg-red-900/15 border border-red-200 dark:border-red-800/40 p-3 text-sm text-red-700 dark:text-red-300">
                      <p className="flex items-center gap-2 font-semibold mb-1"><AlertTriangle className="w-4 h-4" /> Could not build a valid plugin</p>
                      <ul className="list-disc list-inside space-y-0.5">
                        {errors.map((err, i) => <li key={i}>{err}</li>)}
                      </ul>
                      {raw && (
                        <button onClick={() => setShowRaw((s) => !s)} className="mt-2 text-xs underline inline-flex items-center gap-1">
                          <ChevronDown className={`w-3 h-3 transition-transform ${showRaw ? 'rotate-180' : ''}`} /> {showRaw ? 'Hide' : 'Show'} model output
                        </button>
                      )}
                      {showRaw && raw && <pre className="mt-2 text-[10px] bg-white/60 dark:bg-black/30 rounded-lg p-2 overflow-x-auto max-h-40">{raw}</pre>}
                    </div>
                  )}
                  <div className="flex items-center justify-between pt-1">
                    <span className="text-[11px] text-gray-400">Provider: {aiConfig?.provider}{aiConfig?.model ? ` · ${aiConfig.model}` : ''}</span>
                    <button
                      onClick={generate}
                      disabled={busy || !description.trim()}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white text-sm font-semibold"
                    >
                      {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wand2 className="w-4 h-4" />} Generate
                    </button>
                  </div>
                </>
              ) : (
                manifest && (
                  <>
                    <div>
                      <p className="text-sm font-semibold text-gray-900 dark:text-white mb-1">{manifest.title}</p>
                      {manifest.description && <p className="text-xs text-gray-500 mb-3">{manifest.description}</p>}
                      <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] uppercase tracking-wide font-semibold bg-violet-50 text-violet-700 dark:bg-violet-900/20 dark:text-violet-400">
                        {manifest.group}
                      </span>
                    </div>

                    <div>
                      <span className="label-xs">Plugin id</span>
                      <input
                        className="saas-input !py-2 text-sm mt-1 font-mono"
                        value={pluginId}
                        onChange={(e) => setPluginId(e.target.value)}
                        placeholder="com.acme.my-plugin"
                      />
                    </div>

                    {manifest.durableAction && (
                      <div className="rounded-xl bg-blue-50 dark:bg-blue-900/15 border border-blue-200 dark:border-blue-800/40 p-3 text-xs text-blue-800 dark:text-blue-300 flex items-start gap-1.5">
                        <Info className="w-3.5 h-3.5 mt-0.5 flex-shrink-0" />
                        <span>This plugin will install with NO active capabilities until an admin explicitly grants <code className="font-mono">{manifest.durableAction.kind}</code> later.</span>
                      </div>
                    )}

                    {saveError && (
                      <div className="rounded-xl bg-red-50 dark:bg-red-900/15 border border-red-200 dark:border-red-800/40 p-3 text-sm text-red-700 dark:text-red-300">
                        <p className="flex items-center gap-2 font-semibold"><AlertTriangle className="w-4 h-4" /> {saveError}</p>
                      </div>
                    )}

                    <p className="text-[11px] text-gray-400">This is a draft — review the id before saving. Nothing is saved automatically.</p>

                    <div className="flex items-center justify-between gap-2 pt-1">
                      <div className="flex gap-2">
                        <button onClick={generate} disabled={busy} className="text-sm text-gray-500 hover:text-gray-700 dark:hover:text-gray-300 font-medium disabled:opacity-50">
                          {busy ? 'Regenerating…' : 'Regenerate'}
                        </button>
                        <button onClick={discard} className="text-sm text-gray-500 hover:text-gray-700 dark:hover:text-gray-300 font-medium">Discard</button>
                      </div>
                      <button
                        onClick={onSave}
                        disabled={saving || !pluginId.trim()}
                        className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white text-sm font-semibold"
                      >
                        {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />} Save
                      </button>
                    </div>
                  </>
                )
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
