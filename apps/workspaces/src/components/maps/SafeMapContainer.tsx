'use client';

import {
  LeafletProvider,
  createLeafletContext,
  type LeafletContextInterface,
} from '@react-leaflet/core';
import {
  Map as LeafletMap,
  type FitBoundsOptions,
  type LatLngBoundsExpression,
  type MapOptions,
} from 'leaflet';
import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';

export interface SafeMapContainerProps extends MapOptions {
  bounds?: LatLngBoundsExpression;
  boundsOptions?: FitBoundsOptions;
  children?: ReactNode;
  className?: string;
  id?: string;
  placeholder?: ReactNode;
  style?: CSSProperties;
  whenReady?: () => void;
  'aria-label'?: string;
}

/**
 * React 18 StrictMode-safe replacement for react-leaflet v4's MapContainer.
 *
 * react-leaflet@4.2.1 initializes Leaflet inside a useCallback ref with empty
 * deps and calls map.remove() inside useEffect([context]). Under React 18
 * StrictMode (Next.js 15 dev), the ref is re-invoked on the same DOM element
 * before cleanup removes `_leaflet_id`, throwing "Map container is already
 * initialized." Creating and destroying the LeafletMap inside a single
 * useEffect guarantees clean teardown on every StrictMode cycle.
 */
export const SafeMapContainer = forwardRef<LeafletMap, SafeMapContainerProps>(
  function SafeMapContainer(
    {
      bounds,
      boundsOptions,
      center,
      children,
      className,
      id,
      placeholder,
      style,
      whenReady,
      zoom,
      'aria-label': ariaLabel,
      ...options
    },
    forwardedRef,
  ) {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const [context, setContext] = useState<LeafletContextInterface | null>(null);
    const initialConfigRef = useRef({ bounds, boundsOptions, center, whenReady, zoom, options });

    useImperativeHandle(forwardedRef, () => (context?.map ?? null) as LeafletMap, [context]);

    useEffect(() => {
      const node = containerRef.current;
      if (!node) return;

      const cfg = initialConfigRef.current;
      const map = new LeafletMap(node, cfg.options);
      if (cfg.center != null && cfg.zoom != null) {
        map.setView(cfg.center, cfg.zoom);
      } else if (cfg.bounds != null) {
        map.fitBounds(cfg.bounds, cfg.boundsOptions);
      }
      if (cfg.whenReady != null) {
        map.whenReady(cfg.whenReady);
      }
      setContext(createLeafletContext(map));

      return () => {
        setContext(null);
        map.remove();
      };
    }, []);

    return (
      <div ref={containerRef} className={className} id={id} style={style} aria-label={ariaLabel}>
        {context ? (
          <LeafletProvider value={context}>{children}</LeafletProvider>
        ) : (
          (placeholder ?? null)
        )}
      </div>
    );
  },
);
