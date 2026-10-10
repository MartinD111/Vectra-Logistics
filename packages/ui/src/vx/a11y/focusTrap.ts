export function nextFocusIndex(length: number, current: number, shift: boolean): number {
  if (length <= 0) return -1;
  if (current < 0) return shift ? length - 1 : 0;
  if (shift) return current === 0 ? length - 1 : current - 1;
  return current >= length - 1 ? 0 : current + 1;
}
