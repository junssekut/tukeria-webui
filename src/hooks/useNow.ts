import { useSyncExternalStore } from 'react';

// One shared clock for relative times ("resets in 2h 5m"), ticking every 30s while anything uses it.
const TICK_MS = 30_000;

let now = Date.now();
let timer: number | undefined;
const listeners = new Set<() => void>();

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  now = Date.now();
  if (timer === undefined) {
    timer = window.setInterval(() => {
      now = Date.now();
      listeners.forEach((notify) => notify());
    }, TICK_MS);
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && timer !== undefined) {
      window.clearInterval(timer);
      timer = undefined;
    }
  };
};

const getSnapshot = () => now;

export const useNow = () => useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
