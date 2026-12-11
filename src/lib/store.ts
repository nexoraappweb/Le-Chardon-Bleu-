// Store global minimal (useSyncExternalStore) : configuration du client, données publiques, remise, exports.
import { useSyncExternalStore } from 'react';
import { api } from './api';
import type { Config, Discount, PublicData } from './types';

export interface State {
  pub: PublicData | null;
  loadError: string | null;
  config: Config;
  photo: string | null; // data URL (jpeg réduit)
  discount: Discount | null;
  exports: { key: string; files: Record<string, string> } | null; // nom → dataURL png
}

const CFG_KEY = 'dm.config.v2';
const PHOTO_KEY = 'dm.photo.v2';
const emptyConfig = (): Config => ({
  widgets: [], format: '', style: '', color: '', ambiance: '', answers: {}, customText: '', placements: {}, offerId: null,
});

function load<T>(storage: Storage, key: string, fallback: T): T {
  try { const v = storage.getItem(key); return v ? (JSON.parse(v) as T) : fallback; } catch { return fallback; }
}
function save(storage: Storage, key: string, value: unknown) {
  try { if (value === null) storage.removeItem(key); else storage.setItem(key, JSON.stringify(value)); } catch { /* quota / navigation privée */ }
}

let state: State = {
  pub: null, loadError: null, discount: null, exports: null,
  config: { ...emptyConfig(), ...load<Partial<Config>>(localStorage, CFG_KEY, {}) },
  photo: load<string | null>(sessionStorage, PHOTO_KEY, null),
};
const listeners = new Set<() => void>();

export const getState = () => state;
export function setState(patch: Partial<State> | ((s: State) => Partial<State>)) {
  const p = typeof patch === 'function' ? patch(state) : patch;
  const prev = state; state = { ...state, ...p };
  if (state.config !== prev.config) { save(localStorage, CFG_KEY, state.config); queueSync(); }
  if (state.photo !== prev.photo) { save(sessionStorage, PHOTO_KEY, state.photo); state = { ...state, exports: null }; }
  if (state.config !== prev.config && (state.config.widgets !== prev.config.widgets || state.config.style !== prev.config.style || state.config.color !== prev.config.color
    || state.config.ambiance !== prev.config.ambiance || state.config.format !== prev.config.format || state.config.customText !== prev.config.customText
    || state.config.placements !== prev.config.placements || state.config.answers !== prev.config.answers)) state = { ...state, exports: null };
  listeners.forEach((l) => l());
}
export function useStore<T>(sel: (s: State) => T): T {
  return useSyncExternalStore((cb) => { listeners.add(cb); return () => listeners.delete(cb); }, () => sel(state), () => sel(state));
}
export const updateConfig = (patch: Partial<Config>) => setState((s) => ({ config: { ...s.config, ...patch } }));
export const resetConfig = () => setState({ config: emptyConfig(), photo: null, exports: null });

let syncTimer: ReturnType<typeof setTimeout> | undefined;
function queueSync() {
  clearTimeout(syncTimer);
  syncTimer = setTimeout(() => { const { config } = state; api('PUT', '/api/session', { selections: config, answers: config.answers }).catch(() => {}); }, 500);
}

export async function boot() {
  try {
    const [pub, sess] = await Promise.all([api<PublicData>('GET', '/api/public'), api<{ discount: Discount | null }>('GET', '/api/session')]);
    setState({ pub, discount: sess.discount, loadError: null });
  } catch (e: any) {
    setState({ loadError: e.message || 'Chargement impossible' });
  }
}

// Sélecteurs utilitaires
export const items = (pub: PublicData | null, kind: string) => (pub?.catalog || []).filter((c) => c.kind === kind).sort((a, b) => a.sort - b.sort);
export const itemById = (pub: PublicData | null, id: string) => pub?.catalog.find((c) => c.id === id);
