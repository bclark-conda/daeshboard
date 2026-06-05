# Development Guide

Guide for contributors and developers working on dAEshboard.

---

## Table of Contents

- [Getting Started](#getting-started)
- [Project Structure](#project-structure)
- [Architecture Overview](#architecture-overview)
- [Tech Stack](#tech-stack)
- [Key Services](#key-services)
- [Frontend Components](#frontend-components)
- [API Reference](#api-reference)
- [Development Workflow](#development-workflow)
- [Testing](#testing)
- [Debugging](#debugging)
- [Contributing](#contributing)

---

## Getting Started

### Prerequisites

See [INSTALLATION.md](INSTALLATION.md) for complete setup instructions.

**Quick start for contributors:**

```bash
# Clone repo
git clone https://github.com/yourusername/daeshboard.git
cd daeshboard

# Install dependencies
npm run setup

# Start dev servers (both backend and frontend)
npm run dev
```

**Ports:**
- Backend: http://localhost:3001
- Frontend: http://localhost:5173

---

## Project Structure

```
daeshboard/
├── backend/                      # Express + Socket.io server
│   ├── src/
│   │   ├── index.ts              # Main server entry point
│   │   └── services/             # Business logic
│   │       ├── pty.ts            # Terminal/tmux management
│   │       ├── sessionMapping.ts # Session persistence
│   │       ├── github.ts         # PR status detection
│   │       ├── costs.ts          # AWS cost tracking
│   │       └── jira.ts           # Jira integration
│   ├── dist/                     # Compiled TypeScript output
│   ├── tsconfig.json
│   └── package.json
│
├── frontend/                     # SvelteKit application
│   ├── src/
│   │   ├── App.svelte            # Root component
│   │   ├── components/           # UI components
│   │   │   ├── SprintBoard.svelte      # Jira Tickets view
│   │   │   ├── PRBoard.svelte          # PR Analysis view
│   │   │   ├── AdHocBoard.svelte       # Ad Hoc view
│   │   │   ├── Terminal.svelte         # Terminal UI
│   │   │   ├── SessionRecovery.svelte  # Recovery modal
│   │   │   ├── HealthMonitor.svelte    # System health
│   │   │   ├── CostDisplay.svelte      # Cost tracking
│   │   │   └── TmuxStatusIndicator.svelte
│   │   ├── stores/               # Svelte stores (state management)
│   │   │   ├── tickets.ts        # Jira ticket state
│   │   │   ├── prs.ts            # PR state
│   │   │   ├── adhoc.ts          # Ad hoc session state
│   │   │   ├── costs.ts          # Cost data state
│   │   │   └── sprints.ts        # Sprint data state
│   │   ├── lib/                  # Utilities
│   │   │   └── socket.ts         # Socket.io client wrapper
│   │   ├── app.css               # Global styles (Tailwind)
│   │   └── main.ts               # Entry point
│   ├── public/                   # Static assets
│   ├── index.html
│   ├── vite.config.js
│   ├── tailwind.config.js
│   └── package.json
│
├── scripts/                      # Setup and utility scripts
│   ├── check-prerequisites.sh    # Verify required tools
│   ├── setup-dev.sh              # Automated setup
│   ├── start-dev.sh              # Launch app
│   └── clean-sessions.sh         # Kill all tmux sessions
│
├── docs/                         # Additional documentation
│   └── screenshots/              # Images for README
│
├── README.md                     # Project overview
├── INSTALLATION.md               # Setup guide
├── QUICKSTART.md                 # 5-minute guide
├── USAGE.md                      # Feature documentation
├── DEVELOPMENT.md                # This file
├── ARCHITECTURE.md               # Technical deep dive
├── APP_SPEC.md                   # Development history
├── TROUBLESHOOTING.md            # Common issues
├── package.json                  # Root package (scripts)
└── .gitignore
```

---

## Architecture Overview

### High-Level Design

```
┌─────────────┐         WebSocket          ┌─────────────┐
│   Browser   │◄──────────────────────────►│   Backend   │
│  (Svelte)   │         Socket.io          │  (Express)  │
└─────────────┘                            └─────────────┘
       │                                          │
       │ HTTP REST                                │
       │                                          ├──► tmux sessions
       │                                          │    (persistent terminals)
       │                                          │
       │                                          ├──► Jira CLI
       │                                          │    (tickets, sprints)
       │                                          │
       │                                          ├──► GitHub CLI
       │                                          │    (PR status)
       │                                          │
       │                                          ├──► AWS CLI
       │                                          │    (CloudWatch costs)
       │                                          │
       │                                          └──► Snowflake CLI
       │                                               (optional)
       │
       └──► xterm.js terminal rendering
```

### Key Concepts

**1. Session Management**
- Each ticket/PR/ad-hoc session creates a tmux session
- tmux provides persistence (survives app restarts)
- Sessions identified by unique key (e.g., `daesh-BUSI-1234`)
- Mapping stored in JSON file (`backend/sessionMappings.json`)

**2. Terminal Streaming**
- node-pty creates pseudo-terminal (pty)
- Terminal output streamed via Socket.io
- xterm.js renders in browser
- User input sent back via Socket.io

**3. Real-Time Updates**
- Socket.io for bidirectional communication
- Events: `terminal:create`, `terminal:data`, `terminal:resize`
- Broadcasts session changes to all connected clients

**4. CLI Integration**
- Backend spawns child processes for CLI commands
- Jira CLI: Ticket and sprint data
- GitHub CLI: PR status and details
- AWS CLI: Cost tracking via CloudWatch

---

## Tech Stack

### Backend

| Technology | Version | Purpose |
|------------|---------|---------|
| **Node.js** | 18+ | Runtime |
| **TypeScript** | 5.3+ | Type safety |
| **Express** | 4.18+ | HTTP server |
| **Socket.io** | 4.7+ | WebSocket communication |
| **node-pty** | 1.2+ | Pseudo-terminal creation |
| **child_process** | Built-in | CLI command execution |

### Frontend

| Technology | Version | Purpose |
|------------|---------|---------|
| **SvelteKit** | 4.2+ | UI framework |
| **TypeScript** | 5.3+ | Type safety |
| **Vite** | 5.0+ | Build tool |
| **Tailwind CSS** | 3.3+ | Styling |
| **xterm.js** | 5.5+ | Terminal rendering |
| **Socket.io Client** | 4.7+ | WebSocket client |

### External Dependencies

- **tmux** - Terminal multiplexer
- **Jira CLI** - Jira API wrapper
- **GitHub CLI** - GitHub API wrapper
- **AWS CLI** - AWS API wrapper
- **Claude Code CLI** - AI assistance

---

## Key Services

### 1. Terminal Management (`backend/src/services/pty.ts`)

**Responsibilities:**
- Create tmux sessions
- Attach/detach from sessions
- Stream terminal I/O via Socket.io
- Manage session lifecycle

**Key Functions:**

```typescript
// Create or attach to terminal session
async function createTerminal(
  ticketKey: string,
  onData: (data: string) => void,
  onExit: (code: number) => void,
  defaultDir?: string,
  context?: 'jira' | 'pr' | 'adhoc',
  userAssignedName?: string
): Promise<TerminalSession & { alreadyAttached?: boolean }>

// Send data to terminal
function writeToTerminal(ticketKey: string, data: string): boolean

// Resize terminal
function resizeTerminal(ticketKey: string, cols: number, rows: number): boolean

// Detach from terminal (close connection, keep tmux session)
function detachTerminal(ticketKey: string): void

// Kill terminal completely
function killTerminal(ticketKey: string): Promise<void>

// Get all persistent sessions
function getAllPersistentSessions(): Array<{
  ticketKey: string;
  attached: boolean;
  tmuxSession: string;
  context?: 'jira' | 'pr' | 'adhoc';
  userAssignedName?: string;
}>

// Check if session exists in tmux
function hasPersistedSession(ticketKey: string): boolean

// Check if session is currently attached
function isSessionAttached(ticketKey: string): boolean

// Run skills with prompt
function runSkillsWithPrompt(
  ticketKey: string,
  skills: string[],
  prompt: string,
  startClaude: boolean = true
): boolean
```

**tmux Integration:**

```typescript
// Create tmux session
const tmuxCommand = `tmux new-session -d -s ${tmuxSession} -c ${workingDir}`;

// Attach to existing session
const tmuxCommand = `tmux attach-session -t ${tmuxSession}`;

// Check if session exists
const checkCommand = `tmux has-session -t ${tmuxSession} 2>/dev/null`;

// Kill session
const killCommand = `tmux kill-session -t ${tmuxSession}`;

// List sessions
const listCommand = `tmux list-sessions -F "#{session_name}"`;
```

### 2. Session Mapping (`backend/src/services/sessionMapping.ts`)

**Responsibilities:**
- Store session metadata persistently
- Map session keys to tmux sessions
- Track context (jira/pr/adhoc)
- Store user-assigned names

**Data Structure:**

```typescript
interface SessionMapping {
  ticketNumber: string;        // Display key (e.g., "BUSI-1234")
  currentTicketKey: string;    // Unique key (e.g., "daesh-BUSI-1234")
  tmuxSessionName: string;     // tmux session ID
  createdAt: string;           // ISO timestamp
  lastAccessedAt: string;      // ISO timestamp
  context?: 'jira' | 'pr' | 'adhoc';
  userAssignedName?: string;   // For ad hoc sessions
}
```

**Storage:**
- File: `backend/sessionMappings.json`
- Format: JSON array
- Persists across app restarts

**Key Functions:**

```typescript
// Create or update mapping
function createOrUpdateSessionMapping(
  currentTicketKey: string,
  tmuxSessionName: string,
  ticketNumber?: string,
  context?: 'jira' | 'pr' | 'adhoc',
  userAssignedName?: string
): void

// Get mapping
function getSessionMapping(currentTicketKey: string): SessionMapping | undefined

// Update session name
function updateSessionName(currentTicketKey: string, name: string): void

// Remove mapping
function removeSessionMapping(currentTicketKey: string): void

// Get all mappings
function getAllSessionMappings(): SessionMapping[]
```

### 3. GitHub Integration (`backend/src/services/github.ts`)

**Responsibilities:**
- Fetch PR details via GitHub CLI
- Determine PR status from API data
- Batch import PRs from Jira tickets

**PR Status Logic:**

```typescript
export type PRStatus = 'none' | 'open' | 'approved' | 'changes_requested' | 'merged' | 'closed';

export function getPRStatus(pr: PullRequest): PRStatus {
  if (pr.state === 'MERGED') return 'merged';
  if (pr.state === 'CLOSED') return 'closed';
  if (pr.state === 'OPEN') {
    if (pr.reviewDecision === 'APPROVED') return 'approved';
    if (pr.reviewDecision === 'CHANGES_REQUESTED') return 'changes_requested';
    return 'open';
  }
  return 'none';
}
```

**Key Functions:**

```typescript
// Get PRs for a Jira ticket
async function getPRsForTicket(ticketKey: string): Promise<PRData[]>

// Get single PR details
async function getPRDetails(owner: string, repo: string, prNumber: number): Promise<PRData>
```

### 4. Cost Tracking (`backend/src/services/costs.ts`)

**Responsibilities:**
- Query AWS CloudWatch Logs for Bedrock usage
- Calculate costs with cache token optimization
- Aggregate by day/month

**CloudWatch Query:**

```typescript
const query = `
  filter identity.arn like /${identityFilter}/ 
  | stats 
      sum(coalesce(input.inputTokenCount, 0)) as inputTokens, 
      sum(coalesce(input.cacheReadInputTokenCount, 0)) as cacheReadTokens, 
      sum(coalesce(input.cacheWriteInputTokenCount, 0)) as cacheWriteTokens, 
      sum(coalesce(output.outputTokenCount, 0)) as outputTokens, 
      count(*) as requestCount
`;
```

**Pricing Model:**

```typescript
const BEDROCK_PRICING = {
  'claude-opus-4-5': { 
    input: 15.0,      // per 1M tokens
    output: 75.0, 
    cacheRead: 1.5,   // 10% of input
    cacheWrite: 18.75 // 125% of input
  },
  'claude-sonnet-4-5': { 
    input: 3.0, 
    output: 15.0, 
    cacheRead: 0.30, 
    cacheWrite: 3.75 
  },
  'claude-haiku-4-5': { 
    input: 0.80, 
    output: 4.0, 
    cacheRead: 0.08, 
    cacheWrite: 1.0 
  }
};
```

**Key Functions:**

```typescript
// Get daily costs for date range
async function getDailyCosts(
  startDate: string, 
  endDate: string, 
  identity: string
): Promise<DailyCost[]>

// Get today's cost
async function getTodayCost(identity: string): Promise<DailyCost>

// Get month-to-date cost
async function getMonthToDateCost(identity: string): Promise<DailyCost>
```

### 5. Jira Integration (`backend/src/services/jira.ts`)

**Responsibilities:**
- Fetch sprints via Jira CLI
- Fetch tickets for sprint
- Parse Jira CLI output

**Key Functions:**

```typescript
// Get all sprints for user
async function getSprints(email: string): Promise<Sprint[]>

// Get tickets for sprint
async function getTicketsForSprint(
  sprintId: string, 
  email: string, 
  projectKey?: string
): Promise<TicketData[]>
```

**CLI Commands:**

```bash
# Get sprints
jira sprint list --plain -a user@example.com

# Get tickets for sprint
jira sprint list <sprintId> --plain -a user@example.com --project <projectKey>
```

---

## Frontend Components

### State Management (Svelte Stores)

**Location:** `frontend/src/stores/`

**Key Stores:**

```typescript
// tickets.ts
export const tickets = writable<TicketWithSession[]>([]);
export const selectedSprint = writable<Sprint | null>(null);
export const sprints = writable<Sprint[]>([]);

// prs.ts
export const prAnalyses = writable<PRAnalysis[]>([]);

// adhoc.ts
export const adHocSessions = writable<AdHocSession[]>([]);

// costs.ts
export const costs = writable<CostData | null>(null);
```

**Usage:**

```typescript
import { tickets } from '../stores/tickets';

// Subscribe
$: console.log($tickets);

// Update
tickets.update(items => [...items, newTicket]);

// Set
tickets.set([]);
```

### Main Views

#### 1. SprintBoard.svelte (Jira Tickets)

**Responsibilities:**
- Display sprint selector
- Show ticket cards
- Manage filters (status, epic, search)
- Handle session creation/attachment
- Auto-recovery of abandoned sessions

**Key Features:**
- Reactive filter initialization
- Abandoned session detection
- Session control buttons (detach/kill/hide)
- Terminal rendering

**State:**

```typescript
let selectedTicketStatuses: string[] = [];
let selectedEpics: string[] = [];
let searchQuery: string = '';
let persistentSessions: Set<string> = new Set();
let activeSessions: Set<string> = new Set();
let abandonedSessions: Set<string> = new Set();
let hiddenTickets: Set<string> = new Set();
```

#### 2. PRBoard.svelte (PR Analysis)

**Responsibilities:**
- Display PR cards
- Add PRs (single or batch)
- Fetch PR status
- Handle PR session creation

**Key Features:**
- PR status badges with color coding
- Refresh status button
- Batch import from Jira
- Auto-recovery of PR sessions

**State:**

```typescript
let prUrl: string = '';
let batchTicketKey: string = '';
let activePRSessions: Set<string> = new Set();
```

#### 3. AdHocBoard.svelte (Ad Hoc Analysis)

**Responsibilities:**
- Display ad hoc session cards
- Create named sessions
- Rename sessions
- Handle session management

**Key Features:**
- Session creation with name input
- Inline rename functionality
- Auto-recovery with name preservation

**State:**

```typescript
let newSessionName: string = '';
let renamingSession: string | null = null;
let renameValue: string = '';
```

#### 4. Terminal.svelte

**Responsibilities:**
- Render terminal UI with xterm.js
- Connect to Socket.io
- Handle terminal I/O
- Manage terminal lifecycle

**Props:**

```typescript
export let ticketKey: string;
export let onDetach: () => void;
export let sessionName?: string;
```

**xterm.js Integration:**

```typescript
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import { WebLinksAddon } from '@xterm/addon-web-links';

const terminal = new Terminal({
  cursorBlink: true,
  fontSize: 14,
  fontFamily: 'Menlo, Monaco, "Courier New", monospace',
  theme: {
    background: '#1a1a1a',
    foreground: '#d4d4d4'
  }
});

const fitAddon = new FitAddon();
terminal.loadAddon(fitAddon);
terminal.loadAddon(new WebLinksAddon());

terminal.open(terminalElement);
fitAddon.fit();
```

**Socket.io Events:**

```typescript
// Incoming from backend
socket.on('terminal:data', ({ ticketKey: key, data }) => {
  if (key === ticketKey) {
    terminal.write(data);
  }
});

// Outgoing to backend
terminal.onData(data => {
  socket.emit('terminal:input', { ticketKey, data });
});
```

#### 5. SessionRecovery.svelte

**Responsibilities:**
- Display abandoned sessions
- Provide recovery/kill options
- Context-aware filtering

**Props:**

```typescript
export let currentView: 'jira' | 'pr' | 'adhoc';
export let onRecover: (session: OrphanedSession) => void;
```

---

## API Reference

### REST Endpoints

#### Sprints

```
GET /api/sprints
Response: Sprint[]
```

#### Tickets

```
GET /api/tickets/:sprintId?projectKey=BUSI
Response: TicketData[]
```

#### PRs

```
GET /api/prs/single?owner=X&repo=Y&prNumber=123
Response: PRData

POST /api/prs/batch
Body: { ticketKey: string }
Response: PRData[]

GET /api/prs/:ticketKey
Response: PRData[]
```

#### Sessions

```
GET /api/sessions/orphaned/:context
Response: OrphanedSession[]

GET /api/sessions/:ticketKey/status
Response: {
  ticketKey: string;
  hasPersisted: boolean;
  isAttached: boolean;
  buffer: string;
}

DELETE /api/sessions/:ticketKey
Response: { success: boolean }
```

#### Costs

```
GET /api/costs/daily/:identity/:startDate/:endDate
Response: DailyCost[]

GET /api/costs/today/:identity
Response: DailyCost

GET /api/costs/month/:identity
Response: DailyCost
```

#### Health

```
GET /api/health
Response: {
  memory: { total, used, free };
  cpu: { usage };
  claudeProcesses: number;
  tmuxSessions: number;
  nodeProcesses: number;
}
```

### Socket.io Events

#### Client → Server

```typescript
// Create terminal
socket.emit('terminal:create', {
  ticketKey: string;
  skill?: string;
  context?: 'jira' | 'pr' | 'adhoc';
  userAssignedName?: string;
});

// Send input
socket.emit('terminal:input', {
  ticketKey: string;
  data: string;
});

// Resize terminal
socket.emit('terminal:resize', {
  ticketKey: string;
  cols: number;
  rows: number;
});

// Detach terminal
socket.emit('terminal:detach', {
  ticketKey: string;
});

// Run skills with prompt
socket.emit('terminal:run-skills', {
  ticketKey: string;
  skills: string[];
  prompt: string;
});

// Rename session
socket.emit('session:rename', {
  ticketKey: string;
  name: string;
});
```

#### Server → Client

```typescript
// Terminal created
socket.on('terminal:created', (data: {
  ticketKey: string;
  alreadyAttached?: boolean;
  sessionName?: string;
}) => { ... });

// Terminal data output
socket.on('terminal:data', (data: {
  ticketKey: string;
  data: string;
}) => { ... });

// Terminal exited
socket.on('terminal:exit', (data: {
  ticketKey: string;
  code: number;
}) => { ... });

// Session changed (broadcast)
socket.on('session:changed', () => { ... });

// Session renamed
socket.on('session:renamed', (data: {
  ticketKey: string;
  name: string;
}) => { ... });
```

---

## Development Workflow

### Running Locally

```bash
# Terminal 1: Backend (hot reload)
npm run dev:backend

# Terminal 2: Frontend (hot reload)
npm run dev:frontend

# Or both together:
npm run dev
```

### Making Changes

**Backend Changes:**
1. Edit files in `backend/src/`
2. TypeScript compiles automatically (watch mode)
3. Server restarts on changes
4. Test via http://localhost:3001

**Frontend Changes:**
1. Edit files in `frontend/src/`
2. Vite hot-reloads changes
3. Test via http://localhost:5173

**Shared Types:**
- Backend types in `backend/src/services/*.ts`
- Frontend types in `frontend/src/stores/*.ts`
- Keep in sync manually (no shared package yet)

### Adding a New Feature

**Example: Add "Star Ticket" Feature**

**1. Backend (API):**

```typescript
// backend/src/index.ts
app.post('/api/tickets/:ticketKey/star', (req, res) => {
  const { ticketKey } = req.params;
  // Store starred state (e.g., in sessionMapping or new file)
  res.json({ success: true });
});
```

**2. Frontend (Store):**

```typescript
// frontend/src/stores/tickets.ts
export const starredTickets = writable<Set<string>>(new Set());

export async function toggleStar(ticketKey: string) {
  const response = await fetch(`/api/tickets/${ticketKey}/star`, {
    method: 'POST'
  });
  if (response.ok) {
    starredTickets.update(stars => {
      const newStars = new Set(stars);
      if (newStars.has(ticketKey)) {
        newStars.delete(ticketKey);
      } else {
        newStars.add(ticketKey);
      }
      return newStars;
    });
  }
}
```

**3. Frontend (UI):**

```svelte
<!-- frontend/src/components/SprintBoard.svelte -->
<script>
  import { starredTickets, toggleStar } from '../stores/tickets';
</script>

{#each $tickets as { ticket }}
  <div class="ticket-card">
    <!-- Existing content -->
    <button on:click={() => toggleStar(ticket.key)}>
      {$starredTickets.has(ticket.key) ? '⭐' : '☆'}
    </button>
  </div>
{/each}
```

**4. Test:**
- Click star button
- Check backend logs
- Verify state persists across reload

---

## Testing

### Manual Testing

**Checklist:**
- ✅ Create session on ticket
- ✅ Detach and reattach
- ✅ Kill session
- ✅ Add PR and check status
- ✅ Create ad hoc session
- ✅ Rename ad hoc session
- ✅ Filters work (status, epic, search)
- ✅ Auto-recovery after sleep/wake
- ✅ Cost tracking shows data
- ✅ Health monitor displays metrics

### Automated Testing (TODO)

**Unit Tests:**
- Backend services (pty, github, costs, jira)
- Frontend stores

**Integration Tests:**
- API endpoints
- Socket.io events

**E2E Tests:**
- Full user workflows (Playwright/Cypress)

---

## Debugging

### Backend Debugging

**Enable Verbose Logging:**

```typescript
// backend/src/index.ts
console.log('[DEBUG]', ...);
```

**Check Terminal Output:**
- Backend logs appear in terminal running `npm run dev:backend`
- Shows API calls, tmux commands, errors

**Inspect tmux Sessions:**

```bash
# List all sessions
tmux ls

# Attach to session manually
tmux attach-session -t daesh-BUSI-1234

# View session buffer
tmux capture-pane -t daesh-BUSI-1234 -p
```

### Frontend Debugging

**Browser DevTools:**
- Console: Logs, errors, warnings
- Network: API calls, WebSocket frames
- Elements: Inspect components

**Svelte DevTools:**
- Install browser extension
- Inspect component state
- View store subscriptions

**Add Debug Logs:**

```typescript
$: console.log('[DEBUG] tickets:', $tickets);
```

### Socket.io Debugging

**Backend:**

```typescript
io.on('connection', (socket) => {
  console.log('[Socket] Client connected:', socket.id);
  
  socket.onAny((eventName, ...args) => {
    console.log('[Socket]', eventName, args);
  });
});
```

**Frontend:**

```typescript
socket.onAny((eventName, ...args) => {
  console.log('[Socket]', eventName, args);
});
```

### Common Issues

**Port Already in Use:**

```bash
lsof -i :3001
kill -9 <PID>
```

**tmux Session Won't Attach:**

```bash
# Check if session exists
tmux has-session -t daesh-BUSI-1234

# Kill and recreate
tmux kill-session -t daesh-BUSI-1234
```

**WebSocket Connection Failed:**
- Check backend is running
- Check CORS settings
- Check Socket.io URL in `frontend/src/lib/socket.ts`

---

## Contributing

### Code Style

**TypeScript:**
- Use TypeScript for all new code
- Enable strict mode
- Avoid `any` (use `unknown` or specific types)

**Svelte:**
- Use Composition API (not Options)
- Keep components small (<500 lines)
- Extract reusable logic to stores

**Naming:**
- Components: PascalCase (e.g., `SprintBoard.svelte`)
- Files: camelCase (e.g., `sessionMapping.ts`)
- Functions: camelCase (e.g., `createTerminal()`)
- Constants: UPPER_SNAKE_CASE (e.g., `MAX_SESSIONS`)

**Formatting:**
- 2 spaces indentation
- Single quotes
- Trailing commas
- Semicolons

### Commit Messages

**Format:**

```
<type>(<scope>): <subject>

<body>

<footer>
```

**Types:**
- `feat`: New feature
- `fix`: Bug fix
- `docs`: Documentation only
- `style`: Formatting, missing semicolons, etc.
- `refactor`: Code change that neither fixes a bug nor adds a feature
- `test`: Adding or updating tests
- `chore`: Updating build tasks, package manager configs, etc.

**Examples:**

```
feat(jira): add abandoned session recovery

Implement auto-recovery on sprint change and app load.
Detects orphaned tmux sessions and silently reattaches.

Closes #42

---

fix(pr): correct status badge color for closed PRs

Changed closed status from red to gray to match GitHub UI.

---

docs: add DEVELOPMENT.md guide

Complete developer guide with architecture overview,
API reference, and contribution guidelines.
```

### Pull Request Process

1. **Fork the repo**
2. **Create feature branch:** `git checkout -b feat/my-feature`
3. **Make changes** (follow code style)
4. **Test locally** (manual testing checklist)
5. **Commit** (follow commit message format)
6. **Push:** `git push origin feat/my-feature`
7. **Open PR** with description:
   - What changed
   - Why it changed
   - Testing done
   - Screenshots (if UI change)
8. **Address review feedback**
9. **Merge** (squash and merge preferred)

### Review Checklist

**Code Quality:**
- ✅ TypeScript types correct
- ✅ No console.logs (except intentional debug logs)
- ✅ Error handling in place
- ✅ No hardcoded values (use constants/env vars)

**Functionality:**
- ✅ Feature works as intended
- ✅ No regressions
- ✅ Edge cases handled

**UX:**
- ✅ Responsive UI
- ✅ Loading states
- ✅ Error messages clear
- ✅ Keyboard shortcuts work

**Documentation:**
- ✅ README updated (if needed)
- ✅ Code comments for complex logic
- ✅ API documented (if new endpoint)

---

## Resources

**Learn More:**
- [Svelte Tutorial](https://svelte.dev/tutorial)
- [Socket.io Docs](https://socket.io/docs/v4/)
- [xterm.js Docs](https://xtermjs.org/)
- [tmux Manual](https://man7.org/linux/man-pages/man1/tmux.1.html)

**Tools:**
- [Svelte DevTools](https://github.com/sveltejs/svelte-devtools)
- [Postman](https://www.postman.com/) - Test API endpoints
- [WebSocket King](https://websocketking.com/) - Test Socket.io events

---

> **💡 Using with Claude Code:** Ask development questions!
> 
> Try: "How do I add a new API endpoint?", "Explain the session lifecycle", "How does auto-recovery work?", "Where should I add validation for X?"

---

**Ready to contribute?** Check out open issues or propose new features!
