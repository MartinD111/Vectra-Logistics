export interface ScrollLockTarget {
  style: { overflow: string };
}

export function createScrollLock(target: ScrollLockTarget): { acquire(): () => void; count(): number } {
  let locks = 0;
  let original = '';
  return {
    acquire(): () => void {
      if (locks === 0) {
        original = target.style.overflow;
        target.style.overflow = 'hidden';
      }
      locks += 1;
      let released = false;
      return (): void => {
        if (released) return;
        released = true;
        locks -= 1;
        if (locks === 0) target.style.overflow = original;
      };
    },
    count(): number {
      return locks;
    },
  };
}

let bodyLock: ReturnType<typeof createScrollLock> | null = null;
let bodyLockTarget: ScrollLockTarget | null = null;

// Reads document.body at call time so importing under node or SSR never throws.
export function acquireBodyScrollLock(): () => void {
  if (typeof document === 'undefined' || !document.body) return (): void => {};
  if (!bodyLock || bodyLockTarget !== document.body) {
    bodyLockTarget = document.body;
    bodyLock = createScrollLock(document.body);
  }
  return bodyLock.acquire();
}
