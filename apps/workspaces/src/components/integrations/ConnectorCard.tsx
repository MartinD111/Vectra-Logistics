'use client';

import { useState } from 'react';
import {
  Cable,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  Plug,
  Unplug,
  RefreshCw,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import {
  useConnectorCatalog,
  useConnectConnector,
  useDisconnectConnector,
  useToggleConnection,
  useTestConnection,
  useConnectionLogs,
} from '@/lib/hooks/useConnectors';
import type { ConnectionLog } from '@/lib/api/connectors.api';

function formatTimestamp(value: string | null): string {
  if (!value) return '—';
  return new Date(value).toLocaleString();
}

function LogRow({ log }: { log: ConnectionLog }) {
  return (
    <div className="py-1.5 text-xs text-gray-600 dark:text-gray-300">
      {log.kind} · {log.status} · {formatTimestamp(log.created_at)}
      {log.error_text ? ` · ${log.error_text}` : ''}
    </div>
  );
}

export default function ConnectorCard({ connectorId }: { connectorId: string }) {
  const { data: catalog, isLoading, isError } = useConnectorCatalog();
  const connect = useConnectConnector();
  const disconnect = useDisconnectConnector();
  const toggle = useToggleConnection();
  const test = useTestConnection();
  const [logsExpanded, setLogsExpanded] = useState(false);

  const entry = catalog?.find((e) => e.definition.id === connectorId);
  const connection = entry?.connection ?? null;

  const { data: logs } = useConnectionLogs(connection?.id ?? null, !!connection);

  if (isLoading) {
    return (
      <div className="saas-card mb-8 flex items-center gap-2 text-gray-400">
        <Loader2 className="w-5 h-5 animate-spin" /> Loading connector…
      </div>
    );
  }

  // WR-04: distinguish "catalog fetch failed" from "connector legitimately
  // not in the catalog" — without this, a failed fetch silently renders
  // nothing, indistinguishable from the connector not existing.
  if (isError) {
    return (
      <div className="saas-card mb-8 flex items-center gap-2 text-red-500 dark:text-red-400 text-sm">
        <AlertTriangle className="w-5 h-5" /> Couldn&apos;t load connector status. Try refreshing the page.
      </div>
    );
  }

  if (!entry) return null;

  const { definition } = entry;
  const status = connection?.status ?? 'disconnected';

  return (
    <div className="saas-card mb-8">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div className="flex items-start gap-4">
          <div className="h-12 w-12 rounded-xl bg-indigo-50 dark:bg-indigo-900/20 flex items-center justify-center flex-shrink-0">
            <Cable className="w-6 h-6 text-indigo-600 dark:text-indigo-400" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-lg font-bold text-gray-900 dark:text-white">{definition.name}</h3>
              {status === 'connected' && (
                <span className="inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400">
                  <CheckCircle2 className="w-3 h-3" /> Connected
                </span>
              )}
              {status === 'error' && (
                <span className="inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-full bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400">
                  <AlertTriangle className="w-3 h-3" /> Error
                </span>
              )}
              {status === 'needs_reauth' && (
                <span className="inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400">
                  <AlertTriangle className="w-3 h-3" /> Needs re-auth
                </span>
              )}
              {definition.demo_only && (
                <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400">
                  DEMO
                </span>
              )}
            </div>
            {definition.description && (
              <p className="text-sm text-gray-500 dark:text-gray-400 mt-1 max-w-md">
                {definition.description}
              </p>
            )}
          </div>
        </div>

        <div className="flex-shrink-0">
          {status === 'needs_reauth' ? (
            <button
              onClick={() => connect.mutate(connectorId)}
              disabled={connect.isPending}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-primary-600 hover:bg-primary-500 text-white text-sm font-semibold disabled:opacity-60"
            >
              {connect.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />} Reconnect
            </button>
          ) : status === 'connected' || status === 'error' ? (
            <button
              onClick={() => connection && disconnect.mutate(connection.id)}
              disabled={disconnect.isPending}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-gray-200 dark:border-dark-border text-sm font-semibold text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-slate-800 disabled:opacity-60"
            >
              {disconnect.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Unplug className="w-4 h-4" />} Disconnect
            </button>
          ) : (
            <button
              onClick={() => connect.mutate(connectorId)}
              disabled={connect.isPending}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-primary-600 hover:bg-primary-500 text-white text-sm font-semibold disabled:opacity-60"
            >
              {connect.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plug className="w-4 h-4" />} Connect
            </button>
          )}
        </div>
      </div>

      {connection && (
        <div className="mt-4 pt-4 border-t border-gray-100 dark:border-dark-border flex items-center justify-between flex-wrap gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              role="switch"
              aria-checked={connection.enabled}
              onClick={() => toggle.mutate({ id: connection.id, enabled: !connection.enabled })}
              disabled={toggle.isPending}
              className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                connection.enabled ? 'bg-primary-600' : 'bg-gray-300 dark:bg-slate-700'
              }`}
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                  connection.enabled ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
            <span className="text-xs font-semibold text-gray-600 dark:text-gray-300">
              {connection.enabled ? 'Enabled' : 'Disabled'}
            </span>
          </div>

          {connection.enabled && (
            <button
              onClick={() => test.mutate(connection.id)}
              disabled={test.isPending}
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-gray-200 dark:border-dark-border text-xs font-semibold text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-slate-800 disabled:opacity-60"
            >
              {test.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />} Test connection
            </button>
          )}
        </div>
      )}

      {connection && logs && logs.length > 0 && (
        <div className="mt-4 bg-gray-50 dark:bg-slate-900/40 border border-gray-100 dark:border-dark-border p-3">
          <div className="text-xs font-black text-gray-900 dark:text-white mb-2">Latest Run</div>
          <LogRow log={logs[0]} />
          {logs.length > 1 && (
            <>
              <button
                type="button"
                onClick={() => setLogsExpanded((v) => !v)}
                className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-primary-600 hover:text-primary-500"
              >
                {logsExpanded ? (
                  <>
                    <ChevronUp className="w-3.5 h-3.5" /> View less
                  </>
                ) : (
                  <>
                    <ChevronDown className="w-3.5 h-3.5" /> View more
                  </>
                )}
              </button>
              {logsExpanded && (
                <div className="mt-2 divide-y divide-gray-100 dark:divide-dark-border">
                  {logs.slice(1).map((log) => (
                    <LogRow key={log.id} log={log} />
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
