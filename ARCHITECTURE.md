# Architecture Deep Dive

Technical reference for understanding dAEshboard's system design and implementation details.

---

## Table of Contents

- [System Overview](#system-overview)
- [Data Flow](#data-flow)
- [Session Management](#session-management)
- [Terminal Streaming](#terminal-streaming)
- [WebSocket Communication](#websocket-communication)
- [Cost Tracking System](#cost-tracking-system)
- [PR Status Detection](#pr-status-detection)
- [Filter Management](#filter-management)
- [Session Recovery](#session-recovery)
- [Security Considerations](#security-considerations)
- [Performance Optimization](#performance-optimization)
- [Known Limitations](#known-limitations)

---

## System Overview

### Component Architecture

```
┌────────────────────────────────────────────────────────────────┐
│                         Browser (Frontend)                      │
├────────────────────────────────────────────────────────────────┤
│                                                                 │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐         │
│  │ SprintBoard  │  │NonSprintBoard│  │   PRBoard    │         │
│  │  (Svelte)    │  │  (Svelte)    │  │  (Svelte)    │         │
│  └──────┬───────┘  └──────┬───────┘  └──────┬───────┘         │
│         │                  │                  │                 │
│         └──────────────────┴──────────────────┘                │
│                            │                                    │
│                   ┌────────▼────────┐                          │
│                   │  AdHocBoard     │                          │
│                   │   (Svelte)      │                          │
│                   └────────┬────────┘                          │
│         │                  │                  │                 │
│         └──────────────────┴──────────────────┘                │
│                            │                                    │
│                   ┌────────▼────────┐                          │
│                   │  Terminal.svelte │                          │
│                   │   (xterm.js)     │                          │
│                   └────────┬────────┘                          │
│                            │                                    │
│  ┌─────────────────────────┴─────────────────────────┐        │
│  │            Svelte Stores (State)                   │        │
│  │  tickets | prs | adhoc | costs | sprints          │        │
│  └─────────────────────────┬─────────────────────────┘        │
│                             │                                   │
│                    ┌────────▼────────┐                         │
│                    │   Socket.io     │                         │
│                    │     Client      │                         │
│                    └────────┬────────┘                         │
└─────────────────────────────┼──────────────────────────────────┘
                              │
                    WebSocket │ + HTTP REST
                              │
┌─────────────────────────────┼──────────────────────────────────┐
│                    Backend (Node.js + Express)                  │
├─────────────────────────────┴──────────────────────────────────┤
│                                                                 │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐         │
│  │   index.ts   │  │ Socket.io    │  │   Services   │         │
│  │ (HTTP Server)│◄─┤   Server     │◄─┤              │         │
│  └──────┬───────┘  └──────────────┘  │  • pty.ts    │         │
│         │                             │  • github.ts │         │
│         │                             │  • costs.ts  │         │
│         │                             │  • jira.ts   │         │
│         │                             │  • jiraUser.ts│         │
│         │                             │  • settings.ts│         │
│         │                             └──────┬───────┘         │
│         │                                    │                 │
└─────────┼────────────────────────────────────┼─────────────────┘
          │                                    │
          ▼                                    ▼
    ┌──────────┐                    ┌──────────────────┐
    │  tmux    │                    │  External CLIs   │
    │ sessions │                    │                  │
    │          │                    │  • jira          │
    │ daesh-*  │                    │  • gh            │
    └──────────┘                    │  • aws           │
                                    │  • snow          │
                                    └──────────────────┘
```

### Technology Layers

| Layer | Technologies | Purpose |
|-------|--------------|---------|
| **Presentation** | Svelte, xterm.js, Tailwind CSS | UI rendering |
| **State Management** | Svelte stores, localStorage | Client state |
| **Communication** | Socket.io, HTTP REST | Real-time & request/response |
| **Application** | Express, TypeScript | Business logic |
| **Process Management** | node-pty, child_process | Terminal & CLI execution |
| **Persistence** | tmux, JSON files, localStorage | Session & state persistence |
| **External APIs** | Jira CLI, GitHub CLI, AWS CLI | Data sources |

---

## Data Flow

### User Creates Session (Jira Ticket Example)

```
1. User clicks ticket card
   │
   └─► Frontend: SprintBoard.svelte
       │
       ├─► Check if session exists in activeSessions Set
       │   ├─ Yes → Scroll to existing terminal
       │   └─ No → Continue...
       │
       └─► Socket.emit('terminal:create', { ticketKey, context: 'jira' })
           │
           └─► Backend: Socket.io handler
               │
               └─► Call createTerminal(ticketKey, ...)
                   │
                   ├─► Check tmux: has-session?
                   │   ├─ Yes → Attach to existing
                   │   └─ No → Create new
                   │
                   ├─► Create session mapping (JSON file)
                   │
                   ├─► Spawn node-pty with tmux
                   │
                   ├─► Launch Claude Code CLI
                   │
                   └─► Return terminal metadata
                       │
                       └─► Socket.emit('terminal:created', { ticketKey })
                           │
                           └─► Frontend: Terminal.svelte
                               │
                               ├─► Initialize xterm.js
                               │
                               ├─► Connect socket listeners
                               │
                               └─► Render terminal UI
```

### Terminal I/O Flow

```
User types in terminal
   │
   └─► xterm.js: terminal.onData()
       │
       └─► Socket.emit('terminal:input', { ticketKey, data })
           │
           └─► Backend: Socket handler
               │
               └─► writeToTerminal(ticketKey, data)
                   │
                   └─► node-pty: ptyProcess.write(data)
                       │
                       └─► tmux session receives input
                           │
                           └─► Claude Code processes command
                               │
                               └─► Output generated
                                   │
                                   └─► node-pty: ptyProcess.onData()
                                       │
                                       └─► Socket.emit('terminal:data', { ticketKey, data })
                                           │
                                           └─► Frontend: Terminal.svelte
                                               │
                                               └─► xterm.js: terminal.write(data)
                                                   │
                                                   └─► User sees output
```

### API Request Flow (Get Sprint Tickets)

```
User selects sprint
   │
   └─► Frontend: selectSprint(sprint)
       │
       └─► fetch('/api/tickets/:sprintId?projectKey=BUSI')
           │
           └─► Backend: Express handler
               │
               ├─► Call getTicketsForSprint(sprintId, email, projectKey)
               │   │
               │   └─► Execute: jira sprint list <sprintId> --plain -a <email> --project <projectKey>
               │       │
               │       └─► Parse CLI output to JSON
               │
               └─► Return TicketData[]
                   │
                   └─► Frontend: Update tickets store
                       │
                       └─► SprintBoard.svelte re-renders
```

### API Request Flow (Get Non-Sprint Tickets)

```
User opens Non-Sprint tab
   │
   └─► Frontend: loadNonSprintTickets()
       │
       ├─► Load user from settings
       │   │
       │   └─► fetch('/api/settings')
       │       │
       │       └─► Get user.email
       │
       ├─► Fetch auto-discovered tickets
       │   │
       │   └─► fetch('/api/tickets/non-sprint/:email')
       │       │
       │       └─► Backend: getOnCallTickets(email)
       │           │
       │           ├─► Execute: jira issue list --plain -a<email> -s "In Progress,Open,To Do"
       │           │   │
       │           │   └─► Get all open tickets for user
       │           │
       │           └─► Filter: Remove BUSI, DATA, DATAN projects
       │               │
       │               └─► Return filtered tickets
       │
       ├─► Load manual ticket keys from localStorage
       │   │
       │   └─► Get 'daeshboard:manualTickets' array
       │
       ├─► Fetch each manual ticket
       │   │
       │   └─► For each key: fetch('/api/tickets/:ticketKey')
       │       │
       │       └─► Execute: jira issue view <key> --raw
       │           │
       │           └─► Parse JSON response
       │
       └─► Merge auto + manual tickets
           │
           └─► Remove duplicates by key
               │
               └─► NonSprintBoard.svelte renders
```

### Manual Ticket Add Flow

```
User enters ticket key or URL
   │
   └─► Frontend: handleAddManual()
       │
       ├─► Extract ticket key from input
       │   │
       │   ├─ "AS2-360" → AS2-360
       │   ├─ "https://anaconda.atlassian.net/browse/AS2-360" → AS2-360
       │   └─ "as2-360" → AS2-360 (uppercase)
       │
       ├─► Check if already in list (prevent duplicates)
       │
       ├─► Validate ticket exists
       │   │
       │   └─► fetch('/api/tickets/AS2-360')
       │       │
       │       ├─ 200 OK → Ticket exists
       │       ├─ 404 → Show error: "Ticket not found"
       │       └─ 5xx → Show error: "Failed to fetch"
       │
       ├─► Add to localStorage
       │   │
       │   └─► Update 'daeshboard:manualTickets' array
       │       │
       │       └─► Persist: ['AS2-360', 'INFRA-123', ...]
       │
       └─► Reload all tickets
           │
           └─► Manual ticket appears with "Manual" badge
```

---

## Session Management

### Session Lifecycle State Machine

```
         ┌──────────┐
         │   NONE   │  (No session exists)
         └────┬─────┘
              │ create()
              ▼
         ┌──────────┐
    ┌───►│  ACTIVE  │  (Terminal open, tmux attached)
    │    └────┬─────┘
    │         │ detach()
    │         ▼
    │    ┌──────────┐
    │    │PERSISTENT│  (Terminal closed, tmux running)
    │    └────┬─────┘
    │         │ attach()
    └─────────┘
         │
         │ kill()
         ▼
    ┌──────────┐
    │   NONE   │
    └──────────┘
    
    Alternative path (system sleep):
    
    ACTIVE ──sleep──► ABANDONED ──recover()──► PERSISTENT
```

### Session Key Format

**Pattern:** `daesh-<type>-<identifier>`

**Examples:**

| Type | Key | tmux Session Name |
|------|-----|-------------------|
| Jira | `daesh-BUSI-1234` | `daesh-BUSI-1234` |
| PR | `daesh-owner-repo-123` | `daesh-owner-repo-123` |
| Ad Hoc | `daesh-adhoc-1779300725823` | `daesh-adhoc-1779300725823` |

**Why prefix?**
- Namespace all dAEshboard sessions
- Distinguish from user's manual tmux sessions
- Easy filtering: `tmux ls | grep daesh-`

### Session Mapping Storage

**File:** `backend/sessionMappings.json`

**Structure:**

```json
[
  {
    "ticketNumber": "BUSI-1234",
    "currentTicketKey": "daesh-BUSI-1234",
    "tmuxSessionName": "daesh-BUSI-1234",
    "createdAt": "2026-05-22T10:30:00.000Z",
    "lastAccessedAt": "2026-05-22T14:45:00.000Z",
    "context": "jira"
  },
  {
    "ticketNumber": "adhoc-1779300725823",
    "currentTicketKey": "daesh-adhoc-1779300725823",
    "tmuxSessionName": "daesh-adhoc-1779300725823",
    "createdAt": "2026-05-22T11:00:00.000Z",
    "lastAccessedAt": "2026-05-22T11:30:00.000Z",
    "context": "adhoc",
    "userAssignedName": "Explore dbt incremental models"
  }
]
```

**Operations:**

| Operation | File I/O | Performance |
|-----------|----------|-------------|
| Read all | Read entire file | O(n) |
| Find one | Read + filter | O(n) |
| Create/Update | Read + modify + write | O(n) |
| Delete | Read + filter + write | O(n) |

**Performance Note:**
- Small file (<100 sessions typically)
- Synchronous I/O acceptable
- Future: Consider SQLite for >1000 sessions

### tmux Integration

**Why tmux?**
1. **Persistence:** Sessions survive app restarts
2. **Detach/Attach:** Switch sessions without losing state
3. **Buffer:** Full terminal history preserved
4. **Multi-process:** Each session isolated
5. **Platform Support:** Unix-like systems (macOS, Linux)

**tmux Commands Used:**

```bash
# Check if session exists
tmux has-session -t <session-name> 2>/dev/null
# Exit code: 0 = exists, 1 = doesn't exist

# Create new detached session
tmux new-session -d -s <session-name> -c <working-dir>

# Attach to session (via node-pty, not direct attach)
# Instead, we use tmux attach-session in pty command

# List all sessions
tmux list-sessions -F "#{session_name}"

# Capture session buffer
tmux capture-pane -t <session-name> -p

# Kill session
tmux kill-session -t <session-name>

# Kill all sessions
tmux kill-server
```

**Session Attach Strategy:**

```typescript
// Option 1: Direct attach (NOT USED - loses control)
const command = `tmux attach-session -t ${sessionName}`;

// Option 2: Launch shell inside session (USED)
const command = `tmux new-session -A -s ${sessionName} -c ${workingDir}`;
// -A: Attach if exists, create if not
```

**Why Option 2?**
- Maintains control via node-pty
- Can send input programmatically
- Can capture output stream
- Can resize terminal

---

## Terminal Streaming

### node-pty Architecture

```
┌──────────────┐
│   Backend    │
│  (Node.js)   │
└──────┬───────┘
       │
       │ spawn()
       ▼
┌──────────────┐
│  node-pty    │
│   Process    │
└──────┬───────┘
       │
       │ ptyProcess.write()
       │ ptyProcess.onData()
       ▼
┌──────────────┐
│  Pseudo-TTY  │
│   (pty)      │
└──────┬───────┘
       │
       │ reads/writes
       ▼
┌──────────────┐
│     tmux     │
│   session    │
└──────┬───────┘
       │
       │ shell commands
       ▼
┌──────────────┐
│ Claude Code  │
│     CLI      │
└──────────────┘
```

**Key Concepts:**

**Pseudo-Terminal (PTY):**
- Emulates a terminal device
- Programs see it as a real terminal (enables colors, prompts, etc.)
- Bidirectional I/O stream

**node-pty:**
- Node.js wrapper around PTY
- Cross-platform (Unix and Windows)
- Provides programmatic access to terminal

**Implementation:**

```typescript
import * as pty from 'node-pty';

const ptyProcess = pty.spawn(shell, args, {
  name: 'xterm-256color',
  cols: 80,
  rows: 30,
  cwd: workingDir,
  env: process.env
});

// Output stream
ptyProcess.onData((data: string) => {
  // Send to frontend via Socket.io
  io.emit('terminal:data', { ticketKey, data });
});

// Input stream
function writeToTerminal(data: string) {
  ptyProcess.write(data);
}

// Resize
function resizeTerminal(cols: number, rows: number) {
  ptyProcess.resize(cols, rows);
}

// Exit
ptyProcess.onExit(({ exitCode }) => {
  io.emit('terminal:exit', { ticketKey, code: exitCode });
});
```

### xterm.js Integration

**Frontend Terminal Rendering:**

```typescript
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';

// Initialize
const terminal = new Terminal({
  cursorBlink: true,
  fontSize: 14,
  fontFamily: 'Menlo, Monaco, "Courier New", monospace',
  theme: {
    background: '#1a1a1a',
    foreground: '#d4d4d4',
    cursor: '#ffffff',
    selection: '#4a4a4a'
  },
  allowProposedApi: true
});

// Fit to container
const fitAddon = new FitAddon();
terminal.loadAddon(fitAddon);
terminal.open(containerElement);
fitAddon.fit();

// User input → backend
terminal.onData((data: string) => {
  socket.emit('terminal:input', { ticketKey, data });
});

// Backend output → terminal
socket.on('terminal:data', ({ ticketKey, data }) => {
  terminal.write(data);
});

// Resize on container change
new ResizeObserver(() => {
  fitAddon.fit();
  const { cols, rows } = terminal;
  socket.emit('terminal:resize', { ticketKey, cols, rows });
}).observe(containerElement);
```

**ANSI Escape Sequences:**

xterm.js interprets ANSI codes for:
- Colors (foreground/background)
- Text formatting (bold, italic, underline)
- Cursor positioning
- Screen clearing
- etc.

**Example:**
```bash
# Claude outputs:
\x1b[32mSuccess!\x1b[0m  # Green "Success!"
\x1b[1mBold text\x1b[0m  # Bold text
```

---

## WebSocket Communication

### Socket.io Event Flow

**Connection:**

```typescript
// Frontend
import { io } from 'socket.io-client';
const socket = io('http://localhost:3001');

// Backend
import { Server } from 'socket.io';
const io = new Server(server, {
  cors: { origin: 'http://localhost:5173' }
});

io.on('connection', (socket) => {
  console.log('Client connected:', socket.id);
  
  // Register event handlers
  socket.on('terminal:create', handleCreate);
  socket.on('terminal:input', handleInput);
  // ...
});
```

**Event Patterns:**

| Pattern | Example | Use Case |
|---------|---------|----------|
| **Request-Response** | `terminal:create` → `terminal:created` | Session creation |
| **Stream** | `terminal:input` → `terminal:data` (continuous) | Terminal I/O |
| **Broadcast** | `session:changed` (to all clients) | Session state updates |
| **Targeted** | `terminal:data` (to specific client) | Private terminal output |

**Event Namespace:**

```
terminal:*    - Terminal operations
session:*     - Session management
health:*      - Health monitoring (future)
```

### Reliability & Error Handling

**Connection Loss:**

```typescript
// Frontend: Auto-reconnect
socket.on('disconnect', () => {
  console.log('[Socket] Disconnected');
  // Socket.io auto-reconnects by default
});

socket.on('connect', () => {
  console.log('[Socket] Reconnected');
  // Reattach terminals
  activeSessions.forEach(ticketKey => {
    socket.emit('terminal:create', { ticketKey });
  });
});
```

**Message Ordering:**
- Socket.io guarantees message order per connection
- Uses TCP (ordered, reliable)

**Backpressure:**
- Terminal output can be fast (MB/s)
- xterm.js has internal buffer
- Socket.io handles buffering automatically

**Error Events:**

```typescript
// Backend
socket.on('error', (error) => {
  console.error('[Socket] Error:', error);
});

// Frontend
socket.on('connect_error', (error) => {
  console.error('[Socket] Connection error:', error);
});
```

---

## Cost Tracking System

### AWS CloudWatch Integration

**Architecture:**

```
Claude API Request
   │
   └─► AWS Bedrock
       │
       └─► Logs to CloudWatch
           │
           Log Group: /aws/bedrock/model-invocation-logs
           │
           └─► Log Entry (JSON):
               {
                 "identity": { "arn": "arn:aws:iam::123:user/bclark" },
                 "input": {
                   "inputTokenCount": 1000,
                   "cacheReadInputTokenCount": 50000,
                   "cacheWriteInputTokenCount": 10000
                 },
                 "output": {
                   "outputTokenCount": 500
                 },
                 "modelId": "us.anthropic.claude-sonnet-4-5",
                 "timestamp": "2026-05-22T10:30:00Z"
               }
```

**Query Process:**

```typescript
// 1. Start query
const startQueryResponse = await cloudWatchLogs.startQuery({
  logGroupName: '/aws/bedrock/model-invocation-logs',
  startTime: Math.floor(startDate.getTime() / 1000),
  endTime: Math.floor(endDate.getTime() / 1000),
  queryString: `
    filter identity.arn like /${identityFilter}/ 
    | stats 
        sum(coalesce(input.inputTokenCount, 0)) as inputTokens, 
        sum(coalesce(input.cacheReadInputTokenCount, 0)) as cacheReadTokens, 
        sum(coalesce(input.cacheWriteInputTokenCount, 0)) as cacheWriteTokens, 
        sum(coalesce(output.outputTokenCount, 0)) as outputTokens, 
        count(*) as requestCount
  `
}).promise();

// 2. Poll for results
let results;
while (true) {
  results = await cloudWatchLogs.getQueryResults({
    queryId: startQueryResponse.queryId
  }).promise();
  
  if (results.status === 'Complete') break;
  await new Promise(resolve => setTimeout(resolve, 1000));
}

// 3. Parse results
const data = results.results[0];
const inputTokens = parseInt(data.find(f => f.field === 'inputTokens').value);
// ...
```

**Cost Calculation:**

```typescript
function calculateEstimatedUSD(
  baseInputTokens: number,
  cacheReadTokens: number,
  cacheWriteTokens: number,
  outputTokens: number
): number {
  // Weighted average pricing across models
  const avgPricing = {
    input: 4.5,        // per 1M tokens
    output: 22.5,
    cacheRead: 0.45,   // 10% of input
    cacheWrite: 5.625  // 125% of input
  };
  
  const baseInputCost = (baseInputTokens / 1_000_000) * avgPricing.input;
  const cacheReadCost = (cacheReadTokens / 1_000_000) * avgPricing.cacheRead;
  const cacheWriteCost = (cacheWriteTokens / 1_000_000) * avgPricing.cacheWrite;
  const outputCost = (outputTokens / 1_000_000) * avgPricing.output;
  
  return baseInputCost + cacheReadCost + cacheWriteCost + outputCost;
}
```

**Cache Token Optimization:**

**Typical Distribution (Optimized):**
- Base Input: 1-2%
- Cache Reads: 85-90% ← **Most tokens (cheap!)**
- Cache Writes: 8-12%
- Output: 1-2%

**Cost Savings:**
- Cache read: 90% cheaper than base input
- Example: 1M cache reads = $0.30 (vs. $3.00 for base input)

**How to Achieve:**
1. Load documentation once
2. Ask multiple questions in same session
3. Reuse context across sessions (detach, don't kill)

---

## PR Status Detection

### GitHub CLI Integration

**Fetch PR Data:**

```bash
gh pr view 123 \
  --repo owner/repo \
  --json number,title,state,url,reviewDecision,mergedAt
```

**Output:**

```json
{
  "number": 123,
  "title": "Add new feature",
  "state": "OPEN",
  "url": "https://github.com/owner/repo/pull/123",
  "reviewDecision": "APPROVED",
  "mergedAt": null
}
```

### Status Determination Logic

**Decision Tree:**

```
PR State?
├─ MERGED
│  └─► Status: "merged" (green fill)
├─ CLOSED
│  └─► Status: "closed" (gray)
└─ OPEN
   └─ Review Decision?
      ├─ APPROVED
      │  └─► Status: "approved" (green outline)
      ├─ CHANGES_REQUESTED
      │  └─► Status: "changes_requested" (red)
      └─ null
         └─► Status: "open" (blue)
```

**Implementation:**

```typescript
export function getPRStatus(pr: PullRequest): PRStatus {
  if (pr.state === 'MERGED') {
    return 'merged';
  }
  if (pr.state === 'CLOSED') {
    return 'closed';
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

**Edge Cases:**

| Scenario | State | reviewDecision | Result |
|----------|-------|----------------|--------|
| Draft PR | OPEN | null | open |
| Approved then closed | CLOSED | APPROVED | closed (not approved) |
| Merged without approval | MERGED | null | merged |
| Changes requested then merged | MERGED | CHANGES_REQUESTED | merged |

**Rate Limiting:**
- GitHub API: 5000 requests/hour (authenticated)
- CLI uses authenticated API automatically
- Status refresh is manual (not auto-polling)

---

## Filter Management

### Reactive Filter Initialization

**Problem:**
- Filters start empty (`[]`)
- Tickets load asynchronously
- Reactive blocks must detect "first load" vs. "add new item"

**Solution:**

```typescript
// Track what we've seen before
let lastKnownStatuses: string[] = [];
let lastKnownEpics: string[] = [];

// Reactive: Initialize or update status filter
$: {
  // First load: Select all
  if (lastKnownStatuses.length === 0 && uniqueTicketStatuses.length > 0) {
    selectedTicketStatuses = [...uniqueTicketStatuses];
    lastKnownStatuses = [...uniqueTicketStatuses];
  } 
  // Subsequent: Add only new statuses
  else {
    const newStatuses = uniqueTicketStatuses.filter(
      s => !lastKnownStatuses.includes(s)
    );
    if (newStatuses.length > 0) {
      selectedTicketStatuses = [...selectedTicketStatuses, ...newStatuses];
      lastKnownStatuses = [...uniqueTicketStatuses];
    }
  }
}

// Reset on sprint change
$: if ($selectedSprint) {
  lastKnownStatuses = [];
  lastKnownEpics = [];
}
```

**Why This Works:**
1. Initial load: `lastKnownStatuses = []` → select all
2. New status appears: Only add the new one
3. Sprint change: Reset tracking → reinitialize

**Alternative Approach (Doesn't Work):**

```typescript
// ❌ BROKEN: Never initializes on first load
$: {
  const newStatuses = uniqueTicketStatuses.filter(
    s => !lastKnownStatuses.includes(s)
  );
  if (newStatuses.length > 0) {
    selectedTicketStatuses = [...selectedTicketStatuses, ...newStatuses];
    lastKnownStatuses = [...uniqueTicketStatuses];
  }
}
// When lastKnownStatuses=[], uniqueTicketStatuses=['In Progress', 'Done']
// newStatuses=['In Progress', 'Done'], but selectedTicketStatuses=[]
// Result: selectedTicketStatuses=['In Progress', 'Done'] ✓
// BUT on sprint change, lastKnownStatuses reset but condition doesn't detect "first load"
```

### Filter Logic

**Combined Filters:**

```typescript
$: filteredTickets = $tickets.filter(({ ticket }) => {
  // Status filter (OR)
  const statusMatch = selectedTicketStatuses.length === 0 
    || selectedTicketStatuses.includes(ticket.fields.status.name);
  
  // Epic filter (OR)
  const epicKey = ticket.fields.epic?.key;
  const epicMatch = selectedEpics.length === 0
    || (epicKey && selectedEpics.includes(epicKey))
    || (!epicKey && selectedEpics.includes('__no_epic__'));
  
  // Search filter (AND)
  const searchLower = searchQuery.toLowerCase();
  const searchMatch = !searchQuery 
    || ticket.key.toLowerCase().includes(searchLower)
    || ticket.fields.summary.toLowerCase().includes(searchLower)
    || ticket.fields.assignee?.displayName.toLowerCase().includes(searchLower)
    || ticket.fields.epic?.name.toLowerCase().includes(searchLower);
  
  // Combine with AND
  return statusMatch && epicMatch && searchMatch;
});
```

**Boolean Logic:**
```
Result = (Status OR ...) AND (Epic OR ...) AND (Search)
```

---

## User Configuration & Ticket Filtering

### Settings Storage

**Backend Settings File:** `~/.daeshboard/settings.json`

```json
{
  "user": {
    "email": "bclark@anaconda.com",
    "displayName": "Bryant Clark",
    "accountId": "557058:abc123..."
  },
  "workingDirectory": "/Users/bclark/GitHub/data-build"
}
```

**Frontend Cache:** localStorage `daeshboard:settings`

### User Search Flow

```
User types in Settings → UserConfig component
  │
  └─► Debounced input (300ms)
      │
      └─► GET /api/users/search?query=clark
          │
          └─► Backend: jiraUser.ts
              │
              └─► Execute: jira issue list -aclark --plain --columns ASSIGNEE
                  │
                  └─► Parse unique assignees
                      │
                      └─► Return: JiraUser[]
                          │
                          └─► Frontend: Display results
                              │
                              └─► User selects → POST /api/settings
                                  │
                                  └─► Backend: Save settings.json
                                      │
                                      └─► Emit: socket.emit('settings:updated')
                                          │
                                          └─► Frontend: SprintBoard/NonSprintBoard
                                              │
                                              └─► Reload tickets with new user filter
```

### Authentication vs. Filtering

**Important Distinction:**

| Aspect | Authentication | Filtering |
|--------|----------------|-----------|
| **What it is** | Jira/GitHub CLI credentials | Display preference |
| **Where stored** | `~/.jira/.auth.yml`, `~/.config/gh/hosts.yml` | `~/.daeshboard/settings.json` |
| **How set** | `jira auth login` (browser SSO), `gh auth login` | Settings UI in app |
| **Scope** | OS/user-level (affects all CLI commands) | App-level (affects display only) |
| **Can differ?** | Yes - view another user's tickets while authenticated as yourself | |

**Example Scenario:**
```bash
# CLI authentication (Okta SSO)
jira auth login
# Opens browser, authenticates as bclark@anaconda.com

# App configuration (display filter)
# In Settings UI, select: teammate@anaconda.com

# Result:
# - CLI queries run as bclark (has permission to view teammate's tickets)
# - App displays teammate's tickets (filter applied to query results)
```

### Multi-User Deployment Patterns

**Single-User (Personal Laptop):**
- User configured once in settings
- Persists across app restarts
- User rarely changes

**Multi-User (Shared Server):**
- Each user configures on first launch
- Settings stored per-user in home directory
- Authentication via separate CLI logins

**Team Dashboard (Read-Only View):**
- Configure to show specific user (e.g., team lead)
- Deploy on shared screen/kiosk
- No authentication needed for viewing

### Ticket Query Construction

**Sprint Tickets:**
```typescript
// backend/src/services/jira.ts
const settings = loadSettings();
const userEmail = settings.user?.email || 'bclark@anaconda.com';

await execAsync(
  `jira sprint list ${sprintId} --plain -a${userEmail} --project ${projectKey}`
);
```

**Non-Sprint Tickets:**
```typescript
// Filter OUT sprint projects
const allTickets = await execAsync(
  `jira issue list --plain -a${userEmail} -s "In Progress,Open,To Do"`
);

return allTickets.filter(ticket => 
  !['BUSI', 'DATA', 'DATAN'].includes(ticket.projectKey)
);
```

### Settings Update Propagation

**Real-Time Updates:**

```
User changes setting in UI
  │
  └─► POST /api/settings (new user)
      │
      └─► Backend: Update settings.json
          │
          └─► io.emit('settings:updated', updated)
              │
              ├─► SprintBoard: Reload current sprint tickets
              │
              └─► NonSprintBoard: Reload non-sprint tickets
```

**Socket Event Listeners:**

```typescript
// SprintBoard.svelte
socket.on('settings:updated', (updatedSettings) => {
  console.log('[SprintBoard] Settings updated, reloading tickets');
  if ($selectedSprint) {
    loadTickets($selectedSprint.id, $selectedSprint.projectKey);
  }
});

// NonSprintBoard.svelte
socket.on('settings:updated', (updatedSettings) => {
  console.log('[NonSprintBoard] Settings updated, reloading tickets');
  loadNonSprintTickets();
});
```

**Why Socket.io Instead of Polling?**
- Instant propagation (no delay)
- No unnecessary API calls
- Works across multiple browser tabs
- Scales to multiple users (future)

---

## Session Recovery

### Auto-Recovery Algorithm

**Trigger:** App load, sprint change, tickets load

**Process:**

```typescript
async function autoRecoverJiraSessions() {
  // 1. Fetch orphaned sessions from backend
  const orphaned = await fetch('/api/sessions/orphaned/jira').then(r => r.json());
  
  // 2. Get current ticket keys
  const currentTicketKeys = new Set($tickets.map(t => t.ticket.key));
  
  // 3. Filter to relevant sessions
  const relevantSessions = orphaned.filter(s => 
    currentTicketKeys.has(s.ticketKey)
  );
  
  // 4. Recover each session
  let recoveredCount = 0;
  for (const session of relevantSessions) {
    // Mark as persistent (not abandoned)
    persistentSessions.add(session.ticketKey);
    
    // Update UI
    updateTicketSession(session.ticketKey, false);
    
    // Remove from abandoned
    abandonedSessions.delete(session.ticketKey);
    
    recoveredCount++;
  }
  
  // 5. Log result
  if (recoveredCount > 0) {
    console.log(`[Jira] Auto-recovered ${recoveredCount} sessions`);
  }
}
```

**Backend: Get Orphaned Sessions**

```typescript
app.get('/api/sessions/orphaned/:context', (req, res) => {
  const { context } = req.params; // 'jira' | 'pr' | 'adhoc'
  
  // 1. Get all tmux sessions
  const allSessions = getAllPersistentSessions();
  
  // 2. Filter by context
  const contextSessions = allSessions.filter(s => 
    s.context === context || detectSessionContext(s.ticketKey) === context
  );
  
  // 3. Return metadata
  res.json(contextSessions.map(s => ({
    ticketKey: s.ticketKey,
    tmuxSession: s.tmuxSession,
    context: s.context,
    userAssignedName: s.userAssignedName,
    sessionName: s.userAssignedName || formatTicketKey(s.ticketKey)
  })));
});
```

**Why Context-Aware?**
- Jira view: Only show sessions for current sprint tickets
- PR view: Only show PR sessions
- Ad Hoc view: Only show ad hoc sessions
- Avoids clutter from irrelevant sessions

---

## Security Considerations

### Input Validation

**Terminal Input:**
- User input sent directly to tmux/shell
- No additional sanitization (by design - allows full shell access)
- Risk: User can run any command
- Mitigation: App is single-user, local only

**API Endpoints:**
- Validate ticket keys (format: `^[A-Z]+-\d+$`)
- Validate PR numbers (numeric)
- Validate date ranges (ISO format)
- Reject invalid inputs with 400 Bad Request

**WebSocket:**
- No authentication (local only)
- No message size limits (could OOM - accept risk for local app)

### Secrets Management

**Never Commit:**
- `.env` files
- AWS credentials
- Jira tokens
- GitHub tokens

**Storage:**
- Jira/GitHub: Stored by CLIs in `~/.config/`
- AWS: Stored in `~/.aws/credentials`
- Snowflake: Stored in `~/.snowflake/config.toml`

**Access Control:**
- File permissions: 600 (user read/write only)
- No sharing across users on same machine

### CORS

**Configuration:**

```typescript
const io = new Server(server, {
  cors: {
    origin: 'http://localhost:5173',
    methods: ['GET', 'POST', 'DELETE']
  }
});

app.use(cors({
  origin: 'http://localhost:5173'
}));
```

**Why Needed:**
- Frontend (5173) and backend (3001) are different origins
- Browser enforces same-origin policy
- CORS allows cross-origin requests

**Production:**
- Update origin to production URL
- Or use environment variable

---

## Performance Optimization

### Backend

**Terminal Streaming:**
- Use streams (node-pty) instead of buffering
- Minimal processing (pass-through)
- ~1ms latency

**CLI Command Execution:**
- Spawn child processes asynchronously
- Use `execAsync` for short commands (<1s)
- Use `spawn` for long commands (streaming)

**Session Mapping:**
- In-memory cache (future improvement)
- Currently reads JSON file on each access
- Acceptable for <100 sessions

### Frontend

**Component Rendering:**
- Use `{#key}` blocks for efficient re-rendering
- Avoid nested loops (flatten data)
- Debounce search input (300ms)

**State Management:**
- Use stores for shared state
- Avoid prop drilling
- Use derived stores for computed values

**Terminal Rendering:**
- xterm.js is highly optimized
- Uses canvas for rendering
- ~60 FPS smooth scrolling

**Network:**
- REST for one-time requests
- WebSocket for streaming
- No polling (uses events)

### Memory

**Per Session:**
- tmux: ~10-20 MB
- Claude: ~30-100 MB
- node-pty: ~5 MB
- xterm.js: ~10 MB
- **Total: ~55-135 MB per session**

**10 Sessions:**
- ~550-1350 MB
- Monitor with Health icon
- Kill unused sessions

---

## Known Limitations

### Platform Support

**macOS / Linux:**
- ✅ Fully supported
- tmux available

**Windows:**
- ❌ tmux not available natively
- Workaround: WSL2 (Windows Subsystem for Linux)
- Native Windows support: Future work (use ConPTY instead of tmux)

### Scalability

**Session Count:**
- Tested up to 50 sessions
- Memory usage grows linearly
- Recommend <20 active sessions

**Concurrent Users:**
- Designed for single user
- Multi-user: Needs authentication, session isolation

### Real-Time

**PR Status:**
- Not real-time (manual refresh required)
- GitHub webhooks: Future enhancement

**Cost Data:**
- CloudWatch delay: 5-10 minutes
- Not real-time usage

### CLI Dependencies

**Failure Modes:**
- Jira CLI not configured → No tickets load
- GitHub CLI not authenticated → PR status fails
- AWS CLI not configured → Cost data shows $0
- Each CLI independent (failures isolated)

---

## Future Enhancements

### Short-Term

1. **Automated Tests**
   - Unit tests for services
   - E2E tests for critical flows

2. **Session Search**
   - Search across all sessions
   - Find by ticket key, name, content

3. **Session Groups**
   - Tag sessions (e.g., "migration", "bug-fixes")
   - Filter by tag

### Medium-Term

1. **Multi-User Support**
   - Authentication (OAuth)
   - Session isolation
   - Permissions

2. **Real-Time PR Status**
   - GitHub webhooks
   - Auto-refresh on PR events

3. **Windows Native Support**
   - Replace tmux with ConPTY
   - Test on Windows

### Long-Term

1. **Cloud Deployment**
   - Deploy to AWS/Heroku
   - Persistent storage (PostgreSQL)
   - Horizontal scaling

2. **Mobile App**
   - React Native
   - View tickets/PRs on mobile
   - Limited terminal support

3. **Plugin System**
   - Custom integrations (Linear, GitLab, etc.)
   - User-defined skills
   - Extensible UI

---

> **💡 Using with Claude Code:** Ask architecture questions!
> 
> Try: "How does session recovery work?", "Explain the terminal streaming flow", "Why use tmux instead of just node-pty?", "How are filters implemented?"

---

**Deep dive complete!** Check [DEVELOPMENT.md](DEVELOPMENT.md) for contribution guidelines.
