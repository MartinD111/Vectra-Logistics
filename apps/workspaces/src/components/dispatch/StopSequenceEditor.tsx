'use client';

import React, { useState } from 'react';
import {
  ArrowUp,
  ArrowDown,
  MapPin,
  Clock,
  Plus,
  Trash2,
  AlertTriangle,
  Loader2,
} from 'lucide-react';
import { dispatchApi, StopStatus, StopType } from '@/lib/api/dispatch.api';
import type { CollectionRecord } from '@/lib/api/records.api';

interface StopSequenceEditorProps {
  loadId: string;
  stopsCollectionId?: string;
  stops: CollectionRecord[];
  onStopsChanged: () => void;
  onAddStop?: (stopData: {
    location_name: string;
    address: string;
    stop_type: StopType;
    eta?: string;
  }) => Promise<void>;
  onDeleteStop?: (stopId: string) => Promise<void>;
}

export function StopSequenceEditor({
  loadId,
  stops,
  onStopsChanged,
  onAddStop,
  onDeleteStop,
}: StopSequenceEditorProps) {
  const [isReordering, setIsReordering] = useState(false);
  const [updatingStopId, setUpdatingStopId] = useState<string | null>(null);
  const [showAddForm, setShowAddForm] = useState(false);

  // New stop form state
  const [newLocation, setNewLocation] = useState('');
  const [newAddress, setNewAddress] = useState('');
  const [newStopType, setNewStopType] = useState<StopType>('pickup');
  const [newEta, setNewEta] = useState('');
  const [isAdding, setIsAdding] = useState(false);

  // Sort stops by sequence_index
  const sortedStops = [...stops].sort((a, b) => {
    const seqA = (a.props?.sequence_index as number) || 0;
    const seqB = (b.props?.sequence_index as number) || 0;
    return seqA - seqB;
  });

  const handleMove = async (index: number, direction: 'up' | 'down') => {
    if (direction === 'up' && index === 0) return;
    if (direction === 'down' && index === sortedStops.length - 1) return;

    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    const reordered = [...sortedStops];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(targetIndex, 0, moved);

    const orderedIds = reordered.map((s) => s.id);

    try {
      setIsReordering(true);
      await dispatchApi.reorderStops(loadId, orderedIds);
      onStopsChanged();
    } catch (err) {
      console.error('Failed to reorder stops:', err);
    } finally {
      setIsReordering(false);
    }
  };

  const handleStatusChange = async (stopId: string, newStatus: StopStatus) => {
    try {
      setUpdatingStopId(stopId);
      await dispatchApi.updateStopStatus(stopId, newStatus, true);
      onStopsChanged();
    } catch (err) {
      console.error('Failed to update stop status:', err);
    } finally {
      setUpdatingStopId(null);
    }
  };

  const handleCreateStop = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newLocation.trim() || !onAddStop) return;

    try {
      setIsAdding(true);
      await onAddStop({
        location_name: newLocation.trim(),
        address: newAddress.trim(),
        stop_type: newStopType,
        eta: newEta.trim() || undefined,
      });
      setNewLocation('');
      setNewAddress('');
      setNewEta('');
      setShowAddForm(false);
      onStopsChanged();
    } catch (err) {
      console.error('Failed to add stop:', err);
    } finally {
      setIsAdding(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between border-b border-border pb-2">
        <div>
          <h4 className="text-sm font-semibold text-foreground">Stop Sequence</h4>
          <p className="text-xs text-muted-foreground">
            Multi-stop itinerary with automated or manual overrides.
          </p>
        </div>
        {onAddStop && !showAddForm && (
          <button
            type="button"
            onClick={() => setShowAddForm(true)}
            className="flex items-center gap-1 text-xs px-2.5 py-1 bg-primary text-primary-foreground rounded-md hover:bg-primary/90 font-medium transition"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Stop
          </button>
        )}
      </div>

      {/* Add Stop Form */}
      {showAddForm && (
        <form onSubmit={handleCreateStop} className="p-3 bg-muted/40 border border-border rounded-lg space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-foreground">New Stop Details</span>
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="text-xs text-muted-foreground hover:text-foreground"
            >
              Cancel
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div>
              <label className="block text-muted-foreground mb-1">Location Name *</label>
              <input
                type="text"
                required
                value={newLocation}
                onChange={(e) => setNewLocation(e.target.value)}
                placeholder="e.g. Warehouse North"
                className="w-full px-2.5 py-1.5 rounded border border-border bg-background text-foreground text-xs"
              />
            </div>
            <div>
              <label className="block text-muted-foreground mb-1">Stop Type</label>
              <select
                value={newStopType}
                onChange={(e) => setNewStopType(e.target.value as StopType)}
                className="w-full px-2.5 py-1.5 rounded border border-border bg-background text-foreground text-xs"
              >
                <option value="pickup">Pickup</option>
                <option value="delivery">Delivery</option>
                <option value="relay">Relay</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div>
              <label className="block text-muted-foreground mb-1">Address</label>
              <input
                type="text"
                value={newAddress}
                onChange={(e) => setNewAddress(e.target.value)}
                placeholder="Street, City, Postal"
                className="w-full px-2.5 py-1.5 rounded border border-border bg-background text-foreground text-xs"
              />
            </div>
            <div>
              <label className="block text-muted-foreground mb-1">Target ETA</label>
              <input
                type="text"
                value={newEta}
                onChange={(e) => setNewEta(e.target.value)}
                placeholder="e.g. 14:00 CET"
                className="w-full px-2.5 py-1.5 rounded border border-border bg-background text-foreground text-xs"
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={isAdding || !newLocation.trim()}
            className="w-full py-1.5 px-3 bg-primary text-primary-foreground rounded text-xs font-medium hover:bg-primary/90 disabled:opacity-50 flex items-center justify-center gap-1.5"
          >
            {isAdding && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            Confirm & Append Stop
          </button>
        </form>
      )}

      {/* Stops List */}
      {sortedStops.length === 0 ? (
        <div className="text-center py-6 border border-dashed border-border rounded-lg bg-muted/20">
          <MapPin className="w-8 h-8 mx-auto text-muted-foreground/50 mb-2" />
          <p className="text-xs text-muted-foreground">No stops sequenced yet.</p>
        </div>
      ) : (
        <div className="space-y-2">
          {sortedStops.map((stop, idx) => {
            const props = stop.props || {};
            const stopType = (props.stop_type as StopType) || 'pickup';
            const status = (props.status as StopStatus) || 'pending';
            const isOverridden = Boolean(props.manual_override);
            const isUpdating = updatingStopId === stop.id;

            const typeBadgeStyle =
              stopType === 'pickup'
                ? 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20'
                : stopType === 'delivery'
                ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20'
                : 'bg-purple-500/10 text-purple-600 dark:text-purple-400 border-purple-500/20';

            return (
              <div
                key={stop.id}
                className="flex items-center justify-between p-3 border border-border rounded-lg bg-card hover:border-primary/30 transition-all text-xs"
              >
                <div className="flex items-center gap-3 min-w-0">
                  {/* Sequence Number */}
                  <div className="flex items-center justify-center w-6 h-6 rounded-full bg-muted font-bold text-foreground shrink-0">
                    {idx + 1}
                  </div>

                  {/* Reorder Buttons */}
                  <div className="flex flex-col gap-0.5 shrink-0">
                    <button
                      type="button"
                      disabled={idx === 0 || isReordering}
                      onClick={() => handleMove(idx, 'up')}
                      className="p-1 rounded hover:bg-muted text-muted-foreground hover:text-foreground disabled:opacity-20"
                      title="Move Up"
                    >
                      <ArrowUp className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === sortedStops.length - 1 || isReordering}
                      onClick={() => handleMove(idx, 'down')}
                      className="p-1 rounded hover:bg-muted text-muted-foreground hover:text-foreground disabled:opacity-20"
                      title="Move Down"
                    >
                      <ArrowDown className="w-3 h-3" />
                    </button>
                  </div>

                  {/* Info */}
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-foreground truncate">
                        {(props.location_name as string) || `Stop #${idx + 1}`}
                      </span>
                      <span className={`px-1.5 py-0.5 text-[10px] font-medium border rounded uppercase ${typeBadgeStyle}`}>
                        {stopType}
                      </span>
                      {(props.coordinates_status === 'unresolved' ||
                        !props.lat ||
                        !props.lng) && (
                        <span className="flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-semibold rounded bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30">
                          <AlertTriangle className="w-2.5 h-2.5" />
                          Unlocated
                        </span>
                      )}
                      {isOverridden && (
                        <span className="flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-medium rounded bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">
                          <AlertTriangle className="w-2.5 h-2.5" />
                          Manual
                        </span>
                      )}
                    </div>
                    {(props.address as string) && (
                      <p className="text-muted-foreground truncate mt-0.5">
                        {props.address as string}
                      </p>
                    )}
                    {(props.eta as string) && (
                      <div className="flex items-center gap-1 text-[11px] text-muted-foreground mt-0.5">
                        <Clock className="w-3 h-3" />
                        ETA: {props.eta as string}
                      </div>
                    )}
                  </div>
                </div>

                {/* Right controls: status selector & delete */}
                <div className="flex items-center gap-2 shrink-0">
                  <div className="flex items-center gap-1">
                    {isUpdating && <Loader2 className="w-3 h-3 animate-spin text-muted-foreground" />}
                    <select
                      value={status}
                      disabled={isUpdating}
                      onChange={(e) => handleStatusChange(stop.id, e.target.value as StopStatus)}
                      className="px-2 py-1 text-xs rounded border border-border bg-background text-foreground"
                    >
                      <option value="pending">Pending</option>
                      <option value="arrived">Arrived</option>
                      <option value="departed">Departed</option>
                      <option value="completed">Completed</option>
                    </select>
                  </div>

                  {onDeleteStop && (
                    <button
                      type="button"
                      onClick={() => onDeleteStop(stop.id)}
                      className="p-1 text-muted-foreground hover:text-destructive rounded hover:bg-destructive/10 transition"
                      title="Remove Stop"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
