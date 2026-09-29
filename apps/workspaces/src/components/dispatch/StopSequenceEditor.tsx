'use client';

import React, { useState } from 'react';
import {
  MapPin,
  Clock,
  Plus,
  Trash2,
  AlertTriangle,
  Loader2,
  GripVertical,
} from 'lucide-react';
import {
  DndContext,
  closestCenter,
  PointerSensor,
  useSensor,
  useSensors,
  DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
  arrayMove,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { dispatchApi, StopStatus, StopType } from '@/lib/api/dispatch.api';
import type { CollectionRecord } from '@/lib/api/records.api';

export interface StopSequenceEditorProps {
  loadId?: string;
  stopsCollectionId?: string;
  stops: CollectionRecord[] | any[];
  onStopsChanged?: () => void;
  onReorder?: (newStops: any[]) => void;
  isDraftMode?: boolean;
  onAddStop?: (stopData: {
    location_name: string;
    address: string;
    stop_type: StopType;
    eta?: string;
  }) => Promise<void>;
  onDeleteStop?: (stopId: string) => Promise<void>;
}

function SortableStopItem({
  stop,
  index,
  isDraftMode,
  isUpdating,
  onStatusChange,
  onDeleteStop,
  setErrorMessage,
}: {
  stop: any;
  index: number;
  isDraftMode?: boolean;
  isUpdating: boolean;
  onStatusChange: (stopId: string, status: StopStatus) => void;
  onDeleteStop?: (stopId: string) => Promise<void>;
  setErrorMessage: (msg: string | null) => void;
}) {
  const sortId = stop._sortId || stop.id || `stop-${index}`;
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: sortId });

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  const props = stop.props || stop;
  const stopType = (props.stop_type as StopType) || (stop.stop_type as StopType) || 'pickup';
  const status = (props.status as StopStatus) || (stop.status as StopStatus) || 'pending';
  const isOverridden = Boolean(props.manual_override || stop.manual_override);
  const isDetour = Boolean(props.is_detour || props.detour || stop.is_detour || stop.detour);

  const typeBadgeStyle =
    stopType === 'pickup'
      ? 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20'
      : stopType === 'delivery'
      ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20'
      : 'bg-purple-500/10 text-purple-600 dark:text-purple-400 border-purple-500/20';

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`flex items-center justify-between p-3 border rounded-lg transition-all text-xs ${
        isDragging
          ? 'z-30 opacity-90 shadow-2xl scale-[1.02] ring-2 ring-indigo-500 border-indigo-500 bg-card'
          : 'border-border bg-card hover:border-primary/30'
      }`}
    >
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          {...attributes}
          {...listeners}
          className="p-1 rounded cursor-grab active:cursor-grabbing hover:text-foreground text-muted-foreground/60 transition touch-none"
          title="Drag to reorder stop"
        >
          <GripVertical className="w-4 h-4" />
        </button>

        {/* Sequence Number */}
        <div className="flex items-center justify-center w-6 h-6 rounded-full bg-muted font-bold text-foreground shrink-0 text-xs font-mono">
          {index + 1}
        </div>

        {/* Info */}
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-semibold text-foreground truncate">
              {(props.location_name as string) || (stop.location_name as string) || `Stop #${index + 1}`}
            </span>
            <span className={`px-1.5 py-0.5 text-[10px] font-semibold border rounded uppercase ${typeBadgeStyle}`}>
              {stopType}
            </span>
            {isDetour && (
              <span className="px-1.5 py-0.5 text-[10px] font-semibold rounded bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border border-indigo-500/30">
                DETOUR
              </span>
            )}
            {(props.coordinates_status === 'unresolved' || (!props.lat && !stop.lat)) && (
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
          {(props.address || stop.address) && (
            <p className="text-muted-foreground truncate mt-0.5 text-[11px]">
              {props.address || stop.address}
            </p>
          )}
          {(props.eta || stop.eta) && (
            <div className="flex items-center gap-1 text-[11px] text-muted-foreground mt-0.5 font-mono">
              <Clock className="w-3 h-3" />
              ETA: {props.eta || stop.eta}
            </div>
          )}
        </div>
      </div>

      {/* Right controls: status selector & delete */}
      {!isDraftMode && (
        <div className="flex items-center gap-2 shrink-0">
          <div className="flex items-center gap-1">
            {isUpdating && <Loader2 className="w-3 h-3 animate-spin text-muted-foreground" />}
            <select
              value={status}
              disabled={isUpdating}
              onChange={(e) => onStatusChange(stop.id, e.target.value as StopStatus)}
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
              onClick={() => {
                setErrorMessage(null);
                void onDeleteStop(stop.id).catch((error) =>
                  setErrorMessage(error instanceof Error ? error.message : 'Failed to remove stop')
                );
              }}
              className="p-1 text-muted-foreground hover:text-destructive rounded hover:bg-destructive/10 transition"
              title="Remove Stop"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export function StopSequenceEditor({
  loadId,
  stops,
  onStopsChanged,
  onReorder,
  isDraftMode = false,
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
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 5,
      },
    })
  );

  // Normalize stops and sort by sequence_index
  const normalizedStops = (stops || []).map((stop, idx) => ({
    ...stop,
    _sortId: String(stop.id || stop._sortId || `draft-stop-${idx}`),
    sequence_index: Number(stop.sequence_index ?? stop.props?.sequence_index ?? idx + 1),
  }));

  const sortedStops = [...normalizedStops].sort((a, b) => a.sequence_index - b.sequence_index);

  const handleDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;

    const oldIndex = sortedStops.findIndex((s) => s._sortId === active.id);
    const newIndex = sortedStops.findIndex((s) => s._sortId === over.id);

    if (oldIndex === -1 || newIndex === -1) return;

    const reordered = arrayMove(sortedStops, oldIndex, newIndex).map((s, idx) => ({
      ...s,
      sequence_index: idx + 1,
      props: s.props ? { ...s.props, sequence_index: idx + 1 } : undefined,
    }));

    if (loadId && !isDraftMode) {
      const orderedIds = reordered.map((s) => s.id);
      try {
        setIsReordering(true);
        setErrorMessage(null);
        await dispatchApi.reorderStops(loadId, orderedIds);
        onStopsChanged?.();
      } catch (err) {
        console.error('Failed to reorder stops:', err);
        setErrorMessage(err instanceof Error ? err.message : 'Failed to reorder stops');
      } finally {
        setIsReordering(false);
      }
    } else {
      onReorder?.(reordered);
    }
  };

  const handleStatusChange = async (stopId: string, newStatus: StopStatus) => {
    try {
      setUpdatingStopId(stopId);
      setErrorMessage(null);
      await dispatchApi.updateStopStatus(stopId, newStatus, true);
      onStopsChanged?.();
    } catch (err) {
      console.error('Failed to update stop status:', err);
      setErrorMessage(err instanceof Error ? err.message : 'Failed to update stop status');
    } finally {
      setUpdatingStopId(null);
    }
  };

  const handleCreateStop = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newLocation.trim() || !onAddStop) return;

    try {
      setIsAdding(true);
      setErrorMessage(null);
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
      onStopsChanged?.();
    } catch (err) {
      console.error('Failed to add stop:', err);
      setErrorMessage(err instanceof Error ? err.message : 'Failed to add stop');
    } finally {
      setIsAdding(false);
    }
  };

  return (
    <div className="space-y-4">
      {errorMessage && <p role="alert" className="text-sm text-destructive">{errorMessage}</p>}
      <div className="flex items-center justify-between border-b border-border pb-2">
        <div>
          <h4 className="text-sm font-semibold text-foreground">Stop Sequence</h4>
          <p className="text-xs text-muted-foreground">
            {isDraftMode
              ? 'Drag waypoints to test alternative routing orders before dispatch.'
              : 'Multi-stop itinerary with automated or manual overrides.'}
          </p>
        </div>
        {onAddStop && !showAddForm && !isDraftMode && (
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
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
          <SortableContext items={sortedStops.map((s) => s._sortId)} strategy={verticalListSortingStrategy}>
            <div className="space-y-2">
              {sortedStops.map((stop, idx) => (
                <SortableStopItem
                  key={stop._sortId}
                  stop={stop}
                  index={idx}
                  isDraftMode={isDraftMode}
                  isUpdating={updatingStopId === stop.id || isReordering}
                  onStatusChange={handleStatusChange}
                  onDeleteStop={onDeleteStop}
                  setErrorMessage={setErrorMessage}
                />
              ))}
            </div>
          </SortableContext>
        </DndContext>
      )}
    </div>
  );
}
