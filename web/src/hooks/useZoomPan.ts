import { useState, useRef, useEffect, useCallback } from "react";

export interface ZoomPanTransform {
  x: number;
  y: number;
  k: number;
}

interface UseZoomPanOptions {
  minZoom?: number;
  maxZoom?: number;
  initialZoom?: number;
}

/**
 * Convert browser client (screen) coordinates into exact SVG user-space coordinates,
 * accounting for responsive viewport scaling, aspect ratio letterboxing, and viewBox offsets.
 */
function clientToSvgPoint(
  svgEl: SVGSVGElement,
  clientX: number,
  clientY: number
): { x: number; y: number } {
  const ctm = svgEl.getScreenCTM();
  if (ctm) {
    const pt = svgEl.createSVGPoint();
    pt.x = clientX;
    pt.y = clientY;
    const svgPt = pt.matrixTransform(ctm.inverse());
    return { x: svgPt.x, y: svgPt.y };
  }
  const rect = svgEl.getBoundingClientRect();
  return { x: clientX - rect.left, y: clientY - rect.top };
}

/**
 * Project a point in transformed SVG user-space into CSS pixel coordinates relative to a container.
 */
export function svgToContainerPoint(
  svgEl: SVGSVGElement | null,
  containerEl: HTMLElement | null,
  svgX: number,
  svgY: number
): { x: number; y: number; width: number; height: number } | null {
  if (!svgEl || !containerEl) return null;
  const ctm = svgEl.getScreenCTM();
  const containerRect = containerEl.getBoundingClientRect();
  if (ctm) {
    const pt = svgEl.createSVGPoint();
    pt.x = svgX;
    pt.y = svgY;
    const screenPt = pt.matrixTransform(ctm);
    return {
      x: screenPt.x - containerRect.left,
      y: screenPt.y - containerRect.top,
      width: containerRect.width,
      height: containerRect.height,
    };
  }
  return {
    x: svgX,
    y: svgY,
    width: containerRect.width,
    height: containerRect.height,
  };
}

export function useZoomPan(options: UseZoomPanOptions = {}) {
  const { minZoom = 0.6, maxZoom = 6.0, initialZoom = 1.0 } = options;

  const [transform, setTransform] = useState<ZoomPanTransform>({
    x: 0,
    y: 0,
    k: initialZoom,
  });

  const svgRef = useRef<SVGSVGElement | null>(null);
  const isDraggingRef = useRef(false);
  const hasDraggedRef = useRef(false);
  const dragStartRef = useRef({ svgX: 0, svgY: 0, clientX: 0, clientY: 0, originX: 0, originY: 0 });

  // Native non-passive wheel event listener to prevent page scrolling while zooming
  useEffect(() => {
    const svgEl = svgRef.current;
    if (!svgEl) return;

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const { x: mouseX, y: mouseY } = clientToSvgPoint(svgEl, e.clientX, e.clientY);
      const zoomFactor = e.deltaY < 0 ? 1.15 : 0.87;

      setTransform((prev) => {
        const newK = Math.min(maxZoom, Math.max(minZoom, prev.k * zoomFactor));
        if (newK === prev.k) return prev;

        const ratio = newK / prev.k;
        const newX = mouseX - (mouseX - prev.x) * ratio;
        const newY = mouseY - (mouseY - prev.y) * ratio;

        return { x: newX, y: newY, k: newK };
      });
    };

    svgEl.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      svgEl.removeEventListener("wheel", onWheel);
    };
  }, [minZoom, maxZoom]);

  const onMouseDown = useCallback(
    (e: React.MouseEvent<SVGSVGElement>) => {
      // Only drag on primary left mouse button
      if (e.button !== 0) return;
      const svgEl = svgRef.current;
      if (!svgEl) return;
      const { x: svgX, y: svgY } = clientToSvgPoint(svgEl, e.clientX, e.clientY);
      isDraggingRef.current = true;
      hasDraggedRef.current = false;
      dragStartRef.current = {
        svgX,
        svgY,
        clientX: e.clientX,
        clientY: e.clientY,
        originX: transform.x,
        originY: transform.y,
      };
    },
    [transform.x, transform.y]
  );

  const onMouseMove = useCallback((e: React.MouseEvent<SVGSVGElement>) => {
    if (!isDraggingRef.current) return;
    const svgEl = svgRef.current;
    if (!svgEl) return;

    const clientDist = Math.hypot(
      e.clientX - dragStartRef.current.clientX,
      e.clientY - dragStartRef.current.clientY
    );
    if (clientDist > 4) {
      hasDraggedRef.current = true;
    }

    const { x: currSvgX, y: currSvgY } = clientToSvgPoint(svgEl, e.clientX, e.clientY);
    const dx = currSvgX - dragStartRef.current.svgX;
    const dy = currSvgY - dragStartRef.current.svgY;

    setTransform((prev) => ({
      ...prev,
      x: dragStartRef.current.originX + dx,
      y: dragStartRef.current.originY + dy,
    }));
  }, []);

  const onMouseUp = useCallback(() => {
    isDraggingRef.current = false;
  }, []);

  const onMouseLeave = useCallback(() => {
    isDraggingRef.current = false;
  }, []);

  const zoomAroundCenter = useCallback(
    (factor: number) => {
      const svgEl = svgRef.current;
      if (!svgEl) return;

      const rect = svgEl.getBoundingClientRect();
      const { x: centerX, y: centerY } = clientToSvgPoint(
        svgEl,
        rect.left + rect.width / 2,
        rect.top + rect.height / 2
      );

      setTransform((prev) => {
        const newK = Math.min(maxZoom, Math.max(minZoom, prev.k * factor));
        if (newK === prev.k) return prev;

        const ratio = newK / prev.k;
        const newX = centerX - (centerX - prev.x) * ratio;
        const newY = centerY - (centerY - prev.y) * ratio;

        return { x: newX, y: newY, k: newK };
      });
    },
    [minZoom, maxZoom]
  );

  const zoomIn = useCallback(() => zoomAroundCenter(1.25), [zoomAroundCenter]);
  const zoomOut = useCallback(() => zoomAroundCenter(0.8), [zoomAroundCenter]);
  const resetZoom = useCallback(() => {
    setTransform({ x: 0, y: 0, k: 1.0 });
  }, []);

  return {
    svgRef,
    transform,
    zoomIn,
    zoomOut,
    resetZoom,
    hasDraggedRef,
    handlers: {
      onMouseDown,
      onMouseMove,
      onMouseUp,
      onMouseLeave,
    },
  };
}
