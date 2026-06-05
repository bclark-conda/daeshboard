import fs from 'fs';
import path from 'path';
import os from 'os';

const MAPPING_FILE = path.join(os.homedir(), '.daeshboard', 'session-mappings.json');

export interface SessionMapping {
  ticketNumber: string;        // Just the number: "747"
  currentTicketKey: string;    // Current full key: "DATAN-747"
  tmuxSessionName: string;     // tmux session: "daeshboard-BUSI-747"
  createdAt: string;
  lastAccessedAt: string;
  context?: 'jira' | 'pr' | 'adhoc';  // Session context/type
  userAssignedName?: string;   // User-assigned name for ad hoc sessions
}

interface MappingStore {
  mappings: Record<string, SessionMapping>; // Key: ticket number
}

function ensureMappingFile(): void {
  const dir = path.dirname(MAPPING_FILE);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  if (!fs.existsSync(MAPPING_FILE)) {
    fs.writeFileSync(MAPPING_FILE, JSON.stringify({ mappings: {} }, null, 2));
  }
}

function loadMappings(): MappingStore {
  ensureMappingFile();
  try {
    const content = fs.readFileSync(MAPPING_FILE, 'utf-8');
    return JSON.parse(content);
  } catch (error) {
    console.error('Error loading session mappings:', error);
    return { mappings: {} };
  }
}

function saveMappings(store: MappingStore): void {
  ensureMappingFile();
  try {
    fs.writeFileSync(MAPPING_FILE, JSON.stringify(store, null, 2));
  } catch (error) {
    console.error('Error saving session mappings:', error);
  }
}

/**
 * Extract ticket number from ticket key (e.g., "BUSI-747" -> "747", "DATAN-747" -> "747")
 */
export function extractTicketNumber(ticketKey: string): string | null {
  const match = ticketKey.match(/^[A-Z]+-(\d+)$/);
  return match ? match[1] : null;
}

/**
 * Create or update a session mapping for a Jira ticket
 */
export function createSessionMapping(
  ticketKey: string,
  tmuxSessionName: string,
  context?: 'jira' | 'pr' | 'adhoc',
  userAssignedName?: string
): void {
  const ticketNumber = extractTicketNumber(ticketKey);
  if (!ticketNumber) {
    console.warn(`Cannot create mapping for invalid ticket key: ${ticketKey}`);
    return;
  }

  const store = loadMappings();
  const now = new Date().toISOString();

  store.mappings[ticketNumber] = {
    ticketNumber,
    currentTicketKey: ticketKey,
    tmuxSessionName,
    createdAt: store.mappings[ticketNumber]?.createdAt || now,
    lastAccessedAt: now,
    context: context || store.mappings[ticketNumber]?.context,
    userAssignedName: userAssignedName || store.mappings[ticketNumber]?.userAssignedName
  };

  saveMappings(store);
}

/**
 * Get the tmux session name for a ticket key (checking both current and old prefixes)
 */
export function getTmuxSessionForTicket(ticketKey: string): string | null {
  const ticketNumber = extractTicketNumber(ticketKey);
  if (!ticketNumber) return null;

  const store = loadMappings();
  const mapping = store.mappings[ticketNumber];

  if (mapping) {
    // Update the current ticket key if it changed
    if (mapping.currentTicketKey !== ticketKey) {
      mapping.currentTicketKey = ticketKey;
      mapping.lastAccessedAt = new Date().toISOString();
      saveMappings(store);
    }
    return mapping.tmuxSessionName;
  }

  return null;
}

/**
 * Update the ticket key for an existing mapping (when prefix changes)
 */
export function updateTicketKey(oldTicketKey: string, newTicketKey: string): boolean {
  const ticketNumber = extractTicketNumber(oldTicketKey);
  const newTicketNumber = extractTicketNumber(newTicketKey);

  // Verify same ticket number
  if (!ticketNumber || ticketNumber !== newTicketNumber) {
    return false;
  }

  const store = loadMappings();
  if (store.mappings[ticketNumber]) {
    store.mappings[ticketNumber].currentTicketKey = newTicketKey;
    store.mappings[ticketNumber].lastAccessedAt = new Date().toISOString();
    saveMappings(store);
    return true;
  }

  return false;
}

/**
 * Remove a session mapping
 */
export function removeSessionMapping(ticketKey: string): void {
  const ticketNumber = extractTicketNumber(ticketKey);
  if (!ticketNumber) return;

  const store = loadMappings();
  delete store.mappings[ticketNumber];
  saveMappings(store);
}

/**
 * Get all session mappings
 */
export function getAllSessionMappings(): SessionMapping[] {
  const store = loadMappings();
  return Object.values(store.mappings);
}

/**
 * Clean up old mappings for sessions that no longer exist
 */
export function cleanupOrphanedMappings(existingTmuxSessions: string[]): void {
  const store = loadMappings();
  const sessionSet = new Set(existingTmuxSessions);
  let changed = false;

  for (const [ticketNumber, mapping] of Object.entries(store.mappings)) {
    if (!sessionSet.has(mapping.tmuxSessionName)) {
      delete store.mappings[ticketNumber];
      changed = true;
    }
  }

  if (changed) {
    saveMappings(store);
  }
}

/**
 * Create or update a session mapping for any session type (including non-Jira)
 */
export function createOrUpdateSessionMapping(
  sessionKey: string,
  tmuxSessionName: string,
  context: 'jira' | 'pr' | 'adhoc',
  userAssignedName?: string
): void {
  // For Jira tickets, use the existing logic
  const ticketNumber = extractTicketNumber(sessionKey);
  if (ticketNumber) {
    createSessionMapping(sessionKey, tmuxSessionName, context, userAssignedName);
    return;
  }

  // For non-Jira sessions (PR, ad hoc), store by session key directly
  const store = loadMappings();
  const now = new Date().toISOString();

  // Use session key as the identifier for non-Jira sessions
  store.mappings[sessionKey] = {
    ticketNumber: sessionKey,  // Use full key as identifier
    currentTicketKey: sessionKey,
    tmuxSessionName,
    createdAt: store.mappings[sessionKey]?.createdAt || now,
    lastAccessedAt: now,
    context,
    userAssignedName
  };

  saveMappings(store);
}

/**
 * Get session mapping by session key (works for all session types)
 */
export function getSessionMapping(sessionKey: string): SessionMapping | null {
  const store = loadMappings();

  // Try as ticket number first
  const ticketNumber = extractTicketNumber(sessionKey);
  if (ticketNumber && store.mappings[ticketNumber]) {
    return store.mappings[ticketNumber];
  }

  // Try direct lookup (for PR and ad hoc sessions)
  if (store.mappings[sessionKey]) {
    return store.mappings[sessionKey];
  }

  return null;
}

/**
 * Update user-assigned name for a session
 */
export function updateSessionName(sessionKey: string, userAssignedName: string): void {
  const store = loadMappings();

  // Try as ticket number first
  const ticketNumber = extractTicketNumber(sessionKey);
  const key = ticketNumber && store.mappings[ticketNumber] ? ticketNumber : sessionKey;

  if (store.mappings[key]) {
    store.mappings[key].userAssignedName = userAssignedName;
    store.mappings[key].lastAccessedAt = new Date().toISOString();
    saveMappings(store);
  }
}
