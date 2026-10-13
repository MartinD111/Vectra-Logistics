'use client';

import React, { useState } from 'react';
import {
  BookOpen,
  X,
  Search,
  Truck,
  ShieldAlert,
  ShieldCheck,
  Scale,
  Zap,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  ExternalLink,
  Layers,
  Thermometer,
  FileCheck,
} from 'lucide-react';

export interface LtlPlaybookDrawerProps {
  isOpen: boolean;
  onClose: () => void;
}

export function LtlPlaybookDrawer({ isOpen, onClose }: LtlPlaybookDrawerProps) {
  const [activeSection, setActiveSection] = useState<'overview' | 'capacity' | 'credit' | 'workflow'>('overview');
  const [searchQuery, setSearchQuery] = useState('');

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 overflow-hidden bg-background/80 backdrop-blur-sm flex justify-end transition-all">
      <div className="relative w-full max-w-2xl bg-card border-l border-border shadow-2xl h-full flex flex-col animate-in slide-in-from-right duration-200">
        {/* Header */}
        <div className="px-6 py-4 border-b border-border flex items-center justify-between bg-card shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-primary/10 text-primary border border-primary/20">
              <BookOpen className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-foreground flex items-center gap-2">
                <span>LTL Optimization Playbook</span>
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-primary/15 text-primary border border-primary/30">
                  Standard Operating Procedure
                </span>
              </h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                Algorithmic route consolidation, credit risk guard & dispatch guidelines
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg border border-border hover:bg-muted text-muted-foreground hover:text-foreground transition"
            title="Close Playbook"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="px-6 pt-3 pb-2 border-b border-border bg-muted/20 shrink-0">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center p-1 rounded-lg bg-muted/60 border border-border/80 text-xs">
              <button
                type="button"
                onClick={() => setActiveSection('overview')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md font-medium transition ${
                  activeSection === 'overview'
                    ? 'bg-card text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <Zap className="w-3.5 h-3.5" />
                <span>Overview</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveSection('capacity')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md font-medium transition ${
                  activeSection === 'capacity'
                    ? 'bg-card text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <Scale className="w-3.5 h-3.5" />
                <span>Capacity & Rules</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveSection('credit')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md font-medium transition ${
                  activeSection === 'credit'
                    ? 'bg-card text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <ShieldAlert className="w-3.5 h-3.5" />
                <span>Credit Guard</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveSection('workflow')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md font-medium transition ${
                  activeSection === 'workflow'
                    ? 'bg-card text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Runbook</span>
              </button>
            </div>
          </div>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6 text-xs text-foreground leading-relaxed">
          {/* Section: Overview */}
          {activeSection === 'overview' && (
            <div className="space-y-6">
              <div className="rounded-xl border border-indigo-500/20 bg-indigo-500/5 p-4 space-y-2">
                <h3 className="text-sm font-semibold text-indigo-700 dark:text-indigo-300 flex items-center gap-2">
                  <Zap className="w-4 h-4 text-indigo-500" />
                  Intelligent LTL Consolidation Engine
                </h3>
                <p className="text-muted-foreground">
                  The Vectra LTL engine connects unassigned partial shipments with linehaul freight corridors to minimize empty vehicle miles and maximize operating margin.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="p-4 rounded-xl border border-border bg-card space-y-2">
                  <div className="flex items-center gap-2 font-semibold text-foreground">
                    <Truck className="w-4 h-4 text-blue-500" />
                    <span>Corridor Detour Insertions</span>
                  </div>
                  <p className="text-muted-foreground">
                    Scans unassigned shipments against active loads. Calculates additional driving distance (km), added time, and marginal operating cost (€1.20/km) to yield net marginal profit.
                  </p>
                </div>

                <div className="p-4 rounded-xl border border-border bg-card space-y-2">
                  <div className="flex items-center gap-2 font-semibold text-foreground">
                    <Layers className="w-4 h-4 text-purple-500" />
                    <span>Freight Bundler</span>
                  </div>
                  <p className="text-muted-foreground">
                    Combinatorial bundling combines 2–5 partial shipments along mutual origin-destination transit corridors into completely new multi-stop full truckloads.
                  </p>
                </div>
              </div>

              <div className="p-4 rounded-xl border border-border bg-card space-y-3">
                <h4 className="font-semibold text-foreground flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                  Key Metrics Monitored
                </h4>
                <ul className="space-y-2 text-muted-foreground list-disc list-inside">
                  <li><strong className="text-foreground">Margin Contribution (€):</strong> Added freight revenue minus detour operating fuel and toll expenses.</li>
                  <li><strong className="text-foreground">Detour Ratio (%):</strong> Percentage of additional kilometers incurred relative to the primary linehaul leg (max threshold 30%).</li>
                  <li><strong className="text-foreground">Bottleneck Spare Capacity:</strong> Minimum residual weight, pallet spaces, and volume along any single transit segment.</li>
                </ul>
              </div>
            </div>
          )}

          {/* Section: Capacity */}
          {activeSection === 'capacity' && (
            <div className="space-y-6">
              <div className="rounded-xl border border-border bg-card p-4 space-y-3">
                <h3 className="text-sm font-semibold text-foreground flex items-center gap-2">
                  <Scale className="w-4 h-4 text-primary" />
                  Standard Vehicle Presets & Limits
                </h3>
                <div className="grid grid-cols-3 gap-3 pt-1">
                  <div className="p-3 rounded-lg border border-border bg-muted/30">
                    <div className="font-semibold text-foreground">Semi-Trailer (24t)</div>
                    <div className="text-[11px] text-muted-foreground mt-1">24,000 kg Payload</div>
                    <div className="text-[11px] text-muted-foreground">33 EUR-Pallets</div>
                    <div className="text-[11px] text-muted-foreground">90.0 m³ Volume</div>
                  </div>
                  <div className="p-3 rounded-lg border border-border bg-muted/30">
                    <div className="font-semibold text-foreground">Rigid Truck (18t)</div>
                    <div className="text-[11px] text-muted-foreground mt-1">10,000 kg Payload</div>
                    <div className="text-[11px] text-muted-foreground">18 EUR-Pallets</div>
                    <div className="text-[11px] text-muted-foreground">45.0 m³ Volume</div>
                  </div>
                  <div className="p-3 rounded-lg border border-border bg-muted/30">
                    <div className="font-semibold text-foreground">Van (3.5t)</div>
                    <div className="text-[11px] text-muted-foreground mt-1">1,200 kg Payload</div>
                    <div className="text-[11px] text-muted-foreground">4 EUR-Pallets</div>
                    <div className="text-[11px] text-muted-foreground">14.0 m³ Volume</div>
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-amber-500/20 bg-amber-500/5 p-4 space-y-2">
                <h4 className="text-sm font-semibold text-amber-700 dark:text-amber-400 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-500" />
                  Sequential Leg Overload Protection
                </h4>
                <p className="text-muted-foreground">
                  The system evaluates trailer capacity dynamically stop-by-stop. Even if the trailer will be empty at final delivery, any intermediate stop that causes payload or pallet overload will trigger a strict rejection by the engine.
                </p>
              </div>

              <div className="p-4 rounded-xl border border-border bg-card space-y-3">
                <h4 className="font-semibold text-foreground flex items-center gap-2">
                  <Thermometer className="w-4 h-4 text-blue-500" />
                  Cargo Compatibility & Segregation
                </h4>
                <div className="space-y-2 text-muted-foreground">
                  <div className="flex items-start gap-2">
                    <span className="font-semibold text-foreground shrink-0">• Temperature:</span>
                    <span>Ambient, Refrigerated (Chilled 2°C–8°C), and Frozen (-18°C) cannot be mixed in single-compartment trailers.</span>
                  </div>
                  <div className="flex items-start gap-2">
                    <span className="font-semibold text-foreground shrink-0">• ADR Hazmat:</span>
                    <span>Dangerous goods require certified drivers/equipment and cannot be co-loaded with foodstuffs or incompatible chemical classes.</span>
                  </div>
                  <div className="flex items-start gap-2">
                    <span className="font-semibold text-foreground shrink-0">• Food Grade:</span>
                    <span>Food shipments require verified clean trailers free of industrial residue or odors.</span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Section: Credit Guard */}
          {activeSection === 'credit' && (
            <div className="space-y-6">
              <div className="rounded-xl border border-rose-500/20 bg-rose-500/5 p-4 space-y-2">
                <h3 className="text-sm font-semibold text-rose-700 dark:text-rose-400 flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 text-rose-500" />
                  Hard Credit-Risk Semaphore Enforcement
                </h3>
                <p className="text-muted-foreground">
                  Dispatchers are strictly prevented from assigning loads or committing consolidations to clients with delinquent payment records or who have exceeded their authorized credit limit.
                </p>
              </div>

              <div className="space-y-3">
                <h4 className="font-semibold text-foreground">Semaphore Indicators</h4>
                <div className="space-y-2">
                  <div className="p-3 rounded-lg border border-emerald-500/20 bg-emerald-500/5 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <ShieldCheck className="w-4 h-4 text-emerald-500" />
                      <div>
                        <div className="font-semibold text-emerald-700 dark:text-emerald-400">Approved (Green)</div>
                        <div className="text-[11px] text-muted-foreground">Client balance is within safe bounds (&lt; 80% limit). Immediate 1-click assignment permitted.</div>
                      </div>
                    </div>
                  </div>

                  <div className="p-3 rounded-lg border border-amber-500/20 bg-amber-500/5 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4 text-amber-500" />
                      <div>
                        <div className="font-semibold text-amber-700 dark:text-amber-400">High Risk (Yellow)</div>
                        <div className="text-[11px] text-muted-foreground">Outstanding balance between 80% and 100% of credit limit. Proceed with caution.</div>
                      </div>
                    </div>
                  </div>

                  <div className="p-3 rounded-lg border border-rose-500/20 bg-rose-500/5 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <ShieldAlert className="w-4 h-4 text-rose-500" />
                      <div>
                        <div className="font-semibold text-rose-700 dark:text-rose-400">Credit Hold / Over Limit (Red)</div>
                        <div className="text-[11px] text-muted-foreground">Balance exceeds credit limit. Assignment hard-blocked with HTTP 403 Forbidden.</div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="p-4 rounded-xl border border-border bg-card space-y-3">
                <h4 className="font-semibold text-foreground flex items-center gap-2">
                  <FileCheck className="w-4 h-4 text-primary" />
                  Resolving a Credit Block
                </h4>
                <ol className="space-y-2 text-muted-foreground list-decimal list-inside">
                  <li>Right-click or open the client profile in the CRM module in a new tab.</li>
                  <li>Verify unpaid invoices or pending bank wire confirmations.</li>
                  <li>Have the credit/finance controller update the credit ceiling or record the payment.</li>
                  <li>Refresh the LTL Consolidation Hub or re-run the scan. The semaphore turns green, allowing the consolidation to be committed.</li>
                </ol>
              </div>
            </div>
          )}

          {/* Section: Workflow */}
          {activeSection === 'workflow' && (
            <div className="space-y-6">
              <div className="rounded-xl border border-border bg-card p-4 space-y-3">
                <h3 className="text-sm font-semibold text-foreground flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                  Standard Dispatcher Execution Runbook
                </h3>
                <div className="space-y-4 pt-2">
                  <div className="flex items-start gap-3">
                    <div className="w-6 h-6 rounded-full bg-primary/10 text-primary font-bold flex items-center justify-center shrink-0">1</div>
                    <div className="space-y-1">
                      <div className="font-semibold text-foreground">Launch Consolidation Hub</div>
                      <p className="text-muted-foreground">Click the &quot;LTL Consolidation Hub&quot; button in the dispatch top navigation to open opportunities drawer.</p>
                    </div>
                  </div>

                  <div className="flex items-start gap-3">
                    <div className="w-6 h-6 rounded-full bg-primary/10 text-primary font-bold flex items-center justify-center shrink-0">2</div>
                    <div className="space-y-1">
                      <div className="font-semibold text-foreground">Scan Freight Corridors</div>
                      <p className="text-muted-foreground">Click &quot;Scan Corridor&quot; or &quot;Generate Bundles&quot; to initiate the matching engine algorithm run.</p>
                    </div>
                  </div>

                  <div className="flex items-start gap-3">
                    <div className="w-6 h-6 rounded-full bg-primary/10 text-primary font-bold flex items-center justify-center shrink-0">3</div>
                    <div className="space-y-1">
                      <div className="font-semibold text-foreground">Inspect Route Detour & Margins</div>
                      <p className="text-muted-foreground">Click &quot;Preview on Map&quot;. Inspect the purple consolidated route detour waypoints, added kilometers, and profit margin contribution.</p>
                    </div>
                  </div>

                  <div className="flex items-start gap-3">
                    <div className="w-6 h-6 rounded-full bg-primary/10 text-primary font-bold flex items-center justify-center shrink-0">4</div>
                    <div className="space-y-1">
                      <div className="font-semibold text-foreground">Sequence Waypoints (Optional)</div>
                      <p className="text-muted-foreground">Expand the bundle in the drawer and use the drag-and-drop Stop Sequence Editor if pickup/delivery timing requires custom reordering.</p>
                    </div>
                  </div>

                  <div className="flex items-start gap-3">
                    <div className="w-6 h-6 rounded-full bg-primary/10 text-primary font-bold flex items-center justify-center shrink-0">5</div>
                    <div className="space-y-1">
                      <div className="font-semibold text-foreground">1-Click Commit to Dispatch</div>
                      <p className="text-muted-foreground">Click &quot;Commit to Dispatch Queue&quot;. The system validates credit limits, mutates Load and Stops records, links Shipments, and publishes durable outbox events.</p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-border bg-card flex items-center justify-between text-xs shrink-0">
          <span className="text-muted-foreground">Vectra Logistics Platform v11.0</span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg bg-primary text-primary-foreground font-semibold hover:bg-primary/90 transition shadow-sm"
          >
            Close Runbook
          </button>
        </div>
      </div>
    </div>
  );
}

export default LtlPlaybookDrawer;
