'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { RotateCcw } from 'lucide-react';

export interface SignaturePadProps {
  onChange: (dataUrl: string | null) => void;
}

export function SignaturePad({ onChange }: SignaturePadProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const [hasStroke, setHasStroke] = useState(false);

  const syncDimensions = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(rect.width * dpr);
    canvas.height = Math.round(rect.height * dpr);
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.scale(dpr, dpr);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 2.4;
    }
  }, []);

  useEffect(() => {
    syncDimensions();
    const canvas = canvasRef.current;
    if (!canvas || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      if (!drawingRef.current && !hasStroke) syncDimensions();
    });
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [syncDimensions, hasStroke]);

  const exportCleanPng = useCallback((): string | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    // Render strokes onto a crisp white background so exported signatures
    // remain legible regardless of light/dark cab mode.
    const exportCanvas = document.createElement('canvas');
    exportCanvas.width = canvas.width;
    exportCanvas.height = canvas.height;
    const ctx = exportCanvas.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, exportCanvas.width, exportCanvas.height);
    ctx.drawImage(canvas, 0, 0);
    return exportCanvas.toDataURL('image/png');
  }, []);

  const pointOf = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };

  const handlePointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (canvas.width === 0 || canvas.height === 0) syncDimensions();
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const { x, y } = pointOf(event);
    const ink = getComputedStyle(document.documentElement).getPropertyValue('--vx-ink').trim() || '#0E1726';
    ctx.strokeStyle = ink;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(x, y);
    drawingRef.current = true;
    setHasStroke(true);
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    const { x, y } = pointOf(event);
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const finishStroke = () => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    onChange(exportCleanPng());
  };

  const clear = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (canvas && ctx) {
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.restore();
    }
    setHasStroke(false);
    onChange(null);
  };

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[13px] font-semibold text-vx-ink">
          Podpis prejemnika <span className="font-normal text-vx-ink-2">(neobvezno)</span>
        </span>
        {hasStroke ? (
          <button
            type="button"
            onClick={clear}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-vx-sm px-2 text-xs font-semibold text-vx-ink-2 hover:bg-vx-surface-2 hover:text-vx-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-vx-accent"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Počisti podpis
          </button>
        ) : null}
      </div>
      <div className="drv-signature-box">
        <canvas
          ref={canvasRef}
          aria-label="Polje za podpis prejemnika"
          className="drv-signature-canvas"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finishStroke}
          onPointerCancel={finishStroke}
        />
        {!hasStroke ? (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 flex flex-col items-center justify-end pb-4 text-xs text-vx-ink-3"
          >
            <div className="mb-1.5 w-[76%] border-b border-dashed border-vx-line-strong" />
            <span>Podpišite s prstom ali pisalom</span>
          </div>
        ) : null}
      </div>
    </div>
  );
}
