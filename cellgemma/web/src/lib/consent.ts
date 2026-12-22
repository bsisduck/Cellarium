export type Category = 'preferences' | 'statistics' | 'marketing';
export type Choices = Record<Category, boolean>;
export type Consent = Choices & { necessary: true; version: 1; updated: number; expires: number };
export const denied: Choices = { preferences: false, statistics: false, marketing: false };
const key = 'cellarium-consent';
const lifetimes = 180 * 24 * 60 * 60 * 1000;
export function parseConsent(raw: string | null, now = Date.now()): Consent | null {
  try { const c = JSON.parse(raw || 'null'); return c?.version === 1 && c.necessary === true && c.expires > now && typeof c.updated === 'number' && ['preferences', 'statistics', 'marketing'].every(k => typeof c[k] === 'boolean') ? c : null; } catch { return null; }
}
export function readConsent(): Consent | null { try { return parseConsent(localStorage.getItem(key)); } catch { return null; } }
export function saveConsent(choices: Choices): Consent {
  const now = Date.now(); const value: Consent = { ...choices, necessary: true, version: 1, updated: now, expires: now + lifetimes };
  try { localStorage.setItem(key, JSON.stringify(value)); } catch {}
  window.dispatchEvent(new CustomEvent('cellarium:consent', { detail: value }));
  return value;
}
// Every optional integration must supply a teardown; no optional services ship enabled.
export function registerOptional(category: Category, start: () => () => void) {
  let stop: (() => void) | undefined;
  const apply = () => { const allowed = readConsent()?.[category] === true;
    if (allowed && !stop) stop = start();
    if (!allowed && stop) { stop(); stop = undefined; }
  };
  apply(); window.addEventListener('cellarium:consent', apply); window.addEventListener('storage', apply);
  return () => { stop?.(); window.removeEventListener('cellarium:consent', apply); window.removeEventListener('storage', apply); };
}
