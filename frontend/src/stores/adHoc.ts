import { writable } from 'svelte/store';

export interface AdHocSession {
  sessionKey: string;       // Unique key like "adhoc-1715234567890"
  name: string;             // User-defined name
  hasActiveSession: boolean;
  createdAt: string;
}

export const adHocSessions = writable<AdHocSession[]>([]);
export const selectedAdHoc = writable<string | null>(null);

/**
 * Generate a unique key for an ad-hoc session
 */
export function generateAdHocKey(): string {
  return `adhoc-${Date.now()}`;
}

/**
 * Add a new ad-hoc session
 */
export function addAdHocSession(name: string): string {
  const sessionKey = generateAdHocKey();

  adHocSessions.update(items => [...items, {
    sessionKey,
    name: name || 'Untitled',
    hasActiveSession: false,
    createdAt: new Date().toISOString()
  }]);

  return sessionKey;
}

/**
 * Remove an ad-hoc session
 */
export function removeAdHocSession(sessionKey: string) {
  adHocSessions.update(items =>
    items.filter(item => item.sessionKey !== sessionKey)
  );
}

/**
 * Update ad-hoc session status
 */
export function updateAdHocSession(sessionKey: string, hasActiveSession: boolean) {
  adHocSessions.update(items =>
    items.map(item => {
      if (item.sessionKey === sessionKey) {
        return { ...item, hasActiveSession };
      }
      return item;
    })
  );
}

/**
 * Rename an ad-hoc session
 */
export function renameAdHocSession(sessionKey: string, name: string) {
  adHocSessions.update(items =>
    items.map(item => {
      if (item.sessionKey === sessionKey) {
        return { ...item, name };
      }
      return item;
    })
  );
}
