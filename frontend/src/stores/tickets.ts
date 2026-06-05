import { writable, get } from 'svelte/store';

export interface JiraTicket {
  key: string;
  summary: string;
  status: string;
  assignee: string;
  priority: string;
  type: string;
  parentKey: string | null;
  epicKey: string | null;
  epicName: string | null;
  projectKey: string;  // e.g., "DATA", "BUSI"
}

export interface Sprint {
  id: string;
  name: string;
  state: 'active' | 'future' | 'closed';
  isCurrent: boolean;
  projectKey: string;  // e.g., "DATA", "BUSI"
}

export interface PRInfo {
  number: number;
  title: string;
  url: string;
  totalComments: number;
  resolvedCount: number;
  unresolvedCount: number;
  commentSummaries: string[];
}

// Activity types for the summary log
export type ActivityType =
  | 'task_done'           // Completed task/work item
  | 'task_pending'        // Task still to be done
  | 'pr_submitted'        // PR was created/submitted
  | 'pr_approved'         // PR was approved
  | 'pr_merged'           // PR was merged
  | 'pr_changes'          // Changes requested on PR
  | 'question'            // Question needing answer
  | 'blocker'             // Blocker or impediment
  | 'comment'             // General comment/update
  | 'investigation'       // Research or investigation
  | 'decision';           // Decision was made

export interface ActivityEntry {
  type: ActivityType;
  text: string;
  timestamp?: string;     // ISO date string if known
  source?: 'jira' | 'github' | 'terminal' | 'docs';
  metadata?: {
    prNumber?: number;
    prUrl?: string;
    author?: string;
  };
}

export interface Summary {
  accomplishments: string[];
  outstandingQuestions: string[];
  activityLog: ActivityEntry[];  // New activity log format
  lastUpdated: string | null;
  jiraCommentCount?: number;
  prInfo?: PRInfo[];
}

export interface PullRequest {
  number: number;
  title: string;
  state: 'OPEN' | 'MERGED' | 'CLOSED';
  url: string;
  reviewDecision: 'APPROVED' | 'CHANGES_REQUESTED' | 'REVIEW_REQUIRED' | null;
  mergedAt: string | null;
}

export type PRStatus = 'none' | 'open' | 'approved' | 'changes_requested' | 'merged' | 'closed';

export interface TicketState {
  ticket: JiraTicket;
  hasActiveSession: boolean;
  summary: Summary;
  prs: PullRequest[];
  prsLoading: boolean;
  isHidden: boolean;
}

export type SortOption = 'ticket' | 'status' | 'completed_desc' | 'completed_asc';

export const sprints = writable<Sprint[]>([]);
export const selectedSprint = writable<Sprint | null>(null);
export const tickets = writable<TicketState[]>([]);
export const selectedTicket = writable<string | null>(null);
export const isLoading = writable<boolean>(false);
export const isLoadingSprints = writable<boolean>(false);
// Track if the current terminal session should auto-start Claude (true if no skills/commands were run)
export const autoStartClaude = writable<boolean>(true);

// Load persisted values from localStorage
function loadPersistedHiddenTickets(): Set<string> {
  try {
    const stored = localStorage.getItem('daeshboard:hiddenTickets');
    return stored ? new Set(JSON.parse(stored)) : new Set();
  } catch {
    return new Set();
  }
}

function loadPersistedSortOption(): SortOption {
  try {
    const stored = localStorage.getItem('daeshboard:sortOption');
    return (stored as SortOption) || 'ticket';
  } catch {
    return 'ticket';
  }
}

function loadPersistedSprintId(): string | null {
  try {
    return localStorage.getItem('daeshboard:selectedSprintId');
  } catch {
    return null;
  }
}

export const hiddenTickets = writable<Set<string>>(loadPersistedHiddenTickets());
export const sortOption = writable<SortOption>(loadPersistedSortOption());

// Subscribe to persist changes
hiddenTickets.subscribe(set => {
  try {
    localStorage.setItem('daeshboard:hiddenTickets', JSON.stringify([...set]));
  } catch {}
});

sortOption.subscribe(value => {
  try {
    localStorage.setItem('daeshboard:sortOption', value);
  } catch {}
});

export async function loadSprints(): Promise<void> {
  isLoadingSprints.set(true);
  try {
    const response = await fetch('/api/sprints');
    const data: Sprint[] = await response.json();
    sprints.set(data);

    if (!get(selectedSprint)) {
      // Check for persisted sprint first
      const persistedSprintId = loadPersistedSprintId();
      const persistedSprint = persistedSprintId ? data.find(s => s.id === persistedSprintId) : null;
      const sprintToSelect = persistedSprint || data.find(s => s.isCurrent);

      if (sprintToSelect) {
        selectedSprint.set(sprintToSelect);
        await loadTickets(sprintToSelect.id, sprintToSelect.projectKey);
      }
    }
  } catch (error) {
    console.error('Failed to load sprints:', error);
  } finally {
    isLoadingSprints.set(false);
  }
}

export async function loadTickets(sprintId?: string, projectKey?: string): Promise<void> {
  isLoading.set(true);
  try {
    const params = new URLSearchParams();
    if (sprintId) params.append('sprintId', sprintId);
    if (projectKey) params.append('projectKey', projectKey);
    const url = `/api/tickets${params.toString() ? '?' + params.toString() : ''}`;
    const response = await fetch(url);
    const data: JiraTicket[] = await response.json();

    const hidden = get(hiddenTickets);
    const ticketStates: TicketState[] = data.map(ticket => ({
      ticket,
      hasActiveSession: false,
      summary: {
        accomplishments: [],
        outstandingQuestions: [],
        activityLog: [],
        lastUpdated: null
      },
      prs: [],
      prsLoading: true,
      isHidden: hidden.has(ticket.key)
    }));

    tickets.set(ticketStates);

    // Check for persistent sessions after loading tickets
    checkPersistentSessions(data.map(t => t.key));

    // Load PRs in background
    loadPRsForTickets(data.map(t => t.key));
  } catch (error) {
    console.error('Failed to load tickets:', error);
  } finally {
    isLoading.set(false);
  }
}

