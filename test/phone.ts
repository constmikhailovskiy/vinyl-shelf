import { act } from "react";

// A controllable matchMedia for jsdom: tests flip "phone width" on and off with setPhone().
type Listener = (e: { matches: boolean }) => void;
const state = ((globalThis as Record<string, unknown>).__phone ??= { on: false, listeners: new Set<Listener>() }) as {
  on: boolean;
  listeners: Set<Listener>;
};

export function installMatchMedia() {
  if (typeof window === "undefined") return;
  window.matchMedia = ((media: string) => ({
    get matches() { return state.on; },
    media,
    onchange: null,
    addEventListener: (_: string, fn: Listener) => state.listeners.add(fn),
    removeEventListener: (_: string, fn: Listener) => state.listeners.delete(fn),
    addListener: (fn: Listener) => state.listeners.add(fn),
    removeListener: (fn: Listener) => state.listeners.delete(fn),
    dispatchEvent: () => true,
  })) as unknown as typeof window.matchMedia;
}

export function setPhone(on: boolean) {
  state.on = on;
  act(() => { for (const fn of [...state.listeners]) fn({ matches: on }); });
}

export function resetPhone() {
  state.on = false;
}
