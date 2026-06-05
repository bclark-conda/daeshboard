import { writable, derived } from 'svelte/store';
import type { JiraTicket } from './tickets';

export interface NonSprintTicketState {
  ticket: JiraTicket;
  hasActiveSession: boolean;
  isManual: boolean;
}

export const nonSprintTickets = writable<NonSprintTicketState[]>([]);
export const selectedNonSprintTicket = writable<string | null>(null);
export const isLoadingNonSprint = writable(false);

// Manual tickets are stored in localStorage and persist until removed
export const manualTicketKeys = writable<string[]>([]);

// Load manual ticket keys from localStorage
export function loadManualTicketKeys(): string[] {
  try {
    const stored = localStorage.getItem('daeshboard:manualTickets');
    return stored ? JSON.parse(stored) : [];
  } catch {
    return [];
  }
}

// Save manual ticket keys to localStorage
export function saveManualTicketKeys(keys: string[]) {
  try {
    localStorage.setItem('daeshboard:manualTickets', JSON.stringify(keys));
    manualTicketKeys.set(keys);
  } catch (error) {
    console.error('Failed to save manual tickets:', error);
  }
}

// Add a manual ticket
export function addManualTicket(ticketKey: string) {
  const keys = loadManualTicketKeys();
  if (!keys.includes(ticketKey)) {
    keys.push(ticketKey);
    saveManualTicketKeys(keys);
  }
}

// Remove a manual ticket
export function removeManualTicket(ticketKey: string) {
  const keys = loadManualTicketKeys();
  const filtered = keys.filter(k => k !== ticketKey);
  saveManualTicketKeys(filtered);
}

// Load non-sprint tickets (auto-discovered + manual)
export async function loadNonSprintTickets() {
  console.log('[nonSprintTickets] loadNonSprintTickets called');
  isLoadingNonSprint.set(true);
  try {
    // Get user email from settings
    const settingsRes = await fetch('http://localhost:3001/api/settings');
    const settings = await settingsRes.json();
    const email = settings.user?.email;
    console.log('[nonSprintTickets] user email:', email);

    // Fetch auto-discovered tickets (only if email is configured)
    let autoTickets: JiraTicket[] = [];
    if (email) {
      const autoRes = await fetch(`http://localhost:3001/api/tickets/non-sprint/${encodeURIComponent(email)}`);
      autoTickets = autoRes.ok ? await autoRes.json() : [];
      console.log('[nonSprintTickets] auto-discovered tickets:', autoTickets.length);
    } else {
      console.warn('[nonSprintTickets] No user email configured, skipping auto-discovery (manual tickets will still work)');
    }

    // Fetch manual tickets
    const manualKeys = loadManualTicketKeys();
    console.log('[nonSprintTickets] manual ticket keys:', manualKeys);
    const manualPromises = manualKeys.map(async (key) => {
      try {
        console.log('[nonSprintTickets] fetching manual ticket:', key);
        const res = await fetch(`http://localhost:3001/api/tickets/${key}`);
        const data = res.ok ? await res.json() : null;
        console.log('[nonSprintTickets] fetched ticket data for', key, ':', data);
        return data;
      } catch (error) {
        console.error('[nonSprintTickets] error fetching ticket', key, ':', error);
        return null;
      }
    });
    const manualTickets = (await Promise.all(manualPromises)).filter(Boolean) as JiraTicket[];
    console.log('[nonSprintTickets] manual tickets fetched:', manualTickets.length);

    // Merge tickets, marking which are manual
    const autoStates: NonSprintTicketState[] = autoTickets.map(t => ({
      ticket: t,
      hasActiveSession: false,
      isManual: false
    }));

    const manualStates: NonSprintTicketState[] = manualTickets.map(t => ({
      ticket: t,
      hasActiveSession: false,
      isManual: true
    }));

    // Remove duplicates (manual takes precedence)
    const allStates = [...manualStates];
    for (const autoState of autoStates) {
      if (!allStates.find(s => s.ticket.key === autoState.ticket.key)) {
        allStates.push(autoState);
      }
    }

    console.log('[nonSprintTickets] total tickets after merge:', allStates.length);
    nonSprintTickets.set(allStates);
  } catch (error) {
    console.error('Failed to load non-sprint tickets:', error);
    nonSprintTickets.set([]);
  } finally {
    isLoadingNonSprint.set(false);
  }
}

// Update session state for a ticket
export function updateNonSprintTicketSession(ticketKey: string, hasActiveSession: boolean) {
  nonSprintTickets.update(tickets =>
    tickets.map(t =>
      t.ticket.key === ticketKey
        ? { ...t, hasActiveSession }
        : t
    )
  );
}

// Refresh a single ticket
export async function refreshNonSprintTicket(ticketKey: string) {
  try {
    const res = await fetch(`http://localhost:3001/api/tickets/${ticketKey}`);
    if (!res.ok) return;

    const updatedTicket: JiraTicket = await res.json();

    nonSprintTickets.update(tickets =>
      tickets.map(t =>
        t.ticket.key === ticketKey
          ? { ...t, ticket: updatedTicket }
          : t
      )
    );
  } catch (error) {
    console.error(`Failed to refresh ticket ${ticketKey}:`, error);
  }
}
