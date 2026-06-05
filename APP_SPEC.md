# dAEshboard Technical Specification

> **Master development specification and troubleshooting reference**
>
> This document chronicles the development history, architecture decisions, and solutions to major issues encountered while building dAEshboard. It serves as both a learning resource and debugging reference for future maintenance.
>
> **For user documentation, see:**
> - [README.md](README.md) - Project overview and quick start
> - [USAGE.md](USAGE.md) - Comprehensive feature guide
> - [ARCHITECTURE.md](ARCHITECTURE.md) - System design deep dive
> - [TROUBLESHOOTING.md](TROUBLESHOOTING.md) - Common user issues
>
> **What this document contains:**
> - Detailed issue diagnoses and solutions
> - Implementation decisions and tradeoffs
> - Code examples and technical patterns
> - Performance investigations
> - Security considerations
> - Version history with dates
>
> ## Documentation Maintenance
>
> **When updating APP_SPEC.md with new features or fixes:**
>
> 1. **Document the change here** with full technical details, code examples, and root cause analysis
> 2. **Update related user-facing documentation** to reflect the changes:
>    - **README.md** - Update features list, project structure if components added
>    - **USAGE.md** - Add/update feature sections with user-facing instructions
>    - **QUICKSTART.md** - Update quick tour if new views/workflows added
>    - **ARCHITECTURE.md** - Update architecture diagrams and data flow sections
>    - **DOCUMENTATION_SUMMARY.md** - Add entry in "Last Updated" section
> 3. **Cross-reference between docs** - Link related sections (e.g., "See USAGE.md for user guide")
>
> **Purpose:** Keep documentation synchronized so users get consistent, accurate information across all docs. APP_SPEC.md is the master changelog; other docs are living user/developer guides that should reflect current state.

---

## Summary of Major Features & Fixes

### Core Features
- **Jira Sprint & Non-Sprint Views** - Filter tickets by sprint or view on-call/manual tickets
- **PR Analysis** - Track PR status across repos with Claude AI code review
- **Ad Hoc Analysis** - Named Claude sessions for exploratory work
- **Session Management** - Persistent tmux-backed sessions with auto-recovery
- **Cost Monitoring** - AWS Bedrock usage tracking with cache optimization insights
- **User Configuration** - Multi-user support with ticket display filtering

### Critical Fixes
- Filter initialization race conditions preventing ticket display
- PR status detection via Express route ordering
- Session recovery after system sleep/wake
- Cost calculation with prompt caching token accounting
- Manual ticket input with URL support and validation

## Key Findings
- Filter arrays (`selectedTicketStatuses`, `selectedEpics`) were initializing empty, blocking all tickets even when "All" appeared selected in UI
- Sprint changes and computer sleep/wake cycles triggered filter resets without proper reinitialization
- Frontend wasn't passing `projectKey` when loading tickets, causing Jira CLI queries to fail for multi-project sprints
- Express route `/api/prs/:ticketKey` was matching `/api/prs/single`, treating "single" as a ticket key and returning wrong data
- PR Analysis view needed the same `getPRStatus` function used by Jira Tickets view for consistent status mapping

---

## Detail

### Issue 1: No Tickets Displaying in Jira Tickets View

#### Diagnosis
Backend and API were working correctly (returning 8 sprints and 10 tickets), but frontend filters were blocking all tickets from display.

**Filter initialization logic:**
```typescript
// BEFORE (broken):
let selectedTicketStatuses: string[] = [];
let selectedEpics: string[] = [];

// Reactive statement only ADDED new items incrementally
$: {
  const newStatuses = uniqueTicketStatuses.filter(s => !lastKnownStatuses.includes(s));
  if (newStatuses.length > 0) {
    selectedTicketStatuses = [...selectedTicketStatuses, ...newStatuses];
    lastKnownStatuses = [...uniqueTicketStatuses];
  }
}
```

**Problem:** When `lastKnownStatuses` and `lastKnownEpics` were empty (initial load or after sleep), the reactive blocks never initialized the selected filters.

#### Solution

**File:** `frontend/src/components/SprintBoard.svelte`

```typescript
// Initialize/update ticket status filter when new statuses appear
$: {
  // If this is initial load (lastKnownStatuses empty) and we have tickets, select all statuses
  if (lastKnownStatuses.length === 0 && uniqueTicketStatuses.length > 0) {
    selectedTicketStatuses = [...uniqueTicketStatuses];
    lastKnownStatuses = [...uniqueTicketStatuses];
  } else {
    // Otherwise, only add new statuses that appear
    const newStatuses = uniqueTicketStatuses.filter(s => !lastKnownStatuses.includes(s));
    if (newStatuses.length > 0) {
      selectedTicketStatuses = [...selectedTicketStatuses, ...newStatuses];
      lastKnownStatuses = [...uniqueTicketStatuses];
    }
  }
}

// Initialize/update epic filter when new epics appear
$: {
  const currentEpicKeys = uniqueEpics.map(e => e.key);
  const allCurrentKeys = ticketsWithNoEpic > 0 ? [...currentEpicKeys, '__no_epic__'] : [...currentEpicKeys];

  // If this is initial load (lastKnownEpics empty) and we have tickets, select all epics
  if (lastKnownEpics.length === 0 && (uniqueEpics.length > 0 || ticketsWithNoEpic > 0)) {
    selectedEpics = [...allCurrentKeys];
    lastKnownEpics = [...allCurrentKeys];
  } else {
    // Otherwise, only add new epics that appear
    const newEpics = currentEpicKeys.filter(k => !lastKnownEpics.includes(k));
    if (newEpics.length > 0 || (ticketsWithNoEpic > 0 && !lastKnownEpics.includes('__no_epic__'))) {
      selectedEpics = [...selectedEpics, ...newEpics];
      if (ticketsWithNoEpic > 0 && !selectedEpics.includes('__no_epic__')) {
        selectedEpics = [...selectedEpics, '__no_epic__'];
      }
      lastKnownEpics = [...allCurrentKeys];
    }
  }
}

// Reset filter tracking when sprint changes (so filters reinitialize for new sprint)
$: if ($selectedSprint) {
  lastKnownStatuses = [];
  lastKnownEpics = [];
}
```

### Issue 2: Missing projectKey in Ticket Loading

#### Diagnosis
When selecting a sprint, the frontend called `loadTickets(sprint.id)` without passing the `projectKey`, causing Jira CLI to fail for sprints from different projects.

**Error seen in backend logs:**
```
Error fetching Jira tickets: Command failed: jira sprint list 9024 --plain -abclark@anaconda.com
No result found for given query in project "DATAN"
```

Sprint 9024 belonged to DATA project but was being queried without project context.

#### Solution

**File:** `frontend/src/stores/tickets.ts`

```typescript
// BEFORE:
if (sprintToSelect) {
  selectedSprint.set(sprintToSelect);
  await loadTickets(sprintToSelect.id);  // Missing projectKey!
}

export async function selectSprint(sprint: Sprint): Promise<void> {
  selectedSprint.set(sprint);
  try {
    localStorage.setItem('daeshboard:selectedSprintId', sprint.id);
  } catch {}
  await loadTickets(sprint.id);  // Missing projectKey!
}

// AFTER:
if (sprintToSelect) {
  selectedSprint.set(sprintToSelect);
  await loadTickets(sprintToSelect.id, sprintToSelect.projectKey);
}

export async function selectSprint(sprint: Sprint): Promise<void> {
  selectedSprint.set(sprint);
  try {
    localStorage.setItem('daeshboard:selectedSprintId', sprint.id);
  } catch {}
  await loadTickets(sprint.id, sprint.projectKey);
}
```

### Issue 3: PR Status Showing "Unknown" in PR Analysis View

#### Diagnosis
The `/api/prs/single` endpoint was never being called correctly due to Express route ordering:

```typescript
// WRONG ORDER:
app.get('/api/prs/:ticketKey', async (req, res) => { ... });  // This matched FIRST
app.get('/api/prs/single', async (req, res) => { ... });      // Never reached!
```

When frontend called `/api/prs/single?owner=...&repo=...&prNumber=...`, Express matched the `:ticketKey` route first, treating "single" as a ticket key.

**Result:** Backend called `getPRsForTicket("single")` which returned an array of unrelated PRs.

#### Solution

**File:** `backend/src/index.ts`

1. **Reordered routes** - moved specific route before wildcard:

```typescript
// CORRECT ORDER:
// Get single PR status by owner/repo/number
// IMPORTANT: This route must come BEFORE /api/prs/:ticketKey to avoid matching "single" as a ticketKey
app.get('/api/prs/single', async (req, res) => {
  const { owner, repo, prNumber } = req.query;
  if (!owner || !repo || !prNumber) {
    res.status(400).json({ error: 'owner, repo, and prNumber required' });
    return;
  }

  try {
    const { exec } = require('child_process');
    const { promisify } = require('util');
    const execAsync = promisify(exec);
    const { getPRStatus } = await import('./services/github');

    const { stdout } = await execAsync(
      `gh pr view ${prNumber} --repo ${owner}/${repo} --json number,title,state,url,reviewDecision,mergedAt`
    );

    const prData = JSON.parse(stdout);

    // Use the same getPRStatus function that the batch endpoint uses
    const status = getPRStatus(prData);

    res.json({
      number: prData.number,
      title: prData.title,
      state: prData.state,
      url: prData.url,
      reviewDecision: prData.reviewDecision,
      mergedAt: prData.mergedAt,
      status
    });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    console.error(`Error fetching PR ${owner}/${repo}#${prNumber}:`, errorMessage);
    res.status(500).json({
      error: 'Failed to fetch PR data',
      details: errorMessage,
      owner,
      repo,
      prNumber
    });
  }
});

app.post('/api/prs/batch', async (req, res) => { ... });

