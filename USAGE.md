# Usage Guide

Comprehensive documentation for all dAEshboard features.

---

## Table of Contents

- [Overview](#overview)
- [Jira Tickets View](#jira-tickets-view)
- [PR Analysis View](#pr-analysis-view)
- [Ad Hoc Analysis View](#ad-hoc-analysis-view)
- [Session Management](#session-management)
- [Cost Monitoring](#cost-monitoring)
- [Health Monitoring](#health-monitoring)
- [Tips & Best Practices](#tips--best-practices)

---

## Overview

dAEshboard is a workflow management dashboard that integrates Jira, GitHub, and Claude AI to streamline analytics engineering tasks. It provides four main views:

1. **Jira Sprint Tickets** - Sprint-based ticket management with Claude sessions
2. **Jira Non-Sprint Tickets** - On-call and manually added ticket management
3. **PR Analysis** - Pull request tracking and AI-powered code review
4. **Ad Hoc Analysis** - General-purpose Claude sessions for exploratory work

All views support **persistent sessions** powered by tmux, allowing you to maintain context across app restarts and system sleep cycles.

### User Configuration

Before using Jira views, configure which user's tickets to display:
- Open **Settings** (⚙️ icon in header)
- Go to **Ticket Display Filter** section
- Search for your Jira user (e.g., "bclark", "Bryant Clark")
- Select your user from results
- Confirmation appears when saved

**Note:** This is a display filter, not authentication. Your Jira CLI authentication (via Okta SSO) remains separate. You can view another user's tickets while authenticated as yourself (if you have permission).

---

## Jira Tickets View

### Sprint Selection

**Access:** Click sprint dropdown in top-left corner

**Features:**
- Shows all sprints you're assigned to across multiple projects (BUSI, DATA, etc.)
- Displays sprint name, date range, and project key
- Active sprint highlighted with 🏃 icon
- Recently selected sprints appear at top

**Example:**
```
BUSI Sprint 47 (May 6 - May 19) 🏃
DATA Sprint 32 (May 1 - May 14)
```

**Selection:**
1. Click dropdown
2. Select sprint
3. Tickets load automatically
4. Selection persists in localStorage

**Multi-Project Support:**
- Sprints from different projects appear in same list
- Tickets correctly filter by project when loading
- Switching projects maintains filter state

### Ticket Display

Each ticket appears as a card showing:

**Header:**
- **Ticket Key:** BUSI-1234 (clickable - opens Jira in browser)
- **Status Badge:** Color-coded by status
  - 🟢 Green: Done, Closed
  - 🔵 Blue: In Progress, In Review
  - ⚪ Gray: To Do, Backlog
  - 🟡 Yellow: Blocked, Waiting
- **Summary:** First ~60 chars of ticket title

**Body:**
- **Full Summary:** Complete ticket title (if truncated in header)
- **Assignee:** User assigned to ticket
- **Epic:** Parent epic name (if exists)
- **PR Links:** List of associated PRs with status badges

**Footer (Session Controls):**
- 🟡 **Yellow terminal icon:** Abandoned session (click to recover)
- 🔓 **Blue lock icon:** Active session (click to detach)
- ❌ **Red X icon:** Kill session
- 👁️ **Hide/Show toggle:** Collapse/expand card

### Filtering

**Filter Types:**

#### 1. Status Filter
**Location:** Top bar, left side

Shows all unique statuses from current sprint tickets:
- To Do
- In Progress
- In Review
- Done
- Blocked
- etc.

**Usage:**
- **Click status:** Toggle on/off
- **"All" selected by default:** Shows all tickets
- **Deselect all:** No tickets shown (intentional - reselect to view)
- **Multiple selection:** Show tickets matching any selected status

**Filter Logic:** `OR` - ticket matches if status is in selected list

#### 2. Epic Filter
**Location:** Top bar, center

Shows all unique epics from current sprint tickets:
- Epic names (e.g., "Data Quality Initiative")
- "(No Epic)" - for tickets without parent epic

**Usage:**
- Same as status filter
- Select multiple epics to show all tickets under those epics
- "(No Epic)" shows orphan tickets

**Filter Logic:** `OR` - ticket matches if epic is in selected list

#### 3. Search Filter
**Location:** Top bar, right side

**Search Fields:**
- Ticket key (BUSI-1234)
- Summary (title)
- Assignee name
- Epic name

**Usage:**
- Type text in search box
- Instant filtering (debounced)
- Case-insensitive
- Partial match supported

**Examples:**
```
"BUSI-1234"  → Shows BUSI-1234 only
"migration"  → Shows all tickets with "migration" in title
"john"       → Shows tickets assigned to John
```

**Filter Logic:** `AND` with status/epic filters

#### 4. Clear Filters
**Location:** Top bar, right side (button)

**Action:** Resets all filters to default (all statuses/epics selected, search cleared)

### Filter Behavior

**Initial Load:**
- All statuses selected
- All epics selected
- Search empty
- Shows all tickets

**Sprint Change:**
- Filters reset to defaults
- Filter tracking reinitialized
- New statuses/epics detected and auto-selected

**After System Sleep/Wake:**
- Filters reinitialize automatically
- Previously selected state may be lost (by design - ensures all tickets visible)

**Reactive Updates:**
- New statuses/epics appearing mid-session are auto-added to selected filters
- Prevents "hidden" tickets from new statuses

### Creating Sessions on Tickets

**Method 1: Click Ticket Card**
1. Click anywhere on ticket card
2. Terminal opens below ticket
3. Claude Code launches automatically
4. Session attached to ticket key (e.g., `daesh-BUSI-1234`)

**Method 2: Use Skill Dropdown**
1. Click skill dropdown on ticket card (if available)
2. Select skill (e.g., `/doc`, `/omni`)
3. Terminal opens with skill pre-loaded
4. Claude starts with skill command

**What Happens:**
- tmux session created: `daesh-BUSI-1234`
- Terminal appears below ticket card
- Claude Code CLI starts in working directory
- Session persists until killed

**Subsequent Clicks:**
- If session exists (persistent): Reattaches to existing tmux session
- If session abandoned: Shows recovery prompt
- If terminal already open: Scrolls to terminal

### Session Controls

**Icons appear on ticket cards (top-right):**

#### 🟡 Abandoned Session Icon (Yellow Terminal + Orange Badge)
**When:** Session exists in tmux but not currently attached

**Actions:**
- **Click icon:** Immediately recover session (terminal opens)
- **Hover icon:** Red X overlay appears
- **Click overlay:** Prompt to kill session → Confirm → Session terminated

**Use Case:**
- After system sleep/wake, sessions may show as abandoned
- Auto-recovery attempts to reconnect on load
- Manual recovery needed if auto-recovery failed

#### 🔓 Detach Button (Blue Lock Icon)
**When:** Terminal is currently open and attached

**Action:** Closes terminal but keeps tmux session running

**Use Case:**
- Switch to different ticket without losing context
- Free screen space while preserving session
- Session remains "persistent" (can reattach later)

**Effect:**
- Terminal UI closes
- tmux session continues in background
- Click ticket card again to reattach

#### ❌ Kill Button (Red X Icon)
**When:** Session exists (active or persistent)

**Action:** Terminates tmux session completely

**Prompt:** "Kill session? This will terminate the tmux session and free memory."

**Use Case:**
- Done with ticket, don't need session anymore
- Free memory (each session ~10-50MB)
- Clean up old sessions

**Effect:**
- tmux session destroyed (`tmux kill-session`)
- Terminal closes (if open)
- Cannot recover - context lost

#### 👁️ Hide/Show Toggle
**When:** Always present

**Action:** Collapses/expands ticket card

**Use Case:**
- Hide completed tickets
- Focus on specific tickets
- Reduce visual clutter

**Effect:**
- Card collapses to single line (key + summary only)
- Click again to expand
- State persists in localStorage

### Auto-Recovery

**Triggers:**
- App loads
- Sprint changes
- Tickets load

**Process:**
1. Query backend for orphaned Jira sessions
2. Filter to sessions matching current sprint tickets
3. Silently reattach sessions (mark as persistent)
4. Update UI (red kill buttons appear)
5. Log recovery count to console: `[Jira] Auto-recovered 3 sessions`

**Manual Recovery:**
- If auto-recovery fails, yellow 🟡 icon appears
- Click icon to manually recover
- Or use SessionRecovery modal (if displayed)

**Why Auto-Recovery?**
- After system sleep, tmux sessions persist but app loses track
- Auto-recovery prevents manual clicking through every ticket
- Seamless user experience

---

## Jira Non-Sprint Tickets View

### Overview

**Purpose:** Track and manage tickets not associated with sprints:
- On-call/support tickets (AS2 project, etc.)
- Manually added tickets from any project
- Tickets assigned to you outside sprint projects (BUSI, DATA, DATAN)

**Access:** Click "Jira Non-Sprint" tab in navigation bar

### Adding Manual Tickets

**Method 1: Ticket Key**
1. Enter ticket key in input field: `AS2-360`
2. Click "+ Add" button
3. Ticket appears in list with blue "Manual" badge

**Method 2: Jira URL**
1. Copy URL from Jira: `https://anaconda.atlassian.net/browse/AS2-360`
2. Paste in input field
3. Click "+ Add"
4. Ticket key extracted automatically (AS2-360)

**Supported URL Formats:**
```
https://anaconda.atlassian.net/browse/AS2-360
https://anaconda.atlassian.net/jira/servicedesk/projects/AS2/queues/custom/180/AS2-360
AS2-360
as2-360 (converted to uppercase)
```

**Validation:**
- App verifies ticket exists in Jira before adding
- Shows error if ticket not found
- Prevents duplicate additions
- Manual tickets persist in browser localStorage

**Remove Manual Ticket:**
1. Hover over manual ticket card
2. Red X button appears in top-right corner
3. Click X to remove
4. Ticket removed from list and localStorage

### Auto-Discovered Tickets

**What Are Auto-Discovered Tickets?**
- Tickets automatically fetched based on user configuration
- Shows all open tickets assigned to configured user
- Excludes sprint projects (BUSI, DATA, DATAN)
- Refreshes when "Refresh All" is clicked

**Setup Auto-Discovery:**
1. Open Settings (⚙️ icon)
2. Configure user in "Ticket Display Filter"
3. Return to "Jira Non-Sprint" tab
4. Auto-discovered tickets appear automatically

**Example Projects:**
- AS2 (Analytics Support)
- INFRA (Infrastructure)
- OPS (Operations)
- Any project not in sprint workflow

### Ticket Display

Each ticket appears as a card (same layout as Sprint tickets):

**Header:**
- **Ticket Key:** AS2-360 (clickable - opens Jira)
- **Status Badge:** Color-coded status
- **Summary:** First ~60 chars
- **Manual Badge:** Blue "Manual" badge (if manually added)

**Body:**
- **Full Summary:** Complete title
- **Assignee:** Assigned user
- **Project:** Project key
- **PR Links:** Associated PRs (if any)

**Footer:**
- 🟡 **Abandoned session icon** (if session orphaned)
- 🔓 **Detach button** (if actively attached)
- ❌ **Kill button** (if session exists)
- ❌ **Remove button** (red X, manual tickets only)
- 👁️ **Hide/Show toggle**

### Session Management

Non-sprint tickets support full session management (same as sprint tickets):

**Create Session:**
1. Click ticket card
2. Terminal opens below
3. Claude Code launches
4. Session key format: `daesh-AS2-360`

**Session Controls:**
- **Detach:** Close terminal, keep session running
- **Kill:** Terminate session completely
- **Recover:** Reattach abandoned session

**Auto-Recovery:**
- Sessions auto-recover on app load
- Non-sprint sessions filtered separately from sprint
- Console log: `[NonSprintBoard] Auto-recovered 2 sessions`

### Filter and Sort

**Same filters as Sprint view:**
- **Status Filter:** To Do, In Progress, Done, etc.
- **Epic Filter:** (if tickets have epics)
- **Search:** Ticket key, summary, assignee
- **Clear Filters:** Reset to defaults

**Sort Options:**
- Status (default)
- Priority
- Assignee
- Key

### Data Persistence

**Manual Tickets:**
- Stored in browser localStorage: `daeshboard:manualTickets`
- Persists across browser refreshes
- Persists across app restarts
- Cleared only when removed manually

**Auto-Discovered Tickets:**
- Fetched fresh on each load
- Not stored in localStorage
- Updates when "Refresh All" clicked

### Use Cases

**Support/On-Call:**
```
1. Add AS2-360 (support ticket)
2. Click card to open Claude session
3. Ask: "What's the issue reported in this ticket?"
4. Investigate and resolve
5. Detach session when context-switching
```

**Cross-Project Work:**
```
1. Configure user in Settings
2. Auto-discovery finds INFRA-123 (infrastructure ticket)
3. Ticket appears automatically
4. Click to work on it
5. Session persists like sprint tickets
```

**Manual Tracking:**
```
1. Add DATA-999 manually (not in your sprints)
2. Ticket tagged with "Manual" badge
3. Work on it alongside sprint tickets
4. Remove when complete
```

### Differences from Sprint View

| Feature | Sprint Tickets | Non-Sprint Tickets |
|---------|----------------|-------------------|
| **Source** | Sprint API query | Auto-discovery + Manual |
| **Sprint Selector** | ✅ Yes | ❌ No |
| **Manual Add** | ❌ No | ✅ Yes |
| **Manual Remove** | ❌ No | ✅ Yes (manual only) |
| **Auto-Discovery** | ❌ No | ✅ Yes |
| **Project Filter** | Sprint projects only | All except sprint projects |
| **Persistence** | Sprint selection | Manual tickets only |

---

## PR Analysis View

### Adding Pull Requests

**Method 1: Single PR URL**
1. Paste GitHub PR URL in input box
2. Click "Add PR"
3. PR appears in list with status badge

**Supported URL Formats:**
```
https://github.com/owner/repo/pull/123
github.com/owner/repo/pull/123
owner/repo/pull/123
```

**Method 2: Batch Import from Jira**
1. Enter Jira ticket key (e.g., BUSI-1234)
2. Click "Batch Import"
3. All PRs linked to ticket are added

**How it works:**
- Queries Jira ticket for development links
- Extracts GitHub PR URLs
- Adds each PR to list
- Fetches status for each

**Method 3: Auto-Import from Jira Tickets**
- When viewing sprint tickets, PRs appear in ticket cards
- Click PR link to jump to PR Analysis view with that PR loaded

### PR Display

Each PR appears as a card showing:

**Header:**
- **Owner/Repo:** GitHub organization and repository name
- **PR Number:** #123
- **Title:** PR title from GitHub

**Body:**
- **URL:** Clickable link to GitHub PR
- **Status Badge:** Current PR state (see below)

**Footer:**
- 🔄 **Refresh icon:** Update status from GitHub
- 🔓 **Detach button:** Close terminal (if active)
- ❌ **Kill button:** Terminate session
- 👁️ **Hide toggle:** Collapse card

### PR Status Badges

| Status | Color | Meaning |
|--------|-------|---------|
| **Merged** | 🟢 Green fill | PR has been merged |
| **Approved** | 🟢 Green outline | PR approved but not merged yet |
| **Open** | 🔵 Blue | PR open, no review decision |
| **Changes Requested** | 🔴 Red | PR needs changes before approval |
| **Closed** | ⚪ Gray | PR closed without merging |
| **Unknown** | ⚪ Gray | Status couldn't be determined |

**Status Detection Logic:**
1. Check `state` field from GitHub API:
   - `MERGED` → Merged
   - `CLOSED` → Closed
   - `OPEN` → Check `reviewDecision`...
2. If `OPEN`, check `reviewDecision`:
   - `APPROVED` → Approved
   - `CHANGES_REQUESTED` → Changes Requested
   - `null` → Open (no review yet)

**Refresh Status:**
- Click 🔄 icon on any PR card
- Fetches latest data from GitHub via `gh` CLI
- Updates badge immediately

**Auto-Refresh:**
- Status fetched when PR is added
- Not auto-refreshed (must click 🔄)
- Avoids rate limiting

### Running PR Analysis

**Start Analysis:**
1. Click PR card
2. Terminal opens below card
3. Claude Code launches
4. Session attached to PR key (e.g., `daesh-owner-repo-123`)

**Ask Claude:**
```
"Review this PR for potential issues"
"Summarize what changed in this PR"
"Check for security vulnerabilities"
"Explain the purpose of this PR"
```

**Claude's Context:**
- Knows PR URL, number, title
- Can fetch PR details via `gh pr view`
- Can read diff with `gh pr diff`
- Can check files changed with `gh pr view --json files`

**Example Session:**
```bash
> Review this PR for potential issues

Claude analyzes PR using gh CLI:
- Fetches file list
- Reads diffs
- Checks for common issues (SQL injection, XSS, etc.)
- Suggests improvements
```

### Session Management (PR View)

**Same as Jira Tickets:**
- 🔓 Detach: Close terminal, keep session
- ❌ Kill: Terminate session completely
- 🟡 Recover: Reattach abandoned session (after sleep/wake)

**Auto-Recovery:**
- PR sessions auto-recover on app load
- PRs repopulate in list from tmux sessions
- Console log: `[PR] Auto-recovered 2 PR sessions`

**Session Key Format:**
```
daesh-owner-repo-prNumber
```

**Example:**
```
daesh-anaconda-data-build-685
```

---

## Ad Hoc Analysis View

### Creating Ad Hoc Sessions

**Purpose:** General-purpose Claude sessions not tied to tickets or PRs

**Use Cases:**
- Exploratory data analysis
- Learning new tools/concepts
- Debugging issues without a ticket
- Quick questions
- General coding assistance

**Create Session:**
1. Click "+ New Session" button
2. Enter session name (required)
3. Click "Create"
4. Session card appears

**Session Names:**
- Must be unique
- Descriptive recommended (e.g., "Explore dbt incremental models")
- Stored in browser localStorage
- Persists across app restarts

**Default Behavior:**
- Session list shows most recently created at top
- Each session tracks creation timestamp
- Session key format: `adhoc-<timestamp>` (e.g., `adhoc-1779300725823`)

### Using Ad Hoc Sessions

**Start Session:**
1. Click session card
2. Terminal opens below card
3. Claude Code launches
4. Work in session like normal terminal

**Session Persistence:**
- tmux session created with key: `adhoc-<timestamp>`
- Mapping stores user-assigned name
- Name displayed in UI (not tmux session key)
- Sessions survive app restarts

**Example Workflow:**
```bash
# Create session: "Test dbt model"
> How do I create an incremental dbt model?

Claude explains incremental models...

# Detach, do other work, come back later
# Click "Test dbt model" card again

> Show me an example incremental model SQL

Claude provides example...
```

### Renaming Sessions

**Rename:**
1. Click ✏️ icon on session card
2. Input field appears
3. Enter new name
4. Click ✓ to save or ✗ to cancel

**Effect:**
- Name updated in UI immediately
- Stored in backend session mapping
- Survives app restarts
- Does not change tmux session key (hidden from user)

**Use Case:**
- Started with generic name, want more descriptive
- Clarify purpose after exploratory work

### Session Management (Ad Hoc View)

**Same controls as other views:**
- 🔓 Detach: Close terminal, keep session
- ❌ Kill: Terminate session completely
- 🟡 Recover: Reattach abandoned session

**Auto-Recovery:**
- Ad hoc sessions auto-recover on app load
- User-assigned names preserved
- Console log: `[AdHoc] Auto-recovered 1 session`

**Cleanup:**
- No automatic cleanup (by design)
- Kill sessions manually when done
- Check Health Monitor for session count

---

## Session Management

### What is a Session?

A **session** is a persistent terminal environment running Claude Code inside a tmux session.

**Components:**
1. **tmux session:** Unix terminal multiplexer (runs in background)
2. **Claude Code CLI:** AI assistant running inside tmux
3. **Terminal UI:** xterm.js frontend rendering in browser
4. **WebSocket:** Real-time communication between browser and backend

**Session Key:** Unique identifier (e.g., `daesh-BUSI-1234`, `daesh-owner-repo-123`, `adhoc-123456789`)

### Session States

| State | Description | UI Indicators |
|-------|-------------|---------------|
| **None** | No session exists | No icons (click card to create) |
| **Active** | Terminal open, attached | 🔓 Blue detach button, ❌ red kill button |
| **Persistent** | Session exists, terminal closed | ❌ Red kill button only |
| **Abandoned** | Session exists but not tracked | 🟡 Yellow terminal icon |

### Session Lifecycle

```
1. CREATE
   ↓
2. ACTIVE (terminal open)
   ↓
3. DETACH → PERSISTENT (terminal closed, session running)
   ↓
4. REATTACH → ACTIVE
   ↓
5. KILL → NONE (session destroyed)
```

**Alternative Path (System Sleep):**
```
ACTIVE → Sleep → Wake → ABANDONED → RECOVER → PERSISTENT
```

### Creating a Session

**Trigger:**
- Click ticket card (Jira view)
- Click PR card (PR view)
- Click "Create" (Ad Hoc view)
- Click skill dropdown (any view)

**Backend Process:**
1. Check if tmux session exists
2. If exists: Reattach
3. If not: Create new tmux session
4. Launch Claude Code CLI inside session
5. Connect WebSocket to stream terminal output
6. Return terminal dimensions and session metadata

**Frontend Process:**
1. Receive terminal metadata
2. Initialize xterm.js terminal
3. Connect WebSocket listeners
4. Render terminal below card
5. Update UI (show detach/kill buttons)

### Detaching a Session

**Action:** Click 🔓 blue lock icon

**Effect:**
- Terminal UI closes
- tmux session continues running in background
- Session state changes: Active → Persistent

**Why Detach?**
- Switch to different ticket/PR without losing context
- Free screen space
- Claude remembers conversation history
- Can reattach instantly

**Reattaching:**
- Click card again
- Terminal reopens, reconnects to existing tmux session
- Continue where you left off

### Killing a Session

**Action:** Click ❌ red X icon

**Prompt:** "Kill session? This will terminate the tmux session and free memory."

**Effect:**
- tmux session destroyed (`tmux kill-session -t <key>`)
- Terminal closes (if open)
- Session mapping deleted
- Memory freed (~10-50MB per session)
- Context lost (cannot recover)

**When to Kill:**
- Done with ticket/PR
- Session no longer needed
- Memory usage high (see Health Monitor)
- Cleaning up old sessions

**Verify Kill:**
```bash
# List all tmux sessions
tmux ls

# Should not see killed session
```

### Abandoned Sessions

**What is Abandoned?**
- tmux session exists but app lost track of it
- Usually happens after system sleep/wake
- Session runs but UI doesn't know about it

**Detection:**
1. App queries all tmux sessions
2. Compares to known sessions (in UI)
3. Orphaned sessions = Abandoned

**Recovery:**

**Automatic (Preferred):**
- App automatically recovers on load
- Runs when sprint changes or tickets load
- Silently reattaches sessions
- Console log: `[Jira] Auto-recovered 3 sessions`

**Manual (Fallback):**
- Yellow 🟡 icon appears on card
- Click icon to recover immediately
- Or use SessionRecovery modal

**Recovery Process:**
1. Fetch abandoned sessions from backend
2. Filter to relevant context (jira/pr/adhoc)
3. Update UI (add kill buttons, mark persistent)
4. Log recovery count

### Context-Aware Recovery

**Jira Context:**
- Only recovers sessions for tickets in current sprint
- Ignores sessions from other sprints/projects
- Prevents clutter from old tickets

**PR Context:**
- Recovers PR sessions
- Repopulates PR list if empty
- Fetches status for each recovered PR

**Ad Hoc Context:**
- Recovers all ad hoc sessions
- Preserves user-assigned names
- Sorted by creation date (newest first)

### Session Persistence

**What Persists:**
- tmux session (until killed or system restart)
- Session mapping (stored in JSON file on backend)
- User-assigned names (for ad hoc sessions)
- Context (jira/pr/adhoc)
- Creation timestamp

**What Doesn't Persist:**
- Terminal UI state (scroll position, etc.)
- WebSocket connection (reconnects on attach)
- Active filter state (Jira view)
- UI visibility (hidden cards)

**After System Restart:**
- tmux sessions are killed
- Session mappings persist
- UI shows old sessions as "abandoned"
- Cannot recover (tmux sessions gone)
- Must create new sessions

### Memory Management

**Each session consumes:**
- tmux process: ~10-20MB
- Claude Code process: ~30-100MB (varies by model)
- Node.js child process: ~5MB

**10 sessions ≈ 450-1250MB**

**Check Usage:**
1. Click 🏥 Health icon
2. View "Active Sessions" count
3. Check memory usage percentage

**Cleanup Recommendations:**
- Kill sessions when done with ticket/PR
- Use detach (not kill) if returning later
- Regularly review session list: `tmux ls`
- Kill old sessions: `tmux kill-session -t <name>`

---

## Cost Monitoring

**Access:** Click 💰 icon in header

### Overview

Tracks AWS Bedrock usage for Claude AI sessions.

**Data Source:**
- AWS CloudWatch Logs
- Log group: `/aws/bedrock/model-invocation-logs`
- Filtered by IAM user/role

**Update Frequency:**
- Fetches on component mount
- Manual refresh via button
- Not real-time (CloudWatch delay ~5-10 minutes)

### Metrics Displayed

#### Today's Usage
- **Tokens:** Total tokens used today
- **Cost:** Estimated USD cost
- **Breakdown (hover for tooltip):**
  - Base Input: New tokens at full price
  - Cache Reads: Reused context at 10% price
  - Cache Writes: First-time context at 125% price
  - Output: Generated tokens

#### This Month's Usage
- **Tokens:** Total tokens this billing period
- **Cost:** Estimated USD cost
- **Same breakdown as daily**

### Token Types

| Type | Cost Multiplier | Description |
|------|-----------------|-------------|
| **Base Input** | 1.0x | New tokens, full price |
| **Cache Reads** | 0.1x | Reusing cached context (90% cheaper!) |
| **Cache Writes** | 1.25x | Loading context into cache (25% markup) |
| **Output** | Variable | Generated tokens (typically 3-5x input price) |

### Pricing (Per Million Tokens)

**Claude Opus 4.5:**
- Input: $15.00
- Cache Read: $1.50
- Cache Write: $18.75
- Output: $75.00

**Claude Sonnet 4.5:**
- Input: $3.00
- Cache Read: $0.30
- Cache Write: $3.75
- Output: $15.00

**Claude Haiku 4.5:**
- Input: $0.80
- Cache Read: $0.08
- Cache Write: $1.00
- Output: $4.00

**Note:** Displayed cost uses weighted average based on typical model distribution.

### Understanding Cache Optimization

**Good Cache Usage:**
```
Base Input:      12,357 tokens (1%)
Cache Reads: 10,738,590 tokens (88%)  ← Excellent!
Cache Writes:  1,222,889 tokens (10%)
Output:           64,122 tokens (1%)
```

**What it means:**
- 88% of input tokens are cache reads (reusing context)
- Only 1% are new tokens
- Saving ~90% on input costs

**How to Optimize:**
- Load documentation once, ask multiple questions
- Reuse same codebase context across sessions
- Don't restart sessions unnecessarily

**Poor Cache Usage:**
```
Base Input:   5,000,000 tokens (50%)  ← Too many new tokens
Cache Reads:  3,000,000 tokens (30%)
Cache Writes: 2,000,000 tokens (20%)
```

**Causes:**
- Restarting sessions frequently
- Not reusing context
- Loading different codebases each time

### Tooltips

**Hover Token Count:**
```
Token breakdown (12,037,958 total):

• Base Input: 12,357 (new tokens)
• Cache Reads: 10,738,590 (10% cost)
• Cache Writes: 1,222,889 (125% cost)
• Output: 64,122

Requests: 1,234

💡 Most of your tokens are cheap cache reads!
```

**Hover Cost:**
```
Estimated cost breakdown:

• Base Input: 12,357 tokens (full price)
• Cache Reads: 10,738,590 tokens (10% price - CHEAP!)
• Cache Writes: 1,222,889 tokens (25% markup)
• Output: 64,122 tokens

Cache reads save 90% vs. regular input!

Note: Pricing varies by model (Opus/Sonnet/Haiku)
```

### Configuration

**Required Environment Variable (backend/.env):**
```bash
AWS_IDENTITY_FILTER=your-iam-username
```

**This filters CloudWatch logs to only your usage.**

**Finding Your Identity:**
```bash
# Check current AWS user
aws sts get-caller-identity

# Output shows:
# "Arn": "arn:aws:iam::123456789:user/your-iam-username"
#                                        ^^^^^^^^^^^^^^^^
# Use this value for AWS_IDENTITY_FILTER
```

### Troubleshooting

**Cost Shows $0.00:**

**Causes:**
1. AWS CLI not configured
2. No Bedrock access
3. Wrong log group
4. Wrong identity filter
5. No usage yet today

**Solutions:**
```bash
# 1. Test AWS access
aws sts get-caller-identity

# 2. Check Bedrock access
aws bedrock list-foundation-models

# 3. Verify log group exists
aws logs describe-log-groups \
  --log-group-name-prefix /aws/bedrock

# 4. Update backend/.env with correct identity
echo "AWS_IDENTITY_FILTER=your-iam-username" >> backend/.env

# 5. Use Claude, wait 5-10 minutes, refresh
```

**Cost Seems Too High:**
- Check cache usage (should be 80-90% cache reads)
- Review token breakdown tooltip
- Consider which model you're using (Opus costs 5x Sonnet)

**Cost Seems Too Low:**
- CloudWatch logs delayed (wait 5-10 minutes)
- Identity filter may be too narrow
- Check if logs are being written: `aws logs tail /aws/bedrock/model-invocation-logs`

---

## Health Monitoring

**Access:** Click 🏥 icon in header

### Metrics

#### System Memory
- **Total RAM:** Total system memory
- **Used:** Currently used memory
- **Free:** Available memory
- **Usage %:** Used / Total

**Warning Threshold:** 90%

**Example:**
```
Memory: 47.8 GB / 48.0 GB (99%)
```

**High Usage Causes:**
- Many tmux sessions
- Many Claude processes
- Browser tabs
- Other applications

#### CPU Usage
- **Current %:** Instantaneous CPU usage

**Example:**
```
CPU: 12%
```

#### Active Claude Processes
- **Count:** Number of `claude` processes running

**Example:**
```
Claude Processes: 12
```

**High Count Causes:**
- Many active sessions
- Abandoned sessions not killed
- Process not cleaned up after kill

#### Active tmux Sessions
- **Count:** Number of tmux sessions

**Example:**
```
tmux Sessions: 5
```

**Should Match:**
- Sessions you see in UI (active + persistent)
- Check with: `tmux ls`

#### Node.js Processes
- **Count:** Number of Node.js processes

**Example:**
```
Node Processes: 13
```

**Typical Count:**
- Backend server: 1-2
- Frontend dev server: 1-2
- Other Node apps: Varies

### Cleanup Recommendations

**If Memory > 90%:**
1. Kill unused sessions (❌ button on cards)
2. Close browser tabs
3. Restart app (kills all sessions)
4. Restart system (nuclear option)

**If Many Claude Processes:**
```bash
# List Claude processes
ps aux | grep claude

# Kill specific process
kill <PID>

# Kill all Claude processes (careful!)
pkill -f claude
```

**If Many tmux Sessions:**
```bash
# List sessions
tmux ls

# Kill specific session
tmux kill-session -t daesh-BUSI-1234

# Kill all sessions (CAREFUL!)
tmux kill-server
```

---

## Tips & Best Practices

### Session Management

**✅ Do:**
- Use detach (🔓) when switching between tickets
- Kill (❌) sessions when completely done
- Name ad hoc sessions descriptively
- Check Health Monitor periodically

**❌ Don't:**
- Kill sessions you'll need later (use detach instead)
- Create multiple sessions for same ticket (reattach instead)
- Leave abandoned sessions (recover or kill)
- Ignore memory warnings

### Filtering (Jira View)

**✅ Do:**
- Use search for specific ticket keys
- Combine filters (status + epic + search)
- Clear filters if tickets disappear unexpectedly

**❌ Don't:**
- Deselect all statuses (no tickets will show)
- Forget filters persist until sprint change
- Expect filters to persist after sleep/wake

### PR Analysis

**✅ Do:**
- Batch import PRs from Jira tickets
- Refresh status before reviewing
- Ask Claude specific questions ("Check for SQL injection", not just "Review PR")

**❌ Don't:**
- Add same PR multiple times (check list first)
- Rely on stale status (refresh before reviewing)
- Expect real-time status updates (manual refresh only)

### Cost Optimization

**✅ Do:**
- Reuse sessions (loads context once, uses cache)
- Load documentation once, ask multiple questions
- Use detach to preserve context

**❌ Don't:**
- Restart sessions frequently
- Kill and recreate when you could reattach
- Load entire codebase repeatedly

### Memory Management

**✅ Do:**
- Kill sessions when done
- Check Health Monitor if app feels slow
- Clean up periodically: `tmux ls` → kill old sessions

**❌ Don't:**
- Leave 20+ sessions running
- Ignore 90%+ memory warnings
- Create new sessions without killing old ones

---

## Advanced Features

### Skills (Slash Commands)

**What are skills?**
- Claude Code slash commands (e.g., `/doc`, `/omni`)
- Pre-configured prompts for specific tasks
- Can be run from skill dropdown on cards

**Usage:**
1. Click skill dropdown on ticket/PR card
2. Select skill
3. Terminal opens with skill command pre-filled
4. Claude executes skill

**Common Skills:**
- `/doc <ticket-key>` - Document changes for ticket
- `/omni <ticket-key>` - Omni Analytics development
- `/superset` - Convert Superset dashboards
- `/analyze_dag` - Analyze dbt model health

### Prompts (Ad Hoc View)

**What are prompts?**
- Free-form questions to Claude
- Can include multiple skills
- Useful for complex queries

**Usage (Ad Hoc View):**
1. Click "+ New Session"
2. Enter session name
3. Optional: Select skills from dropdown
4. Optional: Enter prompt text
5. Click "Create"
6. Terminal opens with skills + prompt pre-filled

**Example:**
```
Skills: /doc
Prompt: Explain the changes in BUSI-1234
Result: Terminal opens with command: "/doc BUSI-1234 Explain the changes in BUSI-1234"
```

### Session Recovery Modal

**When it appears:**
- Abandoned sessions exist that couldn't auto-recover
- Example: Sessions from different sprint than currently selected

**UI:**
- Shows list of orphaned sessions
- Each row: Session name + Recover + Kill buttons
- Contextual to current view (Jira/PR/AdHoc)

**Actions:**
- **Recover:** Reattaches session, adds to UI
- **Kill → Confirm:** Terminates session permanently
- **Cancel:** Dismiss modal, sessions remain orphaned

---

> **💡 Using with Claude Code:** Ask questions about advanced usage!
> 
> Try: "How do I use skills?", "Why are my sessions abandoned?", "How can I optimize costs?", "What's the best way to manage 10+ tickets?"

---

**Need help?** Check [TROUBLESHOOTING.md](TROUBLESHOOTING.md) or ask Claude Code directly!
