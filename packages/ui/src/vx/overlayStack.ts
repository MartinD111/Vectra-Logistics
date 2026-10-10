// Pure stack of open overlays so only the topmost one reacts to Escape.
export interface OverlayStack {
  push(id: string): void;
  remove(id: string): void;
  isTop(id: string): boolean;
  size(): number;
}

export function createOverlayStack(): OverlayStack {
  let ids: string[] = [];
  return {
    push(id: string): void {
      ids = ids.filter((existing) => existing !== id);
      ids.push(id);
    },
    remove(id: string): void {
      ids = ids.filter((existing) => existing !== id);
    },
    isTop(id: string): boolean {
      return ids.length > 0 && ids[ids.length - 1] === id;
    },
    size(): number {
      return ids.length;
    },
  };
}

export const overlayStack: OverlayStack = createOverlayStack();