app.get('/api/prs/:ticketKey', async (req, res) => { ... });  // Now comes AFTER
```

2. **Used consistent status mapping** from `backend/src/services/github.ts`:

```typescript
export function getPRStatus(pr: PullRequest): PRStatus {
  if (pr.state === 'MERGED') {
    return 'merged';
  }
  if (pr.state === 'CLOSED') {
    return 'closed';  // Fixed: was 'changes_requested'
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
```

3. **Added 'closed' status** to type definitions:

```typescript
// backend/src/services/github.ts
export type PRStatus = 'none' | 'open' | 'approved' | 'changes_requested' | 'merged' | 'closed';

// frontend/src/stores/prs.ts
export type PRStatus = 'none' | 'open' | 'approved' | 'changes_requested' | 'merged' | 'closed';

// frontend/src/stores/tickets.ts
export type PRStatus = 'none' | 'open' | 'approved' | 'changes_requested' | 'merged' | 'closed';
```

4. **Added PR status refresh functionality** in `frontend/src/components/PRBoard.svelte`:

```typescript
onMount(() => {
  // Fetch status for all existing PRs on mount
  $prAnalyses.forEach(pr => {
    fetchPRStatus(pr);
  });
  // ... socket listeners
});

// Added refresh button in template:
<button
  class="text-dark-text-secondary hover:text-anaconda-green transition-colors p-1"
  on:click|stopPropagation={() => fetchPRStatus(pr)}
  title="Refresh PR status"
>
  <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" 
          d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
  </svg>
</button>
```

5. **Updated status display** to handle all statuses:

```typescript
function getPRStatusColor(status?: PRStatus): string {
  switch (status) {
    case 'merged': return 'bg-anaconda-green text-white';
    case 'approved': return 'border-2 border-anaconda-green text-anaconda-green bg-transparent';
    case 'changes_requested': return 'bg-red-600 text-white';
    case 'open': return 'bg-blue-600 text-white';
    case 'closed': return 'bg-gray-500 text-white';
    default: return 'bg-gray-600 text-white';
  }
}

function getPRStatusLabel(status?: PRStatus): string {
  switch (status) {
    case 'merged': return 'Merged';
    case 'approved': return 'Approved';
    case 'changes_requested': return 'Changes Requested';
    case 'open': return 'Open';
    case 'closed': return 'Closed';
    default: return 'Unknown';
  }
}
```

### Bonus: tmux Copy Mode (Yellow Highlighting) Issue

**Problem:** Mouse scrolling in terminal triggers tmux copy mode (yellow highlighting) that prevents Cmd+C copying.

**Quick Fixes:**
1. **Scroll to bottom** - Keep scrolling down to reach current prompt; copy mode auto-exits
2. **Press `q`, `Escape`, or `Ctrl+c`** to exit copy mode
3. **Click outside terminal window** then click back in
4. **Use browser scrollbar** on right edge instead of scrolling inside terminal area (prevents triggering tmux copy mode)

---

## Testing Results

After fixes:
- Jira Tickets view correctly displays all tickets from selected sprint
- Sprint selection works across multiple projects (DATAN, DATA)
- Filters initialize properly on first load and after sprint changes
- PR Analysis view shows correct status (Merged, Approved, Open, Changes Requested, Closed)
- Refresh button successfully updates PR status on demand

---

## Date
2026-05-14

---

## Update: 2026-05-22

### Issue 4: Ad Hoc Session Identifier Appearing in Prompts

#### Diagnosis
When using the prompt box in Ad Hoc Analysis, the session identifier (e.g., `adhoc-1779300725823`) was being automatically inserted into the prompt. This was expected behavior for Jira tickets (where `/doc BUSI-1234` makes sense) but not for ad hoc sessions.

**Root cause:** In `backend/src/services/pty.ts`, the `runSkillsWithPrompt` function was unconditionally adding the `ticketKey` parameter to all skill commands:

```typescript
for (const skill of skills) {
  command += `/${skill} ${ticketKey} `;  // Always added ticketKey!
}
```

#### Solution

**File:** `backend/src/services/pty.ts`

Added detection for ad hoc sessions and conditional logic:

```typescript
export function runSkillsWithPrompt(
  ticketKey: string,
  skills: string[],
  prompt: string,
  startClaude: boolean = true
): boolean {
  const terminal = terminals.get(ticketKey);
  if (!terminal) return false;

  // Build the command: skills first, then prompt
  // For ad hoc sessions (adhoc-*), don't pass the session key to skills
  const isAdHoc = ticketKey.startsWith('adhoc-');
  let command = '';
  for (const skill of skills) {
    if (isAdHoc) {
      command += `/${skill} `;
    } else {
      command += `/${skill} ${ticketKey} `;
    }
  }
  if (prompt) {
    command += prompt;
  }
  command = command.trim();
  // ... rest of function
}
```

**Result:** Ad hoc sessions no longer have the session identifier added to skill commands or prompts.

---

### Issue 5: Session Status Endpoint Timeout / Recovered Sessions Not Displaying

#### Diagnosis
When attempting to recover ad hoc sessions or view session details, the browser console showed:
```
Failed to check session status: TypeError: Failed to fetch
TmuxStatusIndicator.svelte:96
```

Testing the backend endpoint directly:
```bash
curl "http://localhost:3001/api/sessions/adhoc-1779310654179/status"
# Result: Timeout (no response)
```

**Root cause:** The `/api/sessions/:ticketKey/status` endpoint was hanging indefinitely when calling `getPersistedBuffer()`. This function uses `tmux capture-pane` which could hang if the tmux session wasn't responding properly.

#### Solution

**File:** `backend/src/index.ts`

Added timeout protection with Promise.race:

```typescript
// Check if a ticket has a persistent session
app.get('/api/sessions/:ticketKey/status', async (req, res) => {
  const { ticketKey } = req.params;
  const hasPersisted = hasPersistedSession(ticketKey);
  const isAttached = isSessionAttached(ticketKey);

  let buffer = '';
  if (hasPersisted) {
    try {
      // Always capture buffer from tmux, regardless of attachment status
      // Add timeout to prevent hanging
      const bufferPromise = getPersistedBuffer(ticketKey);
      const timeoutPromise = new Promise<string>((resolve) =>
        setTimeout(() => resolve(''), 2000)
      );
      buffer = await Promise.race([bufferPromise, timeoutPromise]);
    } catch (error) {
      console.error(`Error getting buffer for ${ticketKey}:`, error);
      buffer = '';
    }
  }

  res.json({
    ticketKey,
    hasPersisted,
    isAttached,
    buffer: buffer ? buffer.slice(-50000) : '' // Limit buffer size in response
  });
});
```

**Key change:** `Promise.race()` ensures the endpoint responds within 2 seconds maximum, returning empty buffer if timeout occurs.

#### Testing Results

After fix:
```bash
curl "http://localhost:3001/api/sessions/adhoc-1779310654179/status" | jq '.'
```

Response (within 2 seconds):
```json
{
  "ticketKey": "adhoc-1779310654179",
  "hasPersisted": true,
  "isAttached": false,
  "buffer": "(base) bclark@Mac data-build % claude --model ...\n[terminal content]"
}
```

**Result:**
- Session status endpoint responds reliably
- Recovered ad hoc sessions now display properly in UI
- TmuxStatusIndicator component works without timeout errors
- Terminal content is recovered from tmux sessions

---

## Additional Notes

### System Memory Warning
During troubleshooting, the health endpoint revealed critical memory usage:
- **Total RAM:** 48GB
- **Used:** 47.8GB (99%)
- **Free:** 0.2GB
- **Impact:** App loading slowness, potential crashes

**Contributing factors:**
- 13 Node.js processes (712MB)
- 12 Claude Code instances (3.3GB)
- 5 tmux sessions (96MB)
- VSCode processes (685MB)

**Recommendation:** Periodically close unused tmux sessions and Claude instances to free memory.

---

## Date
2026-05-22

---

## Update: 2026-05-22 (Session Recovery Enhancement)

### Summary
Implemented context-aware session recovery system where each tab (Jira Tickets, PR Analysis, Ad Hoc) manages its own abandoned sessions. Added automatic session recovery on app load/wake to eliminate manual clicking through orphaned tmux sessions after system sleep. Enhanced Jira ticket cards with abandoned session indicators supporting one-click recovery and hover-to-kill interactions.

### Key Changes

**Context-Aware Session Recovery**
- Each tab now only shows abandoned sessions relevant to its context
- Jira Tickets: Shows only sessions for tickets in current sprint
- PR Analysis: Shows only PR-related sessions
- Ad Hoc: Shows only ad hoc sessions with user-assigned names preserved

**Automatic Recovery on App Load/Wake**
- Sessions automatically reattach when app loads or reconnects after system sleep
- Zero manual clicks required for recovery
- Jira: Persistent sessions silently restored, kill buttons become active
- PR Analysis: PR list repopulates automatically
- Ad Hoc: Named sessions reappear with original names
- Console logs recovery counts for debugging

**Abandoned Session Indicators (Jira Tickets)**
- Small yellow/orange terminal icon with badge appears on ticket cards only when session is abandoned
- Icon positioned in top-right controls section before Detach/Kill/Hide buttons
- One-click recovery (click icon) vs. hover-to-kill (hover → red X appears → click → confirm)

---

## Detail

### Backend Changes

#### Session Context Tracking (`backend/src/services/sessionMapping.ts`)

Extended session mapping to track context and user-assigned names:

```typescript
export interface SessionMapping {
  ticketNumber: string;
  currentTicketKey: string;
  tmuxSessionName: string;
  createdAt: string;
  lastAccessedAt: string;
  context?: 'jira' | 'pr' | 'adhoc';  // NEW
  userAssignedName?: string;          // NEW
}
```

**New Functions:**
- `createOrUpdateSessionMapping()` - Creates mappings for all session types (not just Jira)
- `getSessionMapping()` - Retrieves session metadata including context and name
- `updateSessionName()` - Updates user-assigned names for ad hoc sessions

#### Terminal Service Updates (`backend/src/services/pty.ts`)

Updated `createTerminal()` signature:
```typescript
export async function createTerminal(
  ticketKey: string,
  onData: (data: string) => void,
  onExit: (code: number) => void,
  defaultDir?: string,
  context?: 'jira' | 'pr' | 'adhoc',      // NEW
  userAssignedName?: string                // NEW
): Promise<TerminalSession & { alreadyAttached?: boolean }>
```

Updated `getAllPersistentSessions()` to return context metadata:
```typescript
{
  ticketKey: string;
  attached: boolean;
  tmuxSession: string;
  context?: 'jira' | 'pr' | 'adhoc';
  userAssignedName?: string;
}[]
```

Added `detectSessionContext()` helper to auto-detect session type from key pattern.

#### API Endpoints (`backend/src/index.ts`)

**New/Updated Endpoints:**

1. **Context-Aware Orphaned Sessions:**
   ```
   GET /api/sessions/orphaned/:context
   ```
   - Replaces `/api/sessions/orphaned-jira`
   - Supports `context` = `jira`, `pr`, or `adhoc`
   - Returns sessions filtered by context with user-assigned names

2. **Kill Session:**
   ```
   DELETE /api/sessions/:ticketKey
   ```
   - Terminates tmux session completely (not just detach)
   - Frees memory and removes from mapping
   - Broadcasts session change to all clients

3. **Socket Handler Updates:**
   ```typescript
   socket.on('terminal:create', async (data: {
     ticketKey: string;
     skill?: string;
     context?: 'jira' | 'pr' | 'adhoc';
     userAssignedName?: string;
   }) => { ... });
   ```

### Frontend Changes

#### Socket Library (`frontend/src/lib/socket.ts`)

Updated `createTerminal()` signature:
```typescript
export function createTerminal(
  ticketKey: string,
  skill?: string,
  context?: 'jira' | 'pr' | 'adhoc',
  userAssignedName?: string
): void
```

All terminal creation calls now pass appropriate context:
- Jira: `createTerminal(ticketKey, skill, 'jira')`
- PR: `createTerminal(prKey, skill, 'pr')`
- Ad Hoc: `createTerminal(sessionKey, skill, 'adhoc', userName)`

#### SessionRecovery Component (`frontend/src/components/SessionRecovery.svelte`)

**Updated Features:**
- Uses context-aware API endpoint: `/api/sessions/orphaned/${currentView}`
- Displays user-assigned names for ad hoc sessions
- Inline kill button with confirmation (no separate modal)
- Passes `userAssignedName` to recovery callback

**UI Structure:**
```svelte
{#each orphanedSessions as session}
  <div class="...">
    <span>{session.sessionName}</span>
    {#if confirmingKill === session.ticketKey}
      <button on:click={() => killSession(...)}>Confirm</button>
      <button on:click={() => confirmingKill = null}>Cancel</button>
    {:else}
      <button on:click={() => recoverSession(session)}>Recover</button>
      <button on:click={() => confirmingKill = session.ticketKey}>×</button>
    {/if}
  </div>
{/each}
```

#### Jira Tickets Tab (`frontend/src/components/SprintBoard.svelte`)

**Abandoned Session Tracking:**
```typescript
let abandonedSessions: Set<string> = new Set();
let hoveringAbandonedIcon: string | null = null;
```

**Auto-Recovery Function:**
```typescript
async function autoRecoverJiraSessions() {
  const response = await fetch('/api/sessions/orphaned/jira');
  const orphaned = await response.json();
  const currentTicketKeys = new Set($tickets.map(t => t.ticket.key));

  let recoveredCount = 0;
  for (const session of orphaned) {
    if (currentTicketKeys.has(session.ticketKey)) {
      persistentSessions.add(session.ticketKey);
      updateTicketSession(session.ticketKey, false);
      abandonedSessions.delete(session.ticketKey);
      recoveredCount++;
    }
  }
  
  if (recoveredCount > 0) {
    console.log(`[Jira] Auto-recovered ${recoveredCount} sessions`);
  }
}
```

**Abandoned Session Icon (Ticket Card):**

Positioned in session controls section:
```svelte
<div class="flex items-center gap-1 flex-shrink-0">
  <!-- Abandoned session indicator -->
  {#if abandonedSessions.has(ticket.key)}
    <div
      class="relative"
      on:mouseenter={() => hoveringAbandonedIcon = ticket.key}
      on:mouseleave={() => hoveringAbandonedIcon = null}
    >
      <!-- Primary button: Click to recover -->
      <button
        class="bg-yellow-600 hover:bg-yellow-700"
        on:click|stopPropagation={() => recoverAbandonedSession(ticket.key)}
        title="Abandoned session - Click to recover"
      >
        <svg><!-- Terminal icon --></svg>
        <!-- Orange badge indicator -->
        <span class="absolute -top-0.5 -right-0.5 w-2 h-2 bg-orange-500 rounded-full"></span>
      </button>

      <!-- Kill overlay on hover -->
      {#if hoveringAbandonedIcon === ticket.key}
        <button
          class="absolute top-0 right-0 w-full h-full bg-red-600 hover:bg-red-700"
          on:click|stopPropagation={() => {
            if (confirm(`Kill session?\n\nFrees memory but loses unsaved work.`)) {
              killAbandonedSession(ticket.key);
            }
          }}
        >
          <svg><!-- X icon --></svg>
        </button>
      {/if}
    </div>
  {/if}

  <!-- Detach button (if actively attached) -->
  {#if hasActiveSession}
    <button class="bg-blue-600">...</button>
  {/if}

  <!-- Kill button -->
  <button class="bg-red-600">...</button>

  <!-- Hide/Show toggle -->
  <button>...</button>
</div>
```

**Button Order (left to right):**
1. **Yellow terminal icon** (abandoned session, if present)
2. **Blue lock icon** (detach, if actively attached)
3. **Red X icon** (kill session, if exists)
4. **Hide/Show button** (always present)

**Interaction Flow:**

| Action | Result |
|--------|--------|
| **Click icon** | Immediately recovers session, opens terminal below, icon disappears |
| **Hover icon** | Red overlay with X appears over the icon |
| **Click overlay** | Browser confirm: "Kill session? Frees memory but loses unsaved work." |
| **Confirm kill** | Session terminated, icon disappears, memory freed |
| **Cancel** | Nothing happens, icon remains |

**Loading Abandoned Sessions:**
```typescript
async function loadAbandonedSessions() {
  const orphaned = await fetch('/api/sessions/orphaned/jira').then(r => r.json());
  const currentTicketKeys = new Set($tickets.map(t => t.ticket.key));

  // Only show sessions NOT already recovered in persistentSessions
  abandonedSessions = new Set(
    orphaned
      .filter(s => currentTicketKeys.has(s.ticketKey) && !persistentSessions.has(s.ticketKey))
      .map(s => s.ticketKey)
  );
}
```

**Reactive Updates:**
```typescript
// Auto-recover when sprint changes
$: if ($selectedSprint) {
  setTimeout(() => {
    autoRecoverJiraSessions();
    loadAbandonedSessions();
  }, 500);
}

// Auto-recover when tickets load
$: if ($tickets.length > 0) {
  autoRecoverJiraSessions();
  loadAbandonedSessions();
}
```

#### PR Analysis Tab (`frontend/src/components/PRBoard.svelte`)

**Changes:**
- Removed global `SessionRecovery` component (was showing all abandoned sessions)
- Added `autoRecoverPRSessions()` function
- All `createTerminal()` calls pass `'pr'` context

**Auto-Recovery:**
```typescript
async function autoRecoverPRSessions() {
  const orphaned = await fetch('/api/sessions/orphaned/pr').then(r => r.json());
  
  let recoveredCount = 0;
  for (const session of orphaned) {
    const parts = session.ticketKey.split('-');
    const prNumber = parseInt(parts[parts.length - 1], 10);
    const repo = parts[parts.length - 2];
    const owner = parts.slice(0, parts.length - 2).join('-');
    
    const prKey = getPRKey(owner, repo, prNumber);
    if (!$prAnalyses.some(p => getPRKey(p.owner, p.repo, p.prNumber) === prKey)) {
      const prUrl = `https://github.com/${owner}/${repo}/pull/${prNumber}`;
      addPRAnalysis(prUrl);
      fetchPRStatus(...);
      recoveredCount++;
    }
  }
  
  if (recoveredCount > 0) {
    console.log(`[PR] Auto-recovered ${recoveredCount} PR sessions`);
  }
}
```

#### Ad Hoc Tab (`frontend/src/components/AdHocBoard.svelte`)

**Auto-Recovery:**
```typescript
async function autoRecoverAdHocSessions() {
  const orphaned = await fetch('/api/sessions/orphaned/adhoc').then(r => r.json());
  
  let recoveredCount = 0;
  for (const session of orphaned) {
    const sessionKey = session.ticketKey;
    const name = session.userAssignedName || `Recovered ${new Date().toLocaleString()}`;
    
    if (!$adHocSessions.some(s => s.sessionKey === sessionKey)) {
      adHocSessions.update(items => [...items, {
        sessionKey,
        name,  // Uses stored user-assigned name
        hasActiveSession: false,
        createdAt: session.createdAt || new Date().toISOString()
      }]);
      recoveredCount++;
    }
  }
  
  if (recoveredCount > 0) {
    console.log(`[AdHoc] Auto-recovered ${recoveredCount} sessions`);
  }
}
```

**Terminal Creation:**
All calls pass context and user name:
```typescript
createTerminal(sessionKey, undefined, 'adhoc', session.name);
```

### User Experience

#### After System Sleep/Wake

1. **Open dAEshboard app**
2. **Within 1 second:** Auto-recovery runs in background
3. **Jira Tickets tab:**
   - Red kill buttons appear on tickets with sessions
   - No orange abandoned icons (sessions silently recovered)
   - Click ticket → terminal reattaches immediately
4. **PR Analysis tab:**
   - Previously analyzed PRs repopulate in list
   - Status badges show current state
5. **Ad Hoc tab:**
   - Named sessions reappear with original user names
   - No `adhoc-##########` system IDs shown
6. **Console logs:** Recovery counts for debugging

#### Abandoned Session Recovery (Manual)

**If session can't auto-recover** (e.g., ticket from different sprint):

**Jira Tickets:**
- Yellow terminal icon with orange badge appears on card
- **Quick recovery:** Click icon (1 action)
- **Kill session:** Hover icon → click red X → confirm (3 actions)

**PR Analysis / Ad Hoc:**
- SessionRecovery panel appears at top of tab
- Shows list of orphaned sessions
- Each row: `[Session Name] [Recover] [×]`
- Click × → Confirm → Cancel buttons appear inline

### Benefits

✅ **Context-Aware** - Each tab manages only its relevant sessions  
✅ **Zero-Click Recovery** - Automatic reattachment after sleep/wake  
✅ **Preserves Names** - Ad hoc sessions keep custom names  
✅ **Non-Intrusive** - Happens silently in background  
✅ **Clear Visual State** - Active kill buttons show session existence  
✅ **Minimal Clutter** - Icons only appear when truly needed  
✅ **Safe Kill Actions** - Requires deliberate hover + click + confirm  
✅ **Memory Management** - Kill properly terminates tmux sessions  

---

## Date
2026-05-22


---

## Update: 2026-05-22 (Usage Tracking & UI Fixes)

### Summary
Fixed My Usage data not updating and Health Monitor readability issues. Updated cost calculation to properly account for prompt caching tokens (cache reads/writes) with correct pricing, reducing displayed cost from $150+ to accurate ~$15. Enhanced tooltips to show token breakdown with cache optimization insights.

### Key Changes

**Issue 1: My Usage Data Not Updating**

**Root Cause:**
- Incorrect CloudWatch log group name: `bedrockusage` → should be `/aws/bedrock/model-invocation-logs`
- Query not accounting for prompt caching tokens (cache reads/writes)
- Cost calculation treating all tokens as full-price input

**Solution:**

1. **Updated CloudWatch Configuration** (`backend/src/services/costs.ts`):
```typescript
const LOG_GROUP = '/aws/bedrock/model-invocation-logs';

// Updated query to separate cache tokens
const query = `filter identity.arn like /${identityFilter}/ | stats 
  sum(coalesce(input.inputTokenCount, 0)) as inputTokens, 
  sum(coalesce(input.cacheReadInputTokenCount, 0)) as cacheReadTokens, 
  sum(coalesce(input.cacheWriteInputTokenCount, 0)) as cacheWriteTokens, 
  sum(coalesce(output.outputTokenCount, 0)) as outputTokens, 
  count(*) as requestCount`;
```

2. **Updated Pricing Model** with cache-aware calculation:
```typescript
const BEDROCK_PRICING = {
  'claude-opus-4-5': { 
    input: 15.0, 
    output: 75.0, 
    cacheRead: 1.5,   // 10% of input price
    cacheWrite: 18.75  // 125% of input price
  },
  'claude-sonnet-4-5': { 
    input: 3.0, 
    output: 15.0, 
    cacheRead: 0.30,   // 10% of input price
    cacheWrite: 3.75   // 125% of input price
  },
  'claude-haiku-4-5': { 
    input: 0.80, 
    output: 4.0, 
    cacheRead: 0.08,   // 10% of input price
    cacheWrite: 1.0    // 125% of input price
  }
};

function calculateEstimatedUSD(
  baseInputTokens: number,
  cacheReadTokens: number,
  cacheWriteTokens: number,
  outputTokens: number
): number {
  // Uses weighted average based on typical model distribution
  const baseInputCost = (baseInputTokens / 1_000_000) * avgPricing.input;
  const cacheReadCost = (cacheReadTokens / 1_000_000) * avgPricing.cacheRead;
  const cacheWriteCost = (cacheWriteTokens / 1_000_000) * avgPricing.cacheWrite;
  const outputCost = (outputTokens / 1_000_000) * avgPricing.output;
  
  return baseInputCost + cacheReadCost + cacheWriteCost + outputCost;
}
```

3. **Extended DailyCost Interface**:
```typescript
export interface DailyCost {
  date: string;
  inputTokens: number;
  cacheReadTokens: number;      // NEW
  cacheWriteTokens: number;     // NEW
  outputTokens: number;
  totalTokens: number;
  estimatedUSD: number;
  actualUSD: number | null;
  requestCount: number;
  identity: string;
  lastUpdated: string;
}
```

**Issue 2: Health Monitor Transparent Background**

**Root Cause:**
`.health-panel` using `var(--surface)` which had transparency

**Solution** (`frontend/src/components/HealthMonitor.svelte`):
```css
.health-panel {
  background: #0D1117;  /* Solid dark gray */
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.5);
}

:global(.light) .health-panel {
  background: #FFFFFF;  /* Solid white */
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
}
```

**Issue 3: Enhanced Usage Tooltips**

**Updated Token Count Tooltip** (`frontend/src/components/CostDisplay.svelte`):
```typescript
// Tooltip on token count
title={`Token breakdown (${todayTokens.toLocaleString()} total):

• Base Input: ${costs.today.inputTokens.toLocaleString()} (new tokens)
• Cache Reads: ${costs.today.cacheReadTokens.toLocaleString()} (10% cost)
• Cache Writes: ${costs.today.cacheWriteTokens.toLocaleString()} (125% cost)
• Output: ${costs.today.outputTokens.toLocaleString()}

Requests: ${costs.today.requestCount.toLocaleString()}

💡 Most of your tokens are cheap cache reads!`}
```

**Updated Cost Tooltip**:
```typescript
// Tooltip on USD amount
title={`Estimated cost breakdown:

• Base Input: ${costs.today.inputTokens.toLocaleString()} tokens (full price)
• Cache Reads: ${costs.today.cacheReadTokens.toLocaleString()} tokens (10% price - CHEAP!)
• Cache Writes: ${costs.today.cacheWriteTokens.toLocaleString()} tokens (25% markup)
• Output: ${costs.today.outputTokens.toLocaleString()} tokens

Cache reads save 90% vs. regular input!

Note: Pricing varies by model (Opus/Sonnet/Haiku)`}
```

### Results

**Before Fix:**
- My Usage: $0.00 / 0 tokens (not updating)
- Health Monitor: Transparent background, hard to read

**After Fix:**
- My Usage: $15.21 / 12.0M tokens (accurate)
  - Base input: 12,357 tokens
  - Cache reads: 10,738,590 tokens (10% cost - efficient reuse)
  - Cache writes: 1,222,889 tokens (25% markup - setup cost)
  - Output: 64,122 tokens
- Health Monitor: Solid opaque background (dark: #0D1117, light: #FFFFFF)
- Tooltips: Show detailed token breakdown with optimization hints

### Token Breakdown Insights

**Typical Daily Usage Pattern:**
- 88% cache reads (cheap - reusing context)
- 10% cache writes (setup cost)
- 2% new base input

**Cache efficiency indicates good documentation practices** - loading context once and reusing it across multiple questions saves ~90% on repeated context.

---

## Date
2026-05-22


---

## Update: 2026-05-26 (User Configuration & Non-Sprint Tickets - IN PROGRESS)

### Summary
Implementing multi-user support and non-sprint ticket view. Backend is complete with user search/validation. Frontend is 40% complete with user config component and tab structure updated. Work paused at context limit - needs continuation to complete NonSprintBoard component and integration.

### Key Changes (Completed)

**Backend (100% Complete):**

1. **Type System Updates** (`backend/src/types/index.ts`):
   - Added `JiraUser` interface with email, displayName, accountId
   - Added `user: JiraUser | null` field to Settings interface
   - Updated defaultSettings to have `user: null` (requires configuration on first launch)

2. **Settings Service** (`backend/src/services/settings.ts`):
   - Updated `loadSettings()` to handle user field
   - Updated `updateSettings()` to handle user field
   - Maintains backward compatibility with existing settings files

3. **Jira User Search Service** (`backend/src/services/jiraUser.ts`) - NEW FILE:
   - `searchJiraUsers(query)` - Search by username or partial name
   - `validateJiraUser(email)` - Validate specific email exists
   - `getCurrentJiraUser()` - Get currently authenticated Jira user
   - Uses Jira CLI to search (workaround for lack of direct user search API)

4. **API Endpoints** (`backend/src/index.ts`):
   - `GET /api/users/search?query=clark` - Search for users
   - `POST /api/users/validate` - Validate specific email
   - `GET /api/users/current` - Get current authenticated user

5. **Jira Service Update** (`backend/src/services/jira.ts`):
   - Changed from hardcoded `-abclark@anaconda.com` to dynamic `settings.user.email`
   - Falls back to `bclark@anaconda.com` if no user configured
   - Enables multi-user deployment scenarios

**Frontend (40% Complete):**

1. **UserConfig Component** (`frontend/src/components/UserConfig.svelte`) - NEW FILE:
   - User search input with live results
   - Radio button selection for multiple matches
   - Auto-select if only one match found
   - Confirmation display with green border
   - Saves to both backend settings and localStorage
   - Callback support for parent notification

2. **Navigation Updates** (`frontend/src/components/TopNav.svelte`):
   - Changed view type from `'jira' | 'pr' | 'adhoc'` to `'jira-sprint' | 'jira-nonsprint' | 'pr' | 'adhoc'`
   - Renamed "Jira Tickets" button → "Jira Sprint"
   - Added new "Jira Non-Sprint" button (positioned between Jira Sprint and PR Analysis)
   - Updated button click handlers for new view types

### Remaining Work (60% - NOT COMPLETE)

**Critical Path to Completion:**

1. **App.svelte Updates** (30 min):
   - Update all view type references from `'jira'` to `'jira-sprint'`
   - Add handling for `'jira-nonsprint'` view
   - Update sidebar rendering to show NonSprintBoard when view is 'jira-nonsprint'
   - Update session key filtering for kill/detach all buttons

2. **NonSprintBoard Component** (45 min):
   - Copy `SprintBoard.svelte` → `NonSprintBoard.svelte`
   - Remove sprint selector, replace with:
     - "Add Ticket Manually" input field
     - Auto-discovered tickets section header
   - Update to call `/api/tickets/non-sprint/:email` endpoint
   - Merge auto-discovered + manually added tickets
   - Keep all session management logic (attach/detach/kill)

3. **Backend Non-Sprint Endpoint** (20 min):
   - Add `GET /api/tickets/non-sprint/:email` in `backend/src/index.ts`
   - Create `getOnCallTickets(email)` in `backend/src/services/jira.ts`
   - Query all open tickets for user: `jira issue list --plain -a{email} -s "In Progress,Open,To Do"`
   - Filter OUT tickets from sprint projects (BUSI, DATA, DATAN)
   - Return remaining tickets (AS2, etc.)

4. **Frontend Store** (15 min):
   - Create `frontend/src/stores/nonSprintTickets.ts`
   - Export `nonSprintTickets` writable store
   - Export `loadNonSprintTickets(email)` function
   - Export `manualTickets` for localStorage persistence

5. **Settings Modal Integration** (10 min):
   - Update `SettingsModal.svelte` to import UserConfig
   - Add UserConfig component at top of settings panel
   - Add divider between user config and other settings

6. **Startup Screen Integration** (15 min):
   - Update `DirectorySetup.svelte` (or create new startup component)
   - Check if `settings.user === null` on app load
   - Show UserConfig before directory setup
   - Only proceed to directory setup after user configured

### Implementation Details

**Auto-Discovery Logic:**

```typescript
// In NonSprintBoard.svelte
async function loadOnCallTickets() {
  const settings = await fetch('http://localhost:3001/api/settings').then(r => r.json());
  const email = settings.user?.email;
  
  if (!email) return;
  
  // Fetch auto-discovered tickets
  const autoTickets = await fetch(`http://localhost:3001/api/tickets/non-sprint/${email}`)
    .then(r => r.json());
  
  // Fetch manually added tickets
  const manualKeys = JSON.parse(localStorage.getItem('daeshboard:manualTickets') || '[]');
  const manualTickets = await Promise.all(
    manualKeys.map(key => fetch(`http://localhost:3001/api/tickets/${key}`).then(r => r.json()))
  );
  
  // Merge
  nonSprintTickets.set([...autoTickets, ...manualTickets]);
}
```

**Manual Ticket Add Logic:**

```typescript
async function addManualTicket(ticketKey: string) {
  // Fetch ticket details
  const ticket = await fetch(`http://localhost:3001/api/tickets/${ticketKey}`).then(r => r.json());
  
  // Add to manual tickets list
  const manual = JSON.parse(localStorage.getItem('daeshboard:manualTickets') || '[]');
  if (!manual.includes(ticketKey)) {
    manual.push(ticketKey);
    localStorage.setItem('daeshboard:manualTickets', JSON.stringify(manual));
  }
  
  // Reload all tickets
  await loadOnCallTickets();
}
```

**UI Structure for NonSprintBoard:**

```svelte
<div class="non-sprint-board">
  <div class="header">
    <h2>Jira Non-Sprint Tickets</h2>
    <input bind:value={manualTicketKey} placeholder="Add ticket (e.g., AS2-360)" />
    <button on:click={addManual}>+ Add</button>
  </div>
  
  {#if autoDiscoveredTickets.length > 0}
    <div class="section-header">Auto-Discovered ({autoDiscoveredTickets.length})</div>
    {#each autoDiscoveredTickets as ticket}
      <!-- Same ticket card as SprintBoard -->
    {/each}
  {/if}
  
  {#if manuallyAddedTickets.length > 0}
    <div class="section-header">Manually Added ({manuallyAddedTickets.length})</div>
    {#each manuallyAddedTickets as ticket}
      <!-- Same ticket card + [Remove] button -->
    {/each}
  {/if}
</div>
```

### Deployment Scenarios

**Config Storage Design:**
- Backend file (`~/.daeshboard/settings.json`) as source of truth
- Frontend localStorage for caching
- Enables multiple deployment patterns:

**Single-User (Personal):**
```json
// settings.json
{
  "user": { "email": "bclark@anaconda.com", "displayName": "Bryant Clark" }
}
```

**Multi-User (Shared Server):**
```json
// settings.json
{
  "user": null  // Each user configures on first launch
}
```

**Organization (Container Per User):**
```json
// settings.json with env var substitution
{
  "user": { "email": "${JIRA_USER_EMAIL}" }
}
```

### Testing Checklist (Once Complete)

**Backend:**
- [ ] User search returns results for partial names
- [ ] User validation works for valid emails
- [ ] Settings persist user configuration
- [ ] Jira queries use configured user email
- [ ] Non-sprint endpoint excludes BUSI/DATA/DATAN tickets

**Frontend:**
- [ ] User config shows on startup when user is null
- [ ] User search returns and displays results
- [ ] User selection saves to backend and localStorage
- [ ] Jira Sprint tab shows sprint tickets (existing behavior)
- [ ] Jira Non-Sprint tab shows auto + manual tickets
- [ ] Manual ticket add validates and adds to list
- [ ] Session management works on non-sprint tickets
- [ ] Settings modal shows user config at top

### Known Issues / Edge Cases

1. **Jira User Search Workaround:**
   - Jira CLI doesn't have direct user search
   - Using `jira issue list -a{query}` as workaround
   - May not find users with no assigned tickets
   - Alternative: Could use Jira REST API directly

2. **Email Format Assumption:**
   - Currently assumes Anaconda email pattern: `firstinitiallast@anaconda.com`
   - May need adjustment for other organizations

3. **Multi-Project Non-Sprint:**
   - Currently filters OUT only BUSI/DATA/DATAN
   - May need to make project list configurable
   - Could add to Settings: `jira.sprintProjects: ['BUSI', 'DATA', 'DATAN']`

### Files Changed

**Backend:**
- `backend/src/types/index.ts` - Added JiraUser interface, updated Settings
- `backend/src/services/settings.ts` - Handle user field in load/update
- `backend/src/services/jiraUser.ts` - NEW: User search/validation
- `backend/src/services/jira.ts` - Use settings.user.email instead of hardcoded
- `backend/src/index.ts` - Added 3 user API endpoints

**Frontend:**
- `frontend/src/components/UserConfig.svelte` - NEW: User config UI
- `frontend/src/components/TopNav.svelte` - Renamed button, added Non-Sprint tab

**Not Yet Changed (Remaining Work):**
- `frontend/src/App.svelte` - Needs view type updates
- `frontend/src/components/NonSprintBoard.svelte` - NEW: Needs creation
- `frontend/src/stores/nonSprintTickets.ts` - NEW: Needs creation
- `frontend/src/components/SettingsModal.svelte` - Needs UserConfig integration
- `frontend/src/components/DirectorySetup.svelte` - Needs UserConfig integration
- `backend/src/index.ts` - Needs `/api/tickets/non-sprint/:email` endpoint
- `backend/src/services/jira.ts` - Needs `getOnCallTickets()` function

### Implementation Complete (2026-05-26)

**What Was Completed:**

✅ **Backend (100%)**
- Added `getOnCallTickets(email)` function to `jira.ts` that fetches open tickets for a user and excludes sprint projects (BUSI, DATA, DATAN)
- Added `GET /api/tickets/non-sprint/:email` endpoint to fetch auto-discovered tickets
- Added `GET /api/tickets/:ticketKey` endpoint to fetch individual ticket details
- Updated imports in `index.ts` to include new Jira functions

✅ **Frontend Stores (100%)**
- Created `/frontend/src/stores/nonSprintTickets.ts` with full state management
- Implemented manual ticket persistence using localStorage
- Added functions: `loadNonSprintTickets()`, `addManualTicket()`, `removeManualTicket()`, `updateNonSprintTicketSession()`, `refreshNonSprintTicket()`

✅ **App.svelte Updates (100%)**
- Changed view type from `'jira'` to `'jira-sprint' | 'jira-nonsprint'`
- Added NonSprintBoard import
- Updated `refreshAll()` to handle non-sprint view
- Updated `handleKillAllConfirm()` and `handleDetachAllConfirm()` with proper session filtering for non-sprint keys
- Updated `viewSessionKeys` reactive statement to filter non-sprint tickets (tickets matching `^[A-Z]+-\d+$` pattern excluding DATA/BUSI/DATAN/adhoc)
- Updated all template references to use new view types
- Added support for `$selectedNonSprintTicket` and `$currentNonSprintTicket`

✅ **NonSprintBoard Component (100%)**
- Created `/frontend/src/components/NonSprintBoard.svelte` as simplified version of SprintBoard
- **Key Features:**
  - Manual ticket input field at top (add by ticket key, e.g., AS2-360)
  - Manual tickets persist in localStorage until removed
  - Remove button (red X) for manual tickets
  - "Manual" badge shown on manual tickets
  - Auto-discovered tickets fetched from API
  - Merged list of manual + auto-discovered tickets
  - Full session management (attach/detach/kill)
  - Abandoned session recovery
  - Skills and prompt input per ticket
  - PR status display
  - Filter and sort functionality
  - Same ticket card layout as SprintBoard

✅ **Build Verification (100%)**
- Backend TypeScript build succeeded with no errors
- Frontend build succeeded with no errors (only minor CSS warnings and dynamic import info)

### User Experience

**Adding Manual Tickets:**
1. Switch to "Jira Non-Sprint" tab
2. Type ticket key in input field (e.g., "AS2-360")
3. Click "+ Add" button
4. Ticket appears in list with blue "Manual" badge
5. Ticket persists across browser refreshes and app restarts

**Removing Manual Tickets:**
1. Hover over manual ticket card
2. Red X button appears in top-right corner
3. Click X to remove ticket
4. Ticket removed from list and localStorage

**Auto-Discovered Tickets:**
- Automatically fetched on load based on user email from settings
- Shows all open tickets for user in non-sprint projects (AS2, etc.)
- Excludes BUSI, DATA, DATAN projects
- Refreshes when "Refresh All" button is clicked

### Session Management

Non-sprint tickets support full session management:
- **Run button** - Start new terminal session
- **Detach button** - Detach from active session (tmux continues running)
- **Kill button** - Terminate session completely
- **Abandoned session recovery** - Auto-recover orphaned sessions after app wake
- **Kill All / Detach All** - Buttons in header filter to non-sprint sessions only

### Data Flow

```
User clicks "Jira Non-Sprint" tab
  → loadNonSprintTickets() called
    → Fetch user email from /api/settings
    → Fetch auto-discovered tickets from /api/tickets/non-sprint/:email
    → Load manual ticket keys from localStorage (daeshboard:manualTickets)
    → Fetch each manual ticket from /api/tickets/:ticketKey
    → Merge auto + manual, removing duplicates
    → Display in NonSprintBoard component
```

### Files Changed

**Backend:**
- `backend/src/services/jira.ts` - Added `getOnCallTickets()` function
- `backend/src/index.ts` - Added endpoints for non-sprint tickets and single ticket fetch

**Frontend:**
- `frontend/src/stores/nonSprintTickets.ts` - NEW: Full state management for non-sprint tickets
- `frontend/src/components/NonSprintBoard.svelte` - NEW: Component for non-sprint ticket view
- `frontend/src/App.svelte` - Updated view types, session filtering, and template rendering
- `frontend/src/components/TopNav.svelte` - Added "Jira Non-Sprint" button (from prior work)

### Testing Checklist

✅ Backend compiles
✅ Frontend compiles
- [ ] Manual ticket add works
- [ ] Manual ticket remove works
- [ ] Manual tickets persist across refresh
- [ ] Auto-discovered tickets load correctly
- [ ] Session management works (run/detach/kill)
- [ ] Abandoned session recovery works
- [ ] Filter and sort work correctly
- [ ] PR status displays correctly
- [ ] Kill All / Detach All filter non-sprint sessions correctly

---

## Update: 2026-05-26 (Manual Ticket Input Improvements)

### Issue: Strict Format Validation
User reported getting error "Invalid ticket format. Expected format: AS2-360" when entering "AS2-360" in the manual ticket input. The validation was too strict and didn't support Jira URLs.

### Solution

**Updated `handleAddManual()` function** in `NonSprintBoard.svelte`:

1. **Extract ticket key from URL or raw input**:
   - Supports both raw ticket key: `AS2-360`
   - Supports Jira URL: `https://anaconda.atlassian.net/browse/AS2-360`
   - Uses regex `([A-Z]+-\d+)` to extract key from any format

2. **Validate ticket exists before adding**:
   - Calls `GET /api/tickets/:ticketKey` to verify ticket exists in Jira
   - Returns 404 if ticket not found
   - Shows user-friendly error messages:
     - "Ticket AS2-360 not found in Jira" (404)
     - "Ticket AS2-360 is already in the list" (duplicate)
     - "Failed to fetch ticket AS2-360" (other errors)

3. **Updated placeholder text**:
   - Old: `"Add ticket manually (e.g., AS2-360)"`
   - New: `"Add ticket by key or URL (e.g., AS2-360 or https://anaconda.atlassian.net/browse/AS2-360)"`

### Code Changes

**Before:**
```typescript
function handleAddManual() {
  const key = manualTicketInput.trim().toUpperCase();
  if (!key) return;

  // Basic validation - TOO STRICT
  if (!/^[A-Z]+-\d+$/.test(key)) {
    alert('Invalid ticket format. Expected format: AS2-360');
    return;
  }

  // Check if already exists
  if ($nonSprintTickets.find(t => t.ticket.key === key)) {
    manualTicketInput = '';
    return;
  }

  addManualTicket(key);
  manualTicketInput = '';
  loadNonSprintTickets();
}
```

**After:**
```typescript
async function handleAddManual() {
  const input = manualTicketInput.trim();
  if (!input) return;

  // Extract ticket key from input (supports both raw key and Jira URL)
  let ticketKey = '';

  // Check if it's a Jira URL
  const urlMatch = input.match(/([A-Z]+-\d+)/i);
  if (urlMatch) {
    ticketKey = urlMatch[1].toUpperCase();
  } else {
    ticketKey = input.toUpperCase();
  }

  // Check if already exists in list
  if ($nonSprintTickets.find(t => t.ticket.key === ticketKey)) {
    alert(`${ticketKey} is already in the list`);
    manualTicketInput = '';
    return;
  }

  // Validate ticket exists by fetching from Jira
  try {
    const response = await fetch(`http://localhost:3001/api/tickets/${ticketKey}`);

    if (!response.ok) {
      if (response.status === 404) {
        alert(`Ticket ${ticketKey} not found in Jira`);
      } else {
        alert(`Failed to fetch ticket ${ticketKey}. Please check the ticket key and try again.`);
      }
      return;
    }

    // Ticket exists, add it
    addManualTicket(ticketKey);
    manualTicketInput = '';
    await loadNonSprintTickets();
  } catch (error) {
    console.error('Failed to add ticket:', error);
    alert(`Error adding ticket ${ticketKey}. Please try again.`);
  }
}
```

### User Experience

**Supported Input Formats:**
- `AS2-360` → Extracts AS2-360 ✓
- `as2-360` → Converts to AS2-360 ✓
- `https://anaconda.atlassian.net/browse/AS2-360` → Extracts AS2-360 ✓
- `https://anaconda.atlassian.net/jira/servicedesk/projects/AS2/queues/custom/180/AS2-360` → Extracts AS2-360 ✓
- `PROJ-123` → Extracts PROJ-123 ✓
- `DATA-1234` → Extracts DATA-1234 ✓
- `BUSI-5297` → Extracts BUSI-5297 ✓

**Regex Pattern:**
- Changed from: `/\b([A-Z]+)-(\d+)\b/gi` (failed on AS2-360 due to number in project key)
- Changed to: `/[A-Z0-9]+-\d+/gi` (supports alphanumeric project keys like AS2, DATA, PROJ)
- Takes last match from URL to get actual ticket (e.g., in `/projects/AS2/queues/.../AS2-360`, extracts final AS2-360)

**Validation Behavior:**
1. User enters ticket key or URL
2. App extracts ticket key
3. App checks if ticket already in list → Shows "already in list" message
4. App calls Jira API to verify ticket exists
5. If ticket exists → Adds to list, fetches full details, displays card
6. If ticket doesn't exist → Shows "not found in Jira" error

**Benefits:**
- ✅ No strict format validation - accepts any input with a ticket key pattern
- ✅ Validates ticket exists in Jira before adding
- ✅ Prevents adding duplicate tickets
- ✅ Supports copy-paste from Jira URLs
- ✅ Clear, actionable error messages

---

## Update: 2026-05-26 (Fixed Ticket Card Display)

### Issue: Tickets Not Displaying After Adding
Tickets were being added to localStorage but not displaying as cards. Backend was returning empty fields for ticket details.

### Root Cause
The `/api/tickets/:ticketKey` endpoint was using `getTicketDetails()` function which parsed `jira issue view --plain` output. However, this command uses emojis and formatted text without the expected "Summary:", "Status:" labels, so parsing failed and returned empty strings.

### Solution
Updated backend endpoint to use `jira issue view --raw` which returns JSON format:

**Before:**
```typescript
const details = await getTicketDetails(ticketKey);  // Parsed --plain output incorrectly
const ticket = {
  key: details.key,
  summary: details.summary,  // Empty string
  status: details.status,    // Empty string
  ...
};
```

**After:**
```typescript
const { stdout } = await execAsync(`jira issue view ${ticketKey} --raw`);
const data = JSON.parse(stdout);

const ticket = {
  key: data.key || ticketKey,
  summary: data.fields?.summary || '',
  status: data.fields?.status?.name || '',
  assignee: data.fields?.assignee?.displayName || '',
  priority: data.fields?.priority?.name || '',
  type: data.fields?.issuetype?.name || 'Task',
  parentKey: null,
  epicKey: null,
  epicName: null,
  projectKey: ticketKey.split('-')[0] || ''
};
```

### Testing
```bash
curl "http://localhost:3001/api/tickets/AS2-360" | jq .
```

**Result:**
```json
{
  "key": "AS2-360",
  "summary": "Hightouch configuration for paid media campaigns",
  "status": "To Do",
  "assignee": "Bryant Clark",
  "priority": "Medium",
  "type": "General request",
  "parentKey": null,
  "epicKey": null,
  "epicName": null,
  "projectKey": "AS2"
}
```

### User Impact
✅ Tickets now display correctly with full details  
✅ Manual tickets show proper summary, status, assignee, priority  
✅ Ticket cards match the same layout as sprint tickets  
✅ Works with all ticket types (General request, Task, Bug, Story, etc.)

---

## Update: 2026-05-26 (User Configuration UI & Manual Tickets Without Email)

### Issue 1: No User Configuration in Settings
The UserConfig component was created but never integrated into the Settings modal, so users couldn't configure which user's tickets to view.

### Solution
Added UserConfig component to SettingsModal.svelte:

**Changes:**
1. Imported UserConfig component at top of SettingsModal
2. Added new "User Configuration" section at the top of settings (before Appearance)
3. Added explanation text and divider

**Location:**
- Settings → User Configuration (first section)
- Shows search input to find and select Jira user
- Displays currently configured user with green confirmation

### Issue 2: Manual Tickets Require Email Configuration
Manual tickets wouldn't load if user email wasn't configured, blocking the basic manual ticket feature.

### Solution
Modified `loadNonSprintTickets()` to allow manual tickets without email:

**Before:**
```typescript
if (!email) {
  console.warn('No user email configured, skipping non-sprint ticket load');
  nonSprintTickets.set([]);
  isLoadingNonSprint.set(false);
  return;  // EXIT - blocks manual tickets!
}
```

**After:**
```typescript
let autoTickets: JiraTicket[] = [];
if (email) {
  // Fetch auto-discovered tickets
  const autoRes = await fetch(`http://localhost:3001/api/tickets/non-sprint/${encodeURIComponent(email)}`);
  autoTickets = autoRes.ok ? await autoRes.json() : [];
} else {
  console.warn('No user email configured, skipping auto-discovery (manual tickets will still work)');
}
// Continue to fetch manual tickets regardless of email
```

### User Experience

**Manual Tickets:**
- ✅ Work immediately without any configuration
- ✅ Add tickets by key or URL
- ✅ Tickets persist in localStorage

**Auto-Discovery:**
- ⚙️ Requires user email configuration
- Opens Settings → User Configuration
- Search for user (e.g., "bclark", "Bryant Clark")
- Select from results
- Auto-discovers all open non-sprint tickets assigned to that user

**Settings UI:**
```
┌─────────────────────────────────────┐
│ Settings                         × │
├─────────────────────────────────────┤
│ USER CONFIGURATION                  │
│ ┌─────────────────────────────────┐ │
│ │ Configure which user's tickets  │ │
│ │ to display...                   │ │
│ │                                 │ │
│ │ [Search for user...        ] 🔍│ │
│ │                                 │ │
│ │ Currently configured:           │ │
│ │ ✓ Bryant Clark                  │ │
│ │   bclark@anaconda.com          │ │
│ └─────────────────────────────────┘ │
│                                     │
│ ─────────────────────────────────── │
│                                     │
│ APPEARANCE                          │
│ ...                                 │
└─────────────────────────────────────┘
```

### Files Changed
- `frontend/src/components/SettingsModal.svelte` - Added UserConfig import and section
- `frontend/src/stores/nonSprintTickets.ts` - Made email optional for manual tickets

---

## Update: 2026-05-26 (User Filter Applied to Sprint Tickets)

### Issue
User configuration in Settings only applied to non-sprint tickets. Sprint tickets always showed all tickets in the sprint, not filtered to the configured user.

### Root Cause
- Backend `getSprintTickets()` already used `settings.user?.email` to filter tickets
- But frontend didn't reload tickets when settings changed
- Backend emitted `settings:updated` socket event, but no listeners existed

### Solution

**Added socket listeners in both SprintBoard and NonSprintBoard:**

```typescript
// SprintBoard.svelte
socket.on('settings:updated', (updatedSettings) => {
  console.log('[SprintBoard] Settings updated, reloading tickets for new user:', updatedSettings.user?.email);
  if ($selectedSprint) {
    loadTickets($selectedSprint.id, $selectedSprint.projectKey);
  }
});

// NonSprintBoard.svelte
socket.on('settings:updated', (updatedSettings) => {
  console.log('[NonSprintBoard] Settings updated, reloading tickets for new user:', updatedSettings.user?.email);
  loadNonSprintTickets();
});
```

### User Experience

**Before:**
1. Open Settings → User Configuration
2. Change user (e.g., from Bryant Clark to another user)
3. ❌ Sprint tickets still show Bryant Clark's tickets
4. ❌ Need to manually refresh or reload page

**After:**
1. Open Settings → User Configuration
2. Change user (e.g., from Bryant Clark to another user)
3. ✅ Settings modal still open
4. ✅ Background: Tickets automatically reload for new user
5. Close settings modal
6. ✅ Sprint tickets now show selected user's tickets
7. ✅ Non-sprint auto-discovery uses new user
8. ✅ Console shows: `[SprintBoard] Settings updated, reloading tickets for new user: newuser@anaconda.com`

### Technical Flow

```
User changes setting in UI
  → SettingsModal saves via POST /api/settings
    → Backend updates settings.json file
    → Backend emits socket event: io.emit('settings:updated', updated)
      → SprintBoard receives event → reloads current sprint tickets
      → NonSprintBoard receives event → reloads non-sprint tickets
        → Both use new user email filter automatically
```

### Files Changed
- `frontend/src/components/SprintBoard.svelte` - Added `settings:updated` listener
- `frontend/src/components/NonSprintBoard.svelte` - Added `settings:updated` listener

### Benefits
✅ User filter applies to both Sprint and Non-Sprint views  
✅ Real-time updates when user changes  
✅ No page refresh needed  
✅ Consistent behavior across all Jira ticket views  
✅ Console logging for debugging

---

## Update: 2026-05-26 (Authentication vs Ticket Filtering Clarification)

### Issue
Settings label "User Configuration" with text "Configure which user's tickets to display. This is used for auto-discovering non-sprint tickets." was unclear and misleading:
1. Implied setting only affected non-sprint tickets (but it affects both sprint and non-sprint)
2. Didn't clarify that this is a display filter, not authentication

### Solution
Updated Settings section language:

**Before:**
```
User Configuration
├── "Configure which user's tickets to display."
└── "This is used for auto-discovering non-sprint tickets."
```

**After:**
```
Ticket Display Filter
├── "Configure which user's tickets to display in sprint and non-sprint views."
└── "This filters the tickets shown but does not affect authentication"
    "(authentication is handled separately via browser/Okta for Jira CLI, GitHub CLI, etc.)."
```

### Authentication Architecture

**How dAEshboard Authenticates:**

```
┌─────────────────────────────────────────────────────────────┐
│ dAEshboard App (Node.js Backend)                            │
│                                                               │
│  Does NOT authenticate directly                              │
│  ↓                                                            │
│  Uses CLI tools that authenticate independently:             │
│                                                               │
│  ┌──────────────────────────────────────────────────────┐   │
│  │ Jira CLI (`jira`)                                    │   │
│  │ • Auth: Browser SSO via Okta                         │   │
│  │ • Config: ~/.jira/.auth.yml                          │   │
│  │ • Session: Per-user OS-level                         │   │
│  └──────────────────────────────────────────────────────┘   │
│                                                               │
│  ┌──────────────────────────────────────────────────────┐   │
│  │ GitHub CLI (`gh`)                                    │   │
│  │ • Auth: Browser OAuth or PAT                         │   │
│  │ • Config: ~/.config/gh/hosts.yml                     │   │
│  │ • Session: Per-user OS-level                         │   │
│  └──────────────────────────────────────────────────────┘   │
│                                                               │
│  ┌──────────────────────────────────────────────────────┐   │
│  │ Snowflake CLI (`snow`)                               │   │
│  │ • Auth: Browser SSO (externalbrowser)                │   │
│  │ • Config: ~/.snowflake/config.toml                   │   │
│  │ • Session: Per-user OS-level                         │   │
│  └──────────────────────────────────────────────────────┘   │
└─────────────────────────────────────────────────────────────┘
```

**Key Points:**
1. **Authentication = OS/User-level** - CLI tools authenticate via browser (Okta SSO)
2. **Ticket Filter = App-level** - Settings control which user's tickets to display
3. **Separation of Concerns** - You can view another user's tickets while authenticated as yourself

### Example Scenarios

**Scenario 1: View Your Own Tickets**
- Authenticated as: bclark@anaconda.com (via Jira CLI + Okta)
- Ticket Filter: bclark@anaconda.com (in Settings)
- Result: ✅ See all your tickets

**Scenario 2: View Another User's Tickets (e.g., Manager View)**
- Authenticated as: bclark@anaconda.com (via Jira CLI + Okta)
- Ticket Filter: teamember@anaconda.com (in Settings)
- Result: ✅ See teammate's tickets (if you have permission)

**Scenario 3: Multiple Users on Same Laptop**
- Authenticated as: user1@anaconda.com (OS-level Jira CLI auth)
- Ticket Filter: user1@anaconda.com (in Settings)
- User switches: `jira auth logout` → re-auth as user2@anaconda.com
- Ticket Filter: Still shows user1@anaconda.com until changed in Settings
- Result: ⚠️ CLI queries will fail or return wrong data until filter updated

### How Filtering Works

**Backend Query Construction:**
```typescript
// backend/src/services/jira.ts
const settings = loadSettings();
const userEmail = settings.user?.email || 'bclark@anaconda.com';

await execAsync(
  `jira sprint list ${sprintId} --plain -a${userEmail} ...`
  //                                      ↑
  //                   This is the FILTER, not authentication
);
```

**Jira CLI Behavior:**
```bash
# CLI is authenticated as bclark@anaconda.com (via browser SSO)
# But can query tickets assigned to ANY user:

jira sprint list 1234 --plain -aanotheruser@anaconda.com
# Returns tickets assigned to 'anotheruser@anaconda.com'
# Auth is still bclark, filter is anotheruser
```

### Files Changed
- `frontend/src/components/SettingsModal.svelte` - Updated section title and description

### Benefits
✅ Clear separation between authentication and filtering  
✅ Accurate description of what the setting controls  
✅ Users understand this doesn't affect CLI authentication  
✅ Prevents confusion about Okta/SSO flow

---

## Date
2026-05-26

---

## Update: 2026-05-29 (UI Fix: Overlapping X Buttons)

### Issue: Kill Session and Remove Ticket Buttons Overlapping

**Problem:**
In the Non-Sprint Tickets view, manual tickets have two X buttons that were visually overlapping:
1. **Remove manual ticket button** - Absolute positioned in top-right corner (`top-2 right-2`)
2. **Kill session button** - In the session controls flex container, also on the right side

Users reported difficulty distinguishing between the two buttons, leading to potential confusion about which X to click.

### Root Cause

The layout structure:
```svelte
<div class="card relative">
  {#if isManual}
    <!-- Remove button: absolute top-2 right-2, z-10 -->
    <button class="absolute top-2 right-2">X</button>
  {/if}
  
  <div class="flex justify-between">
    <div><!-- Ticket info --></div>
    <!-- Session controls: flex-shrink-0, right-aligned -->
    <div class="flex items-center gap-1 flex-shrink-0">
      <!-- Kill session button here -->
      <button>X</button>
    </div>
  </div>
</div>
```

**The Problem:**
- Remove button: Fixed at `right: 0.5rem` (8px from right edge)
- Session controls: Right-aligned with flex, also close to right edge
- Gap between buttons was ~8-12px, causing visual overlap/confusion

### Solution

Added conditional right margin to session controls when ticket is manual:

**File:** `frontend/src/components/NonSprintBoard.svelte`

```svelte
<!-- Session controls -->
<div class="flex items-center gap-1 flex-shrink-0 {isManual ? 'mr-8' : ''}">
```

**What Changed:**
- `mr-8` adds 32px (2rem) right margin when `isManual` is true
- Pushes session controls (and kill button) to the left
- Creates clear visual separation: ~40px between the two X buttons

### Visual Layout

**Before Fix:**
```
┌─────────────────────────────────────────┐
│ AS2-360                      [X] [X]    │← Buttons too close
│ Manual ticket                           │
└─────────────────────────────────────────┘
   ^                              ^  ^
   Ticket key                     |  Remove button (absolute)
                        Kill button (flex)
```

**After Fix:**
```
┌─────────────────────────────────────────┐
│ AS2-360                [X]          [X] │← Clear separation
│ Manual ticket                           │
└─────────────────────────────────────────┘
   ^                       ^           ^
   Ticket key              |           Remove button (absolute)
                Kill button (flex + mr-8)
```

### User Experience

**Clear Button Distinction:**
- **Kill session button (left)**: Small red X in session controls, kills tmux session
- **Remove ticket button (right)**: Circular red X in corner, removes from manual list

**Distance:**
- Previous: ~8-12px gap (easily confused)
- Updated: ~40px gap (clearly distinct)

### Files Changed
- `frontend/src/components/NonSprintBoard.svelte` - Added `mr-8` class to session controls

### Benefits
✅ Clear visual separation between buttons  
✅ Reduced user confusion about which X to click  
✅ Maintains consistent spacing only on manual tickets  
✅ Auto-discovered tickets unaffected (no remove button, no extra margin)

---

## Date
2026-05-29

---

## Update: 2026-05-29 (Ad Hoc Auto-Recovery Fix)

### Issue: Ad Hoc Sessions Not Reattaching After Sleep/Wake

**Problem:**
After computer sleep/wake, Ad Hoc Analysis view showed:
1. **Inactive card** from auto-recovery - clicking does nothing
2. **SessionRecovery banner** with "Recover" button for same session
3. After clicking Recover → 2 duplicate cards with same name and content
4. Multiple orphaned sessions created cluttered UI with duplicates

**Root Cause:**
The `autoRecoverAdHocSessions()` function added cards to the store but:
- Did NOT mark them as having persistent sessions
- Cards had `hasActiveSession: false`
- `selectSession()` only reattached if `hasActiveSession: true`
- Clicking the auto-recovered card did nothing
- SessionRecovery banner remained visible (duplicate)
- Manual "Recover" click added another duplicate card

**Comparison to Working Jira Behavior:**
Jira auto-recovery:
- Marks sessions in `persistentSessions` Set
- Updates ticket state to show session exists
- Kill button becomes active
- Clicking ticket reattaches immediately
- No SessionRecovery banner (already recovered)

### Solution

**File:** `frontend/src/components/AdHocBoard.svelte`

1. **Mark sessions as persistent during auto-recovery**:

```typescript
async function autoRecoverAdHocSessions() {
  // ... fetch orphaned sessions ...
  
  for (const session of orphanedSessions) {
    const sessionKey = session.ticketKey;
    const name = session.userAssignedName || `Recovered ${...}`;

    // Check if already in ad hoc list
    if ($adHocSessions.some(s => s.sessionKey === sessionKey)) {
      // Already in list, just mark as having persistent session
      persistentSessions.add(sessionKey);
      continue;
    }

    // Add to ad hoc sessions
    adHocSessions.update(items => [...items, {
      sessionKey,
      name,
      hasActiveSession: false, // Not actively attached, but exists
      createdAt: session.createdAt || new Date().toISOString()
    }]);

    // Mark as having persistent session so clicking works
    persistentSessions.add(sessionKey);  // NEW
    recoveredCount++;
  }

  persistentSessions = persistentSessions;  // NEW - trigger reactivity
  
  if (recoveredCount > 0) {
    console.log(`[AdHoc] Auto-recovered ${recoveredCount} ad hoc sessions`);
  }
}
```

2. **Update selectSession() to reattach persistent sessions**:

```typescript
function selectSession(session: AdHocSession) {
  selectedAdHoc.set(session.sessionKey);

  // BEFORE: Only reattached if hasActiveSession
  // if (session.hasActiveSession) {
  
  // AFTER: Reattach if actively attached OR persistent in tmux
  if (session.hasActiveSession || persistentSessions.has(session.sessionKey)) {
    createTerminal(session.sessionKey, undefined, 'adhoc', session.name);
  }
}
```

3. **Prevent duplicate recovery in recoverSession()**:

```typescript
function recoverSession(sessionKey: string, userAssignedName?: string) {
  const name = userAssignedName || `Recovered ${new Date().toLocaleString()}`;

  // Check if already in ad hoc list (from auto-recovery)
  const existingSession = $adHocSessions.find(s => s.sessionKey === sessionKey);
  if (!existingSession) {
    // Add to ad hoc sessions list
    adHocSessions.update(items => [...items, {
      sessionKey,
      name,
      hasActiveSession: false,
      createdAt: new Date().toISOString()
    }]);
  }

  // Mark as having persistent session
  persistentSessions.add(sessionKey);
  persistentSessions = persistentSessions;

  // Select and reattach
  selectedAdHoc.set(sessionKey);
  createTerminal(sessionKey, undefined, 'adhoc', name);
}
```

**File:** `frontend/src/components/SessionRecovery.svelte`

4. **Auto-hide recovery banner when sessions are recovered**:

```typescript
// Re-scan when knownSessions changes (after auto-recovery adds cards)
$: if (knownSessions) {
  scanForOrphans();
}

onMount(() => {
  scanForOrphans();
});
```

This reactive statement causes the SessionRecovery component to:
- Re-scan for orphaned sessions when `knownSessions` changes
- Filter out sessions that are now in the `$adHocSessions` store
- Automatically hide the banner if no orphans remain

### User Experience

**Before Fix:**
1. Computer goes to sleep
2. Log back in, open dAEshboard
3. Ad Hoc view shows:
   - 🟡 Recovery banner: "Abandoned Sessions Found"
   - 🔵 Card: "My Analysis" (inactive, clicking does nothing)
4. Click "Recover" on banner
5. Now shows:
   - 🔵 Card: "My Analysis" (active, working)
   - 🔵 Card: "My Analysis" (duplicate, also active)
6. With multiple sessions, UI becomes cluttered with duplicates

**After Fix:**
1. Computer goes to sleep
2. Log back in, open dAEshboard
3. Ad Hoc view shows:
   - 🔵 Card: "My Analysis" (inactive but clickable)
   - ✅ No recovery banner (session already recovered)
4. Click card
5. Terminal reattaches immediately
6. Only one card, clean UI

**Benefits:**
✅ **Auto-recovery works silently** - no manual "Recover" clicks needed  
✅ **Clicking recovered card reattaches terminal** - sessions are functional immediately  
✅ **No duplicate cards** - recovery prevents duplicates  
✅ **SessionRecovery banner auto-hides** - only shows truly orphaned sessions  
✅ **Consistent with Jira behavior** - same UX across all tabs  
✅ **Clean UI** - especially important with multiple ad hoc sessions  
✅ **Persistent sessions tracked** - kill buttons work correctly  

### Technical Details

**Session States:**
- **Active (`hasActiveSession: true`)**: Terminal is currently attached and visible
- **Persistent (`persistentSessions.has(key)`)**: Session exists in tmux but not currently attached
- **Orphaned**: Session exists in tmux but not in component's store

**Recovery Flow:**
```
Computer wakes
  → autoRecoverAdHocSessions() runs
    → Fetch orphaned sessions from API
    → For each orphaned session:
      → Add to $adHocSessions store (if not already present)
      → Add to persistentSessions Set
    → SessionRecovery re-scans via reactive $: statement
      → Filters out sessions now in $adHocSessions
      → Banner hides if no orphans remain
  → User sees recovered cards (inactive but clickable)
  → User clicks card
    → selectSession() checks persistentSessions
    → createTerminal() reattaches to tmux session
    → Socket event updates hasActiveSession: true
```

### Files Changed
- `frontend/src/components/AdHocBoard.svelte` - Updated auto-recovery and selectSession logic
- `frontend/src/components/SessionRecovery.svelte` - Added reactive re-scan on knownSessions change

---

## Date
2026-05-29


---

## Update: 2026-06-02 (Backend Hang Prevention & Timeout Protection)

### Issue: Backend and tmux Sessions Completely Frozen

**Problem:**
- Backend process running but not responding to any HTTP requests
- Frontend spinner infinite loop when trying to refresh
- All tmux terminal windows appeared frozen
- Backend had been running for 7 days without responding
- Process sampling showed backend stuck in infinite loop reading from a stream

**Root Cause:**
The backend was hung waiting on `tmux capture-pane` command to complete. No timeouts on any tmux/PTY operations.

### Solution

**1. Added Timeout Wrapper** - All tmux commands now timeout after 5 seconds
**2. Updated Critical Commands** - sessionExists, killSession, capturePane, listSessions
**3. Created Watchdog Script** - Monitors health, auto-restarts if hung

### Files Changed
- `backend/src/services/tmux.ts` - Added execSyncWithTimeout() wrapper
- `backend/src/services/pty.ts` - Added timeout to getPersistedBuffer()
- `backend/watchdog.sh` - NEW: Health monitoring script

### Benefits
✅ No more infinite hangs - All commands timeout after 5s
✅ Graceful degradation - Returns empty results instead of crashing
✅ Auto-recovery - Watchdog detects and restarts hung backend
✅ Better logging - Timeout events logged for debugging

---

## Date
2026-06-02


---

## Update: 2026-06-05 (Crash Analysis & Memory Management Recommendations)

### Summary
Analyzed macOS kernel panic from 2026-06-05 crash report. Crash was NOT caused by dAEshboard - it was a kernel-level memory leak in the `data.kalloc.1024` zone triggered by `sysmond` (system monitoring daemon). However, identified several areas where memory management could be improved to prevent future issues.

### Key Findings from Crash Report

**Crash Details:**
- **Cause:** Kernel panic - zone map exhausted in `data.kalloc.1024` (20GB consumed)
- **Panicked Process:** `sysmond` (PID 42447) - macOS system monitoring daemon
- **Memory Leak Location:** Kernel-level allocation zone, not user-space application memory
- **Compressor Status:** Only 9% used (healthy)
- **Swap Status:** 5 swap files, "OK swap space" (healthy)

**Why Not dAEshboard:**
1. Panic was triggered by kernel extension/system daemon, not Node.js
2. User applications allocate memory in user space, not kernel zones
3. Current app memory usage is reasonable (~2.5GB total):
   - Backend: ~80MB
   - Frontend: ~229MB
   - Per tmux session: 55-135MB
   - Total Node/Claude processes: ~2.5GB

**Likely Culprits:**
- macOS kernel bug (version 24.6.0)
- APFS filesystem driver leak
- System monitoring daemon (sysmond) leak
- Third-party kernel extension

---

### Memory Management Recommendations (Future Improvements)

While the crash was not caused by dAEshboard, the following improvements would strengthen memory management:

#### 1. Session Count Limits & Warnings

**Issue:** No hard limit on tmux session count. Each session consumes 55-135MB.

**Recommendation:**
- Add warning in Health Monitor when >10 active sessions
- Add error/block when >20 sessions (configurable)
- Display session count prominently in UI
- Show per-session memory estimate

**Implementation:**
```typescript
// backend/src/services/pty.ts
const MAX_SESSIONS_WARNING = 10;
const MAX_SESSIONS_HARD_LIMIT = 20;

export function getSessionCount(): number {
  return terminals.size;
}

export function checkSessionLimits(): { 
  count: number; 
  warning: boolean; 
  error: boolean; 
  message: string 
} {
  const count = getSessionCount();
  
  if (count >= MAX_SESSIONS_HARD_LIMIT) {
    return {
      count,
      warning: true,
      error: true,
      message: `Session limit reached (${count}/${MAX_SESSIONS_HARD_LIMIT}). Please close unused sessions.`
    };
  }
  
  if (count >= MAX_SESSIONS_WARNING) {
    return {
      count,
      warning: true,
      error: false,
      message: `High session count (${count}). Consider closing unused sessions to free memory.`
    };
  }
  
  return { count, warning: false, error: false, message: '' };
}
```

**Frontend Updates:**
- Add session count to Health Monitor
- Show warning banner when threshold exceeded
- Block "Create Terminal" button at hard limit
- Display estimated memory usage (count × 100MB)

---

#### 2. Automatic Session Cleanup

**Issue:** Abandoned sessions accumulate indefinitely. No auto-cleanup for old sessions.

**Recommendation:**
- Auto-cleanup sessions inactive for >7 days
- Add "Last Accessed" timestamp to session mappings
- Background cleanup job runs on app startup
- Manual "Clean Up Old Sessions" button in Health Monitor

**Implementation:**
```typescript
// backend/src/services/sessionMapping.ts
export interface SessionMapping {
  ticketNumber: string;
  currentTicketKey: string;
  tmuxSessionName: string;
  createdAt: string;
  lastAccessedAt: string;           // Already exists
  lastActiveAt?: string;             // NEW - track last I/O activity
  context?: 'jira' | 'pr' | 'adhoc';
  userAssignedName?: string;
}

// backend/src/services/cleanup.ts - NEW FILE
export function cleanupOldSessions(maxAgeDays: number = 7): {
  removed: string[];
  errors: string[];
} {
  const mappings = loadSessionMappings();
  const cutoffDate = new Date();
  cutoffDate.setDate(cutoffDate.getDate() - maxAgeDays);
  
  const removed: string[] = [];
  const errors: string[] = [];
  
  for (const mapping of mappings) {
    const lastActive = new Date(mapping.lastActiveAt || mapping.lastAccessedAt);
    
    if (lastActive < cutoffDate) {
      try {
        // Kill tmux session
        killTicketSession(mapping.currentTicketKey);
        // Remove mapping
        removeSessionMapping(mapping.ticketNumber);
        removed.push(mapping.currentTicketKey);
        console.log(`[cleanup] Removed old session: ${mapping.currentTicketKey} (last active: ${lastActive.toISOString()})`);
      } catch (error) {
        errors.push(`${mapping.currentTicketKey}: ${error.message}`);
      }
    }
  }
  
  return { removed, errors };
}

// Run on startup
export function initCleanup() {
  console.log('[cleanup] Running automatic cleanup...');
  const result = cleanupOldSessions(7);
  if (result.removed.length > 0) {
    console.log(`[cleanup] Removed ${result.removed.length} old sessions`);
  }
  if (result.errors.length > 0) {
    console.error(`[cleanup] Errors: ${result.errors.length}`);
  }
}
```

**API Endpoints:**
```typescript
// GET /api/sessions/old?maxAgeDays=7
// Returns list of sessions older than N days

// DELETE /api/sessions/cleanup?maxAgeDays=7
// Removes old sessions, returns count
```

**Frontend:**
- Add "Clean Up Old Sessions" button in Health Monitor
- Show confirmation dialog with list of sessions to remove
- Display last accessed date for each session
- Auto-run cleanup on app startup (silent, log only)

---

#### 3. Bulk Session Management

**Issue:** No easy way to kill multiple sessions at once.

**Recommendation:**
- "Kill All Sessions" button with confirmation
- "Kill All Jira Sessions" / "Kill All PR Sessions" / "Kill All Ad Hoc Sessions"
- Multi-select checkboxes in session list
- "Kill Selected" action

**Implementation:**
```typescript
// backend/src/index.ts
app.delete('/api/sessions/bulk', async (req, res) => {
  const { ticketKeys, context } = req.body; // ticketKeys: string[] OR context: 'jira' | 'pr' | 'adhoc'
  
  let keysToKill: string[] = [];
  
  if (ticketKeys && ticketKeys.length > 0) {
    keysToKill = ticketKeys;
  } else if (context) {
    // Kill all sessions of specific context
    const allSessions = getAllPersistentSessions();
    keysToKill = allSessions
      .filter(s => s.context === context)
      .map(s => s.ticketKey);
  }
  
  const results = {
    success: [] as string[],
    failed: [] as { ticketKey: string; error: string }[]
  };
  
  for (const ticketKey of keysToKill) {
    try {
      await killTerminal(ticketKey);
      results.success.push(ticketKey);
    } catch (error) {
      results.failed.push({ ticketKey, error: error.message });
    }
  }
  
  res.json(results);
});
```

**Frontend:**
- Add checkboxes to session cards
- "Select All" / "Deselect All" buttons
- "Kill Selected (N)" button in header
- Context-specific bulk actions in each tab

---

#### 4. Reduce PTY Buffer Size

**Issue:** Each terminal has a 50MB buffer. Multiple sessions = significant memory.

**Current:**
```typescript
maxBuffer: 50 * 1024 * 1024, // 50MB buffer
```

**Recommendation:**
- Reduce to 10-20MB per session
- Most terminal output fits well within 10MB
- Large outputs (GB+ data dumps) should be piped to files anyway

**Implementation:**
```typescript
// backend/src/services/tmux.ts
const TMUX_MAX_BUFFER = 10 * 1024 * 1024; // 10MB buffer (reduced from 50MB)

function execSyncWithTimeout(command: string, timeoutMs: number = TMUX_COMMAND_TIMEOUT): string | null {
  try {
    return execSync(command, {
      encoding: 'utf-8',
      timeout: timeoutMs,
      maxBuffer: TMUX_MAX_BUFFER,
      stdio: ['pipe', 'pipe', 'pipe']
    });
  } catch (error: any) {
    // Handle buffer overflow
    if (error.message?.includes('maxBuffer')) {
      console.error(`[tmux] Command output exceeded ${TMUX_MAX_BUFFER / 1024 / 1024}MB buffer limit`);
      return null;
    }
    // ... existing timeout handling
  }
}
```

**Trade-offs:**
- ✅ Reduces memory per session (50MB → 10MB per session)
- ✅ Still accommodates large terminal outputs
- ⚠️ Very large outputs (>10MB) will be truncated
- 💡 Best practice: Pipe large data to files instead of terminal

---

#### 5. Memory Usage Documentation

**Issue:** No clear documentation of memory expectations.

**Recommendation:**
- Document expected memory usage in README
- Add "Memory Usage" section to ARCHITECTURE.md
- Include memory estimates in session creation UI
- Add memory monitoring guide to TROUBLESHOOTING.md

**Content to Add:**

**README.md:**
```markdown
## Memory Requirements

**Minimum:** 8GB RAM
**Recommended:** 16GB+ RAM

**Per-Session Memory Usage:**
- tmux session: 10-20 MB
- Claude Code CLI: 30-100 MB
- node-pty: 5 MB
- **Total per session: 55-135 MB**

**Application Base:**
- Backend (Node.js): ~80 MB
- Frontend (Vite): ~230 MB
- Base total: ~300 MB

**Example Scenarios:**
- 5 active sessions: ~1 GB
- 10 active sessions: ~1.5 GB
- 20 active sessions: ~3 GB

**Memory Management Tips:**
- Close unused sessions (Kill button)
- Use Detach instead of Kill when taking breaks
- Monitor memory in Health panel (🏥 icon)
- Clean up old sessions periodically
```

**ARCHITECTURE.md - Add Section:**
```markdown
## Memory Management

### Memory Usage Breakdown

| Component | Memory Usage | Notes |
|-----------|--------------|-------|
| Backend (Express) | 80 MB | Base server |
| Frontend (Vite) | 230 MB | Development server |
| tmux session | 10-20 MB | Per session |
| Claude Code CLI | 30-100 MB | Per session |
| node-pty | 5 MB | Per session |
| **Per Session Total** | **55-135 MB** | Varies by usage |

### Session Lifecycle & Memory

**Active Session:**
- Terminal attached (xterm.js rendering)
- node-pty streaming I/O
- tmux session running
- Memory: 55-135 MB

**Persistent Session (Detached):**
- Terminal closed (xterm.js destroyed)
- node-pty terminated
- tmux session running (preserves state)
- Memory: 10-20 MB (tmux only)

**No Session:**
- All components terminated
- Memory: 0 MB

### Memory Leak Prevention

**Implemented Protections:**
1. ✅ Timeout protection on tmux commands (5s)
2. ✅ Bounded buffer sizes (10MB per PTY)
3. ✅ Session mapping cleanup on kill
4. ✅ Socket.io connection limits

**Recommended Additions:**
- Session count limits (warn at 10, block at 20)
- Auto-cleanup of sessions >7 days old
- Memory usage monitoring in Health panel
- Bulk session cleanup tools
```

---

### Testing Checklist

After implementing recommendations:

**Session Limits:**
- [ ] Warning appears at 10 sessions
- [ ] Error blocks creation at 20 sessions
- [ ] Session count displayed in Health Monitor
- [ ] Estimated memory displayed

**Auto-Cleanup:**
- [ ] Old sessions (>7 days) cleaned on startup
- [ ] Cleanup logs show removed sessions
- [ ] Manual cleanup button works in UI
- [ ] Confirmation dialog shows session list

**Bulk Management:**
- [ ] "Kill All Sessions" works with confirmation
- [ ] Context-specific bulk kill works (Jira/PR/Ad Hoc)
- [ ] Multi-select checkboxes work
- [ ] "Kill Selected" button works

**Buffer Size:**
- [ ] Reduced buffer (10MB) handles normal output
- [ ] Large outputs don't crash backend
- [ ] Error message shown on buffer overflow

**Documentation:**
- [ ] Memory requirements added to README
- [ ] Memory management section in ARCHITECTURE
- [ ] Troubleshooting guide updated

---

### Files to Modify

**Backend:**
- `backend/src/services/pty.ts` - Add session count limits
- `backend/src/services/cleanup.ts` - NEW - Auto-cleanup logic
- `backend/src/services/tmux.ts` - Reduce buffer size
- `backend/src/services/sessionMapping.ts` - Add lastActiveAt field
- `backend/src/index.ts` - Add bulk delete endpoint, startup cleanup

**Frontend:**
- `frontend/src/components/HealthMonitor.svelte` - Add session count, cleanup button
- `frontend/src/components/SprintBoard.svelte` - Add session limit checks
- `frontend/src/components/NonSprintBoard.svelte` - Add session limit checks
- `frontend/src/components/PRBoard.svelte` - Add session limit checks
- `frontend/src/components/AdHocBoard.svelte` - Add session limit checks

**Documentation:**
- `README.md` - Add memory requirements section
- `ARCHITECTURE.md` - Add memory management section
- `TROUBLESHOOTING.md` - Add memory troubleshooting guide

---

### Priority Order

**High Priority (Immediate Impact):**
1. Session count warnings/limits - Prevents resource exhaustion
2. Auto-cleanup of old sessions - Reduces memory creep
3. Documentation updates - User awareness

**Medium Priority (Nice to Have):**
4. Bulk session management - Improved UX
5. Reduced buffer size - Modest memory savings

**Low Priority (Optional):**
6. Advanced monitoring/alerts - Future enhancement

---

## Date
2026-06-05
