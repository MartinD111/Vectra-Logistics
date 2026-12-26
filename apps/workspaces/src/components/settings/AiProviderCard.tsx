'use client';

// Company-wide AI provider settings (admin only). Cloud providers (OpenAI /
// Gemini) store an encrypted key server-side — never shown again after save.
// Local providers (Ollama/Gemma etc.) store a non-secret endpoint the browser
// calls directly. Powers the "describe it → generate the program" features in
// Mini Programs and Workflow Automation.

import { useEffect, useState } from 'react';
import { Sparkles, Loader2, CheckCircle2, Info } from 'lucide-react';
import { VxButton, VxCard, VxInput } from '@vectra/ui';
import { useAuth } from '@/context/AuthContext';
import { useAiConfig, useSaveAiConfig, useAiComplete } from '@/lib/hooks/useAi';
import type { AiProvider } from '@/lib/api/ai.api';

const PROVIDERS: { id: AiProvider; label: string; hint: string; modelPh: string }[] = [
  { id: 'openai', label: 'OpenAI', hint: 'GPT models via api.openai.com', modelPh: 'gpt-4o' },
  { id: 'gemini', label: 'Google Gemini', hint: 'Gemini via Google AI', modelPh: 'gemini-1.5-pro' },
  { id: 'local', label: 'Local model', hint: 'Ollama / LM Studio / Gemma on your machine', modelPh: 'gemma3' },
];

