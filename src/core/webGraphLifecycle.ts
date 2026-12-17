export interface WebGraphLifecycleHandle {
  abort: () => void;
  isActive: () => boolean;
}

const activeHandles = new Set<WebGraphLifecycleHandle>();

export function getActiveWebGraphListenerCount(): number {
  return activeHandles.size;
}

export function clientToSvgPoint(params: {
  clientX: number;
  clientY: number;
  rect: { left: number; top: number; width: number; height: number };
  viewBoxWidth: number;
  viewBoxHeight: number;
}): { x: number; y: number } {
  const safeWidth = Math.max(1, params.rect.width);
  const safeHeight = Math.max(1, params.rect.height);
  const scaleX = params.viewBoxWidth / safeWidth;
  const scaleY = params.viewBoxHeight / safeHeight;
  return {
    x: (params.clientX - params.rect.left) * scaleX,
    y: (params.clientY - params.rect.top) * scaleY,
  };
}

export function mountWebGraphCanvas(handlers: {
  onPointerMove?: (e: PointerEvent) => void;
  onPointerUp?: (e: PointerEvent) => void;
  onResize?: () => void;
}): WebGraphLifecycleHandle {
  const controller = new AbortController();
  let active = true;

  if (typeof window !== 'undefined') {
    if (handlers.onPointerMove) {
      window.addEventListener('pointermove', handlers.onPointerMove, {
        signal: controller.signal,
      });
    }
    if (handlers.onPointerUp) {
      window.addEventListener('pointerup', handlers.onPointerUp, {
        signal: controller.signal,
      });
      window.addEventListener('pointercancel', handlers.onPointerUp, {
        signal: controller.signal,
      });
    }
    if (handlers.onResize) {
      window.addEventListener('resize', handlers.onResize, {
        signal: controller.signal,
        passive: true,
      });
    }
  }

  const handle: WebGraphLifecycleHandle = {
    abort: () => {
      if (!active) return;
      active = false;
      controller.abort();
      activeHandles.delete(handle);
    },
    isActive: () => active,
  };

  activeHandles.add(handle);
  return handle;
}

export function unmountWebGraphCanvas(handle: WebGraphLifecycleHandle | null | undefined): void {
  if (handle) {
    handle.abort();
  }
}
