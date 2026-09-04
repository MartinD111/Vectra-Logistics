'use client';

import React, { useState } from 'react';
import { AlertTriangle, AlertCircle, X, Loader2, ShieldAlert } from 'lucide-react';
import { useReportException } from '@/lib/hooks/useDispatchAutomations';

interface DispatchExceptionModalProps {
  isOpen: boolean;
  onClose: () => void;
  loadId: string;
  loadNumber: string;
  onExceptionReported?: () => void;
}

export function DispatchExceptionModal({
  isOpen,
  onClose,
  loadId,
  loadNumber,
  onExceptionReported,
}: DispatchExceptionModalProps) {
  const [exceptionType, setExceptionType] = useState<
    'delay' | 'breakdown' | 'accident' | 'aetr_violation' | 'route_deviation' | 'weather' | 'custom'
  >('delay');
  const [severity, setSeverity] = useState<'warning' | 'critical'>('warning');
  const [location, setLocation] = useState('');
  const [description, setDescription] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const reportExceptionMutation = useReportException();

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!description.trim()) {
      setErrorMessage('Please enter an exception description.');
      return;
    }

    try {
      setErrorMessage(null);
      await reportExceptionMutation.mutateAsync({
        loadId,
        payload: {
          exception_type: exceptionType,
          severity,
          description: description.trim(),
          location: location.trim() || undefined,
        },
      });

      onExceptionReported?.();
      onClose();
    } catch (err: any) {
      setErrorMessage(err?.message || 'Failed to report dispatch exception');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="bg-background border border-border w-full max-w-lg rounded-xl shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-border bg-muted/40">
          <div className="flex items-center gap-2.5">
            <div className={`p-2 rounded-lg ${severity === 'critical' ? 'bg-rose-500/15 text-rose-500' : 'bg-amber-500/15 text-amber-500'}`}>
              <ShieldAlert className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-foreground">
                Report Dispatch Exception
              </h3>
              <p className="text-xs text-muted-foreground">
                Load: <span className="font-mono font-medium text-foreground">{loadNumber}</span> · Emits durable alert event
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Error Alert */}
        {errorMessage && (
          <div className="mx-5 mt-4 p-3 rounded-lg bg-destructive/10 border border-destructive/20 text-destructive text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        {/* Form */}
        <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs">
          <div>
            <label className="block text-muted-foreground mb-1.5 font-medium">
              Exception Severity
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setSeverity('warning')}
                className={`py-2 px-3 rounded-lg border font-medium text-xs flex items-center justify-center gap-2 transition ${
                  severity === 'warning'
                    ? 'border-amber-500 bg-amber-500/10 text-amber-600 dark:text-amber-400 font-semibold ring-1 ring-amber-500/50'
                    : 'border-border bg-background hover:bg-muted text-muted-foreground'
                }`}
              >
                <AlertTriangle className="w-3.5 h-3.5" />
                Warning (Action Required)
              </button>
              <button
                type="button"
                onClick={() => setSeverity('critical')}
                className={`py-2 px-3 rounded-lg border font-medium text-xs flex items-center justify-center gap-2 transition ${
                  severity === 'critical'
                    ? 'border-rose-500 bg-rose-500/10 text-rose-600 dark:text-rose-400 font-semibold ring-1 ring-rose-500/50'
                    : 'border-border bg-background hover:bg-muted text-muted-foreground'
                }`}
              >
                <ShieldAlert className="w-3.5 h-3.5" />
                Critical (Stop / Urgent Alert)
              </button>
            </div>
          </div>

          <div>
            <label className="block text-muted-foreground mb-1.5 font-medium">
              Exception Category
            </label>
            <select
              value={exceptionType}
              onChange={(e) => setExceptionType(e.target.value as any)}
              className="w-full px-3 py-2 rounded-md border border-border bg-background text-foreground text-xs focus:ring-1 focus:ring-primary focus:outline-none"
            >
              <option value="delay">Stop / Delivery Delay</option>
              <option value="breakdown">Vehicle Breakdown</option>
              <option value="accident">Accident / Cargo Damage</option>
              <option value="aetr_violation">AETR Driving Hours Violation</option>
              <option value="route_deviation">Route Deviation / Geofence Alert</option>
              <option value="weather">Severe Weather Condition</option>
              <option value="custom">Other Operational Exception</option>
            </select>
          </div>

          <div>
            <label className="block text-muted-foreground mb-1.5 font-medium">
              Current Location (Optional)
            </label>
            <input
              type="text"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="e.g. A1 Salzburg km 142, Austria"
              className="w-full px-3 py-2 rounded-md border border-border bg-background text-foreground text-xs focus:ring-1 focus:ring-primary focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-muted-foreground mb-1.5 font-medium">
              Detailed Description <span className="text-destructive">*</span>
            </label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe the incident, impact on schedule, and immediate dispatcher actions taken..."
              className="w-full px-3 py-2 rounded-md border border-border bg-background text-foreground text-xs focus:ring-1 focus:ring-primary focus:outline-none resize-none"
              required
            />
          </div>

          <div className="pt-2 flex items-center justify-end gap-2 border-t border-border">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 rounded-md border border-border bg-background hover:bg-muted text-foreground font-medium transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={reportExceptionMutation.isPending}
              className={`flex items-center gap-1.5 px-4 py-1.5 rounded-md font-semibold text-white transition ${
                severity === 'critical'
                  ? 'bg-rose-600 hover:bg-rose-700'
                  : 'bg-amber-600 hover:bg-amber-700'
              } disabled:opacity-50`}
            >
              {reportExceptionMutation.isPending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Submit Exception Alert
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