export default function AiProviderCard() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const { data: config, isLoading } = useAiConfig();
  const save = useSaveAiConfig();
  const { complete } = useAiComplete();

  const [provider, setProvider] = useState<AiProvider>('openai');
  const [model, setModel] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [localEndpoint, setLocalEndpoint] = useState('http://localhost:11434');
  const [localModel, setLocalModel] = useState('');
  const [test, setTest] = useState<{ state: 'idle' | 'running' | 'ok' | 'err'; msg?: string }>({ state: 'idle' });

  // Hydrate form from saved config once loaded.
  useEffect(() => {
    if (!config) return;
    setProvider(config.provider);
    setModel(config.model ?? '');
    if (config.localEndpoint) setLocalEndpoint(config.localEndpoint);
    setLocalModel(config.localModel ?? '');
  }, [config]);

  if (!isAdmin) return null;

  const isLocal = provider === 'local';
  const activeProvider = PROVIDERS.find((p) => p.id === provider)!;

  const onSave = () => {
    save.mutate({
      provider,
      model: model.trim() || undefined,
      apiKey: !isLocal && apiKey.trim() ? apiKey.trim() : undefined,
      localEndpoint: isLocal ? localEndpoint.trim() : undefined,
      localModel: isLocal ? localModel.trim() || undefined : undefined,
    }, { onSuccess: () => setApiKey('') });
  };

  const onTest = async () => {
    setTest({ state: 'running' });
    try {
      const res = await complete({ prompt: 'Reply with exactly: OK', maxTokens: 1024 });
      setTest({ state: 'ok', msg: res.text.trim().slice(0, 80) || '(empty response)' });
    } catch (e) {
      setTest({ state: 'err', msg: e instanceof Error ? e.message : 'Request failed' });
    }
  };

  return (
    <VxCard variant="raised">
      <h2 className="mb-2 flex items-center gap-2 text-vx-heading font-semibold text-vx-ink">
        <Sparkles size={20} className="text-vx-accent" aria-hidden="true" /> AI Assistant
      </h2>
      <p className="mb-6 border-b border-vx-line pb-4 text-vx-body text-vx-ink-2">
        Choose the AI provider that powers &ldquo;describe it &rarr; build it&rdquo; in Mini Programs and Workflow Automation.
        Cloud keys are encrypted and stay on the server; local models are called straight from your browser.
      </p>

      {isLoading ? (
        <div role="status" className="flex items-center gap-2 text-vx-body text-vx-ink-2">
          <Loader2 className="h-4 w-4 animate-vx-spin" aria-hidden="true" /> Loading…
        </div>
      ) : (
        <div className="space-y-5">
          {/* Provider choice */}
          <div role="group" aria-label="AI provider" className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {PROVIDERS.map((p) => (
              <button
                key={p.id}
                type="button"
                aria-pressed={provider === p.id}
                onClick={() => { setProvider(p.id); setTest({ state: 'idle' }); }}
                className={`rounded-vx-lg border-2 px-4 py-3 text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vx-accent ${
                  provider === p.id
                    ? 'border-vx-accent bg-vx-accent-soft'
                    : 'border-vx-line-strong bg-vx-surface hover:bg-vx-surface-2'
                }`}
              >
                <span className="block text-vx-body font-semibold text-vx-ink">{p.label}</span>
                <span className="mt-0.5 block text-vx-label text-vx-ink-2 leading-snug">{p.hint}</span>
              </button>
            ))}
          </div>

          {/* Cloud fields */}
          {!isLocal && (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <VxInput
                label="Model"
                size="lg"
                value={model}
                onChange={(e) => setModel(e.target.value)}
                placeholder={activeProvider.modelPh}
              />
              <VxInput
                label="API key"
                size="lg"
                type="password"
                autoComplete="off"
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder={config?.hasApiKey ? '•••••••• (stored — leave blank to keep)' : 'Paste your API key'}
              />
            </div>
          )}

          {/* Local fields */}
          {isLocal && (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <VxInput
                label="Endpoint URL"
                size="lg"
                className="font-mono"
                value={localEndpoint}
                onChange={(e) => setLocalEndpoint(e.target.value)}
                placeholder="http://localhost:11434"
              />
              <VxInput
                label="Model name"
                size="lg"
                value={localModel}
                onChange={(e) => setLocalModel(e.target.value)}
                placeholder={activeProvider.modelPh}
              />
              <p className="flex items-start gap-1.5 text-vx-label text-vx-ink-2 md:col-span-2">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>
                  Your browser calls this endpoint directly — it must be reachable from your machine and allow CORS
                  (for Ollama, set <span className="font-mono">OLLAMA_ORIGINS</span>).
                </span>
              </p>
            </div>
          )}

          {/* Actions */}
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <VxButton
              type="button"
              variant="primary"
              size="lg"
              loading={save.isPending}
              onClick={onSave}
              leftIcon={<CheckCircle2 className="h-4 w-4" />}
            >
              Save
            </VxButton>
            <VxButton
              type="button"
              variant="secondary"
              size="lg"
              loading={test.state === 'running'}
              onClick={onTest}
              leftIcon={<Sparkles className="h-4 w-4" />}
            >
              Test connection
            </VxButton>
            {save.isSuccess && !save.isPending && (
              <span role="status" className="text-vx-label font-semibold text-vx-risk-g-fg">Saved</span>
            )}
            {save.isError && (
              <span role="alert" className="text-vx-label font-semibold text-vx-risk-r-fg">
                {save.error instanceof Error ? save.error.message : 'Save failed'}
              </span>
            )}
          </div>

          {test.state === 'ok' && (
            <p role="status" className="flex items-center gap-1.5 rounded-vx-md bg-vx-risk-g-bg px-3 py-2 text-vx-label font-medium text-vx-risk-g-fg">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /> Connected — model replied: “{test.msg}”
            </p>
          )}
          {test.state === 'err' && (
            <p role="alert" className="flex items-start gap-1.5 rounded-vx-md bg-vx-risk-r-bg px-3 py-2 text-vx-label font-medium text-vx-risk-r-fg">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" /> {test.msg}
            </p>
          )}
          <p className="text-vx-label text-vx-ink-3">Tip: click Save before testing — the test uses the last saved configuration.</p>
        </div>
      )}
    </VxCard>
  );
}