/**
 * Check which tickets have persistent tmux sessions and update their state
 */
async function checkPersistentSessions(ticketKeys: string[]): Promise<void> {
  try {
    // Check each ticket for persistent session
    const checks = ticketKeys.map(async (ticketKey) => {
      try {
        const response = await fetch(`/api/sessions/${ticketKey}/status`);
        const data = await response.json();
        if (data.hasPersisted) {
          // Update ticket to show it has a session
          updateTicketSession(ticketKey, true);
          console.log(`[Tickets] Found persistent session for ${ticketKey}`);
        }
      } catch (error) {
        console.error(`Failed to check session for ${ticketKey}:`, error);
      }
    });

    await Promise.all(checks);
  } catch (error) {
    console.error('Failed to check persistent sessions:', error);
  }
}

export async function loadPRsForTickets(ticketKeys: string[]): Promise<void> {
  try {
    const response = await fetch('/api/prs/batch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ticketKeys })
    });
    const data: Record<string, PullRequest[]> = await response.json();

    tickets.update(items =>
      items.map(item => ({
        ...item,
        prs: data[item.ticket.key] || [],
        prsLoading: false
      }))
    );
  } catch (error) {
    console.error('Failed to load PRs:', error);
    tickets.update(items =>
      items.map(item => ({ ...item, prsLoading: false }))
    );
  }
}

export async function selectSprint(sprint: Sprint): Promise<void> {
  selectedSprint.set(sprint);
  try {
    localStorage.setItem('daeshboard:selectedSprintId', sprint.id);
  } catch {}
  await loadTickets(sprint.id, sprint.projectKey);
}

export function updateTicketSession(ticketKey: string, hasSession: boolean): void {
  tickets.update(items =>
    items.map(item =>
      item.ticket.key === ticketKey
        ? { ...item, hasActiveSession: hasSession }
        : item
    )
  );
}

export function updateTicketSummary(ticketKey: string, summary: Summary): void {
  tickets.update(items =>
    items.map(item =>
      item.ticket.key === ticketKey
        ? { ...item, summary }
        : item
    )
  );
}

export function getPRStatus(pr: PullRequest): PRStatus {
  if (pr.state === 'MERGED') {
    return 'merged';
  }
  if (pr.state === 'CLOSED') {
    return 'changes_requested';
  }
  if (pr.state === 'OPEN') {
    if (pr.reviewDecision === 'APPROVED') {
      return 'approved';
    }
    if (pr.reviewDecision === 'CHANGES_REQUESTED') {
      return 'changes_requested';
    }
    return 'open';
  }
  return 'none';
}

export function toggleHidden(ticketKey: string): void {
  hiddenTickets.update(set => {
    const newSet = new Set(set);
    if (newSet.has(ticketKey)) {
      newSet.delete(ticketKey);
    } else {
      newSet.add(ticketKey);
    }
    return newSet;
  });

  tickets.update(items =>
    items.map(item =>
      item.ticket.key === ticketKey
        ? { ...item, isHidden: !item.isHidden }
        : item
    )
  );
}

export async function refreshTicket(ticketKey: string): Promise<void> {
  // Set loading state for this ticket's PRs
  tickets.update(items =>
    items.map(item =>
      item.ticket.key === ticketKey
        ? { ...item, prsLoading: true }
        : item
    )
  );

  // Refresh PRs for this ticket
  try {
    const response = await fetch('/api/prs/batch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ticketKeys: [ticketKey] })
    });
    const data: Record<string, PullRequest[]> = await response.json();

    tickets.update(items =>
      items.map(item =>
        item.ticket.key === ticketKey
          ? { ...item, prs: data[ticketKey] || [], prsLoading: false }
          : item
      )
    );
  } catch (error) {
    console.error(`Failed to refresh ticket ${ticketKey}:`, error);
    tickets.update(items =>
      items.map(item =>
        item.ticket.key === ticketKey
          ? { ...item, prsLoading: false }
          : item
      )
    );
  }
}

export function getStatusOrder(status: string): number {
  const s = status.toLowerCase();
  // Order: Done (0) -> Closed No Action (1) -> Review (2) -> Testing (3) -> In Progress (4)
  //        -> Blocked (5) -> Hold (6) -> Selected for Work (7) -> Scoping (8) -> New (9)
  if (s === 'done' || s.includes('complete')) return 0;
  if (s === 'closed no action' || s === 'closed' || s.includes('no action')) return 1;
  if (s === 'review' || s.includes('review')) return 2;
  if (s === 'testing' || s.includes('test') || s === 'qa') return 3;
  if (s === 'in progress' || s === 'build' || s.includes('progress')) return 4;
  if (s === 'blocked' || s.includes('block') || s.includes('impediment')) return 5;
  if (s === 'hold' || s === 'on hold' || s.includes('hold')) return 6;
  if (s === 'selected for work' || s === 'selected' || s === 'ready') return 7;
  if (s === 'scoping' || s.includes('scop') || s === 'backlog') return 8;
  if (s === 'new' || s === 'open' || s === 'to do') return 9;
  return 10;
}
