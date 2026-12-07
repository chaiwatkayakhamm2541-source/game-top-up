import { useSyncExternalStore } from "react";

/**
 * Shopping cart (owner 2026-12-07): packs with a quantity, kept in this
 * browser (localStorage) until checkout. Prices are never stored here: the
 * cart page and the server always read them from the live catalog.
 */
export type CartItem = { gameId: string; packageId: string; qty: number };
export type CartState = { items: CartItem[]; /** Grows on every "+": the header pops "+1". */ bumps: number };

const KEY = "rts-cart-v1";
export const MAX_QTY = 99;
const EMPTY: CartState = { items: [], bumps: 0 };
let state: CartState = EMPTY;
let loaded = false;
const listeners = new Set<() => void>();

/** Keeps only well-formed items, merges duplicates and caps quantities. */
export function cleanItems(raw: unknown): CartItem[] {
  if (!Array.isArray(raw)) return [];
  const out: CartItem[] = [];
  for (const row of raw) {
    if (!row || typeof row !== "object") continue;
    const { gameId, packageId, qty } = row as Record<string, unknown>;
    if (typeof gameId !== "string" || typeof packageId !== "string" || !gameId || !packageId) continue;
    const n = Math.min(MAX_QTY, Math.max(0, Math.floor(Number(qty) || 0)));
    if (!n) continue;
    const same = out.find((item) => item.gameId === gameId && item.packageId === packageId);
    if (same) same.qty = Math.min(MAX_QTY, same.qty + n);
    else out.push({ gameId: gameId.slice(0, 40), packageId: packageId.slice(0, 40), qty: n });
  }
  return out.slice(0, 50);
}

/** New item list after changing one pack's quantity by `delta` (0 or less removes it). */
export function changeQty(items: CartItem[], gameId: string, packageId: string, delta: number): CartItem[] {
  const current = items.find((item) => item.gameId === gameId && item.packageId === packageId)?.qty ?? 0;
  const next = Math.min(MAX_QTY, Math.max(0, current + delta));
  if (next === 0) return items.filter((item) => !(item.gameId === gameId && item.packageId === packageId));
  if (current === 0) return [...items, { gameId, packageId, qty: next }];
  return items.map((item) => (item.gameId === gameId && item.packageId === packageId ? { ...item, qty: next } : item));
}

function load() {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  try {
    state = { items: cleanItems(JSON.parse(window.localStorage.getItem(KEY) ?? "[]")), bumps: 0 };
  } catch {
    state = EMPTY;
  }
  // Another tab changed the cart.
  window.addEventListener("storage", (event) => {
    if (event.key !== KEY) return;
    try {
      state = { ...state, items: cleanItems(JSON.parse(event.newValue ?? "[]")) };
    } catch {
      state = { ...state, items: [] };
    }
    listeners.forEach((fn) => fn());
  });
}

function save(items: CartItem[], bump: boolean) {
  state = { items, bumps: state.bumps + (bump ? 1 : 0) };
  try {
    window.localStorage.setItem(KEY, JSON.stringify(items));
  } catch {
    // private mode / full storage: the cart still works for this page view
  }
  listeners.forEach((fn) => fn());
}

export const cart = {
  add(gameId: string, packageId: string, delta = 1) {
    load();
    save(changeQty(state.items, gameId, packageId, delta), delta > 0);
  },
  set(gameId: string, packageId: string, qty: number) {
    load();
    const current = state.items.find((i) => i.gameId === gameId && i.packageId === packageId)?.qty ?? 0;
    save(changeQty(state.items, gameId, packageId, qty - current), false);
  },
  remove(gameId: string, packageId: string) {
    load();
    save(changeQty(state.items, gameId, packageId, -MAX_QTY), false);
  },
  clear() {
    load();
    save([], false);
  },
};

function subscribe(fn: () => void) {
  load();
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function useCart(): CartState {
  return useSyncExternalStore(
    subscribe,
    () => {
      load();
      return state;
    },
    () => EMPTY,
  );
}

export function cartCount(items: CartItem[]) {
  return items.reduce((sum, item) => sum + item.qty, 0);
}
