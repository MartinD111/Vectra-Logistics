'use client';

import React, { useState, useEffect } from 'react';
import {
  X,
  Lock,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  Radio,
  ExternalLink,
  ShieldCheck,
  Server,
  Zap,
} from 'lucide-react';
import {
  SpotProvider,
  SpotEnvironment,
  SpotMarketConfigSummary,
  TestConnectionResponse,
} from '@/lib/api/spot-market.api';
import {
  useSaveSpotMarketConfig,
  useTestSpotMarketConnection,
} from '@/lib/hooks/useSpotMarket';

interface SpotExchangeModalProps {
  provider: SpotProvider;
  isOpen: boolean;
  onClose: () => void;
  config?: SpotMarketConfigSummary | null;
}

export default function SpotExchangeModal({
  provider,
  isOpen,
  onClose,
  config,
}: SpotExchangeModalProps) {
  const saveMutation = useSaveSpotMarketConfig();
  const testMutation = useTestSpotMarketConnection();

  const isTimocom = provider === 'timocom';
  const providerTitle = isTimocom ? 'Timocom SLS' : 'Transporeon Ticontract';
  const providerSubtitle = isTimocom
    ? 'European spot freight exchange & transport order API'
    : 'Shipper procurement network & dynamic rate intelligence';

  const [environment, setEnvironment] = useState<SpotEnvironment>('mock');
  const [isEnabled, setIsEnabled] = useState(true);

  // Form fields
  const [clientId, setClientId] = useState('');
  const [clientSecret, setClientSecret] = useState('');
  const [apiToken, setApiToken] = useState('');
  const [accountId, setAccountId] = useState('');
  const [groupId, setGroupId] = useState('');
  const [shipperId, setShipperId] = useState('');

  const [showSecret, setShowSecret] = useState(false);
  const [showToken, setShowToken] = useState(false);

  // Test connection feedback
  const [testResult, setTestResult] = useState<TestConnectionResponse | null>(null);
  const [testError, setTestError] = useState<string | null>(null);

  // Populate form when opened or config changes
  useEffect(() => {
    if (config) {
      setEnvironment(config.environment || 'mock');
      setIsEnabled(config.is_enabled !== undefined ? config.is_enabled : true);
      const masked = config.masked_credentials || {};
      if (isTimocom) {
        setClientId(String(masked.clientId || ''));
        setAccountId(String(masked.accountId || ''));
        setClientSecret('');
        setApiToken('');
      } else {
        setClientId(String(masked.clientId || ''));
        setGroupId(String(masked.groupId || ''));
        setShipperId(String(masked.shipperId || ''));
        setClientSecret('');
      }
    } else {
      setEnvironment('mock');
      setIsEnabled(true);
      setClientId('');
      setClientSecret('');
      setApiToken('');
      setAccountId('');
      setGroupId('');
      setShipperId('');
    }
    setTestResult(null);
    setTestError(null);
  }, [config, isTimocom, isOpen]);

  if (!isOpen) return null;

  const handleTestConnection = async () => {
    setTestError(null);
    setTestResult(null);
    try {
      // First save if user typed credentials, or test directly
      const credentialsPayload: Record<string, unknown> = {};
      if (clientId) credentialsPayload.clientId = clientId;
      if (clientSecret) credentialsPayload.clientSecret = clientSecret;
      if (isTimocom) {
        if (apiToken) credentialsPayload.apiToken = apiToken;
        if (accountId) credentialsPayload.accountId = accountId;
      } else {
        if (groupId) credentialsPayload.groupId = groupId;
        if (shipperId) credentialsPayload.shipperId = shipperId;
      }

      if (Object.keys(credentialsPayload).length > 0 || config?.is_configured) {
        await saveMutation.mutateAsync({
          provider,
          data: {
            environment,
            is_enabled: isEnabled,
            credentials: Object.keys(credentialsPayload).length > 0 ? credentialsPayload : undefined,
          },
        });
      }

      const res = await testMutation.mutateAsync(provider);
      setTestResult(res);
    } catch (err: any) {
      setTestError(err?.message || 'Connection test failed');
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setTestError(null);

    const credentialsPayload: Record<string, unknown> = {};
    if (clientId) credentialsPayload.clientId = clientId;
    if (clientSecret) credentialsPayload.clientSecret = clientSecret;
    if (isTimocom) {
      if (apiToken) credentialsPayload.apiToken = apiToken;
      if (accountId) credentialsPayload.accountId = accountId;
    } else {
      if (groupId) credentialsPayload.groupId = groupId;
      if (shipperId) credentialsPayload.shipperId = shipperId;
    }

    try {
      await saveMutation.mutateAsync({
        provider,
        data: {
          environment,
          is_enabled: isEnabled,
          credentials: Object.keys(credentialsPayload).length > 0 ? credentialsPayload : undefined,
        },
      });
      onClose();
    } catch (err: any) {
      setTestError(err?.message || 'Failed to save configuration');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in">
      <div className="bg-white dark:bg-dark-card border border-gray-200 dark:border-dark-border rounded-2xl w-full max-w-lg shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex items-center justify-between p-6 border-b border-gray-100 dark:border-dark-border bg-gray-50/50 dark:bg-slate-900/40">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800/40 flex items-center justify-center">
              <Server className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-gray-900 dark:text-white flex items-center gap-2">
                {providerTitle}
                {config?.is_configured && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/40 px-2 py-0.5 rounded-full">
                    <ShieldCheck className="w-3 h-3" /> Encrypted
                  </span>
                )}
              </h2>
              <p className="text-xs text-gray-500 dark:text-gray-400">{providerSubtitle}</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSave} className="p-6 overflow-y-auto space-y-6 flex-1">
          {/* Environment Selector */}
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-gray-700 dark:text-gray-300 mb-2">
              Execution Environment
            </label>
            <div className="grid grid-cols-3 gap-2">
              {(['mock', 'sandbox', 'production'] as SpotEnvironment[]).map((env) => {
                const isSelected = environment === env;
                return (
                  <button
                    key={env}
                    type="button"
                    onClick={() => setEnvironment(env)}
                    className={`py-2 px-3 rounded-xl text-xs font-bold border transition-all text-center flex flex-col items-center gap-1 ${
                      isSelected
                        ? env === 'mock'
                          ? 'border-amber-500 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 shadow-sm'
                          : env === 'sandbox'
                          ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/30 text-blue-800 dark:text-blue-300 shadow-sm'
                          : 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300 shadow-sm'
                        : 'border-gray-200 dark:border-dark-border bg-white dark:bg-slate-900/30 text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span className="capitalize">{env === 'mock' ? 'Simulation' : env}</span>
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-1.5">
              {environment === 'mock' &&
                'Simulation mode generates deterministic quotes and verified handshakes without commercial credentials.'}
              {environment === 'sandbox' &&
                'Connects to official exchange developer sandbox endpoints.'}
              {environment === 'production' &&
                'Live exchange connection. Requires commercial carrier/shipper subscription.'}
            </p>
          </div>

          {/* Provider Specific Inputs */}
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                Client ID / Application ID
              </label>
              <input
                type="text"
                value={clientId}
                onChange={(e) => setClientId(e.target.value)}
                placeholder={config?.is_configured ? '••••••••' : 'Enter Client ID'}
                className="w-full px-3.5 py-2 rounded-xl text-sm border border-gray-200 dark:border-dark-border bg-gray-50/50 dark:bg-slate-900/60 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300">
                  Client Secret / API Key
                </label>
                {config?.is_configured && (
                  <span className="text-[10px] text-gray-400">
                    Leave blank to preserve existing key
                  </span>
                )}
              </div>
              <div className="relative">
                <input
                  type={showSecret ? 'text' : 'password'}
                  value={clientSecret}
                  onChange={(e) => setClientSecret(e.target.value)}
                  placeholder={config?.is_configured ? '••••••••••••••••' : 'Enter Secret'}
                  className="w-full px-3.5 py-2 pr-10 rounded-xl text-sm border border-gray-200 dark:border-dark-border bg-gray-50/50 dark:bg-slate-900/60 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                <button
                  type="button"
                  onClick={() => setShowSecret(!showSecret)}
                  className="absolute right-3 top-2.5 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"
                >
                  {showSecret ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {isTimocom ? (
              <>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                    Customer Account Number
                  </label>
                  <input
                    type="text"
                    value={accountId}
                    onChange={(e) => setAccountId(e.target.value)}
                    placeholder="e.g. TC-40912"
                    className="w-full px-3.5 py-2 rounded-xl text-sm border border-gray-200 dark:border-dark-border bg-gray-50/50 dark:bg-slate-900/60 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </>
            ) : (
              <>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                    Group ID / Shipper Domain ID
                  </label>
                  <input
                    type="text"
                    value={groupId}
                    onChange={(e) => setGroupId(e.target.value)}
                    placeholder="e.g. GRP-CENTRAL-EU"
                    className="w-full px-3.5 py-2 rounded-xl text-sm border border-gray-200 dark:border-dark-border bg-gray-50/50 dark:bg-slate-900/60 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </>
            )}
          </div>

          {/* Enablement Toggle */}
          <div className="flex items-center justify-between p-3 rounded-xl bg-gray-50 dark:bg-slate-900/40 border border-gray-100 dark:border-dark-border">
            <div>
              <div className="text-xs font-bold text-gray-900 dark:text-white">Active in Dispatch</div>
              <div className="text-[11px] text-gray-500 dark:text-gray-400">
                Allow rate intelligence querying and automated tendering
              </div>
            </div>
            <input
              type="checkbox"
              checked={isEnabled}
              onChange={(e) => setIsEnabled(e.target.checked)}
              className="w-4 h-4 rounded text-indigo-600 focus:ring-indigo-500 border-gray-300"
            />
          </div>

          {/* Test Feedback Area */}
          {(testResult || testError) && (
            <div
              className={`p-3.5 rounded-xl border text-xs ${
                testResult?.success
                  ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/40 text-emerald-800 dark:text-emerald-300'
                  : 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800/40 text-rose-800 dark:text-rose-300'
              }`}
            >
              <div className="flex items-center gap-2 font-bold mb-1">
                {testResult?.success ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                )}
                {testResult?.success ? 'Connection Successful' : 'Connection Failed'}
                {testResult?.latency_ms ? (
                  <span className="ml-auto text-[10px] font-mono px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300">
                    {testResult.latency_ms}ms
                  </span>
                ) : null}
              </div>
              <p className="leading-relaxed">
                {testResult?.message || testError}
              </p>
            </div>
          )}

          {/* Footer Actions */}
          <div className="flex items-center justify-between pt-2 border-t border-gray-100 dark:border-dark-border gap-3">
            <button
              type="button"
              disabled={testMutation.isPending || saveMutation.isPending}
              onClick={handleTestConnection}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border border-gray-200 dark:border-dark-border bg-white dark:bg-slate-800 text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-slate-700 disabled:opacity-50 transition-colors"
            >
              {testMutation.isPending ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Testing...
                </>
              ) : (
                <>
                  <Zap className="w-3.5 h-3.5 text-amber-500" />
                  Test Connection
                </>
              )}
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2 rounded-xl text-xs font-semibold text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-slate-800 transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saveMutation.isPending}
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm disabled:opacity-50 transition-colors"
              >
                {saveMutation.isPending ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Saving...
                  </>
                ) : (
                  'Save Changes'
                )}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
