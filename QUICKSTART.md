# Quick Start Guide

Get productive with dAEshboard in 5 minutes.

---

## Prerequisites Check

Before starting, ensure you have:
- ✅ Node.js 18+ installed
- ✅ tmux installed
- ✅ Jira CLI configured
- ✅ GitHub CLI authenticated
- ✅ Claude Code CLI installed

**Not sure?** Run: `npm run check`

---

## Start the Application

```bash
cd daeshboard
npm run dev
```

**Open your browser:** http://localhost:5173

You should see four tabs: **Jira Sprint**, **Jira Non-Sprint**, **PR Analysis**, and **Ad Hoc Analysis**.

---

## First-Time Setup: User Configuration

**Before viewing Jira tickets, configure your user:**

1. Click **⚙️ Settings** icon (top-right)
2. Find **"Ticket Display Filter"** section
3. Enter your name or email: `bryant clark` or `bclark`
4. Select your user from search results
5. Green confirmation appears when saved
6. Close settings

**What this does:**
- Filters Jira tickets to show only yours
- Works for both Sprint and Non-Sprint views
- Separate from CLI authentication (Okta SSO)

**Skip for now?** You can still use manual ticket add and PR Analysis without configuration.

---

## 5-Minute Tour

### 1️⃣ Jira Sprint View (Your Sprint Dashboard)

**What it does:** Shows tickets from your current Jira sprint with attached Claude AI sessions.

#### Quick Actions:

**View Sprint Tickets:**
1. Click the sprint dropdown (top-left)
2. Select your current sprint
3. Tickets appear as cards

**Filter Tickets:**
- **Status:** Filter by In Progress, To Do, In Review, etc.
- **Epic:** Filter by parent epic
- **Search:** Type ticket number (BUSI-1234) or keywords

**Create a Claude Session on a Ticket:**
1. Click any ticket card
2. Terminal opens below with Claude Code ready
3. Ask Claude: "Explain this ticket" or "What needs to be done?"
4. Claude has context about your ticket

**Session Controls (on each ticket card):**
- 🔓 **Blue lock icon:** Detach from terminal (session keeps running)
- ❌ **Red X:** Kill session completely (frees memory)
- 👁️ **Hide/Show:** Collapse ticket card

**Pro tip:** Sessions persist even after closing the app. Click a ticket to reattach.

---

### 2️⃣ Jira Non-Sprint View (On-Call & Manual Tickets)

**What it does:** Track support tickets and manually added tickets outside your sprints.

#### Quick Actions:

**Add a Manual Ticket:**
1. Go to "Jira Non-Sprint" tab
2. Enter ticket key or URL in input: `AS2-360` or `https://anaconda.atlassian.net/browse/AS2-360`
3. Click "+ Add"
4. Ticket appears with blue "Manual" badge

**Supported Formats:**
- Ticket key: `AS2-360`
- Jira URL: `https://anaconda.atlassian.net/browse/AS2-360`
- Service desk URL: `https://anaconda.atlassian.net/jira/servicedesk/.../AS2-360`

**Auto-Discovered Tickets:**
- After configuring user in Settings
- Open tickets assigned to you appear automatically
- Excludes sprint projects (BUSI, DATA, DATAN)
- Shows AS2, INFRA, OPS, etc.

**Remove Manual Ticket:**
- Hover over ticket card
- Red X appears in top-right
- Click X to remove

**Use Cases:**
- Support/on-call tickets (AS2-360)
- Infrastructure work (INFRA-123)
- Tickets from other projects not in sprint

**Pro tip:** Manual tickets persist in browser, auto-discovered refresh on reload.

---

### 3️⃣ PR Analysis View (Code Review Assistant)

**What it does:** Track pull request status and run Claude analysis on PRs.

#### Quick Actions:

**Add a Pull Request:**
1. Go to "PR Analysis" tab
2. Paste GitHub PR URL: `https://github.com/owner/repo/pull/123`
3. Click "Add PR"
4. PR appears with status badge (Open, Approved, Merged, etc.)

**Run Analysis on a PR:**
1. Click the PR card
2. Terminal opens with Claude Code
3. Ask Claude: "Review this PR for potential issues"
4. Claude fetches PR details and analyzes code

**Batch Import from Jira:**
1. Enter Jira ticket key (e.g., BUSI-1234)
2. Click "Batch Import"
3. All PRs linked to that ticket are added

**Refresh Status:**
- Click 🔄 icon on any PR card to update status

---

### 4️⃣ Ad Hoc Analysis View (General Workspace)

**What it does:** Create named Claude sessions for work not tied to specific tickets or PRs.

#### Quick Actions:

**Create a Session:**
1. Go to "Ad Hoc Analysis" tab
2. Click "+ New Session"
3. Enter a name: "Explore new dbt model" or "Debug Snowflake query"
4. Click "Create"

**Use the Session:**
1. Click the session card
2. Terminal opens with Claude Code
3. Ask anything: "How do I optimize this SQL query?"
4. Work persists in this named session

**Rename a Session:**
- Click ✏️ icon on session card
- Enter new name
- Click ✓ to save

**Use Cases:**
- Exploratory analysis
- Learning new tools
- General coding questions
- Debugging without a ticket

---

## Understanding Sessions

### What is a Session?

A **session** is a persistent tmux terminal with Claude Code running inside. Think of it like a conversation thread with Claude that:
- Remembers context from previous messages
- Survives app restarts (via tmux)
- Can be detached/reattached anytime

### Session States

| State | Icon | Description |
|-------|------|-------------|
| **Active** | 🔓 Blue lock | Terminal is open and attached |
| **Persistent** | ❌ Red X only | Session exists but terminal is closed (detached) |
| **Abandoned** | 🟡 Yellow terminal | Session exists but wasn't recovered (after sleep/restart) |
| **None** | No icons | No session exists for this ticket/PR |

### Session Lifecycle

```
Create → Active → Detach → Persistent → Reattach → Active
   ↓                                                    ↓
 Kill                                                 Kill
   ↓                                                    ↓
 None                                                 None
```

### When to Use Each Button

**🔓 Detach (Blue):**
- Terminal is currently open
- Click to close terminal but keep session running
- Use when switching to another ticket/PR

**❌ Kill (Red):**
- Session exists (active or persistent)
- Click to terminate session completely
- Frees memory and stops tmux session
- Use when done with ticket/PR

**🟡 Recover (Yellow):**
- Session was lost after system sleep/wake
- Click to reconnect to abandoned session
- Usually happens automatically on app load

---

## Cost Monitoring

**View Usage:** Click 💰 icon in header

Shows:
- **Today:** Tokens used and estimated cost
- **This Month:** Total usage for billing period
- **Token Breakdown:** Base input, cache reads/writes, output
- **Optimization Tips:** How prompt caching saves money

**Understanding Cache Tokens:**
- **Cache Reads (90% cheaper):** Reusing previously loaded context
- **Cache Writes (25% markup):** First-time context loading
- **Base Input:** New tokens not in cache

**Pro tip:** Most tokens should be cache reads if you're reusing documentation and codebase context.

---

## System Health

**View Health:** Click 🏥 icon in header

Shows:
- **Memory:** Total RAM usage (warn if >90%)
- **CPU:** Current CPU usage
- **Sessions:** Active tmux sessions
- **Processes:** Claude Code and Node.js processes

**When to check:**
- App feels slow
- Many sessions open
- Memory warning appears

**Cleanup:**
```bash
# List all tmux sessions
tmux ls

# Kill specific session
tmux kill-session -t daesh-BUSI-1234

# Kill all sessions (careful!)
tmux kill-server
```

---

## Common Workflows

### Workflow 1: Start Work on a Jira Ticket

1. Open dAEshboard
2. Go to "Jira Tickets" tab
3. Select your sprint
4. Click ticket card (e.g., BUSI-1234)
5. Terminal opens with Claude
6. Ask: "What's the context for this ticket?"
7. Start working, ask Claude for help as needed
8. When done, click 🔓 Detach (keeps session for later)

### Workflow 2: Review a Pull Request

1. Copy PR URL from GitHub
2. Go to "PR Analysis" tab
3. Paste URL, click "Add PR"
4. Click PR card
5. Ask Claude: "Review this PR for potential issues"
6. Claude analyzes code and suggests improvements
7. Post feedback on GitHub
8. Click ❌ Kill when done

### Workflow 3: Quick Question (No Ticket)

1. Go to "Ad Hoc Analysis" tab
2. Click "+ New Session"
3. Name it: "Quick question about dbt"
4. Click session card
5. Ask: "How do I use the ref() function in dbt?"
6. Get answer, close terminal
7. Session persists for follow-up questions later

### Workflow 4: Batch PR Review from Ticket

1. Go to "PR Analysis" tab
2. Enter ticket key: BUSI-1234
3. Click "Batch Import"
4. All linked PRs appear
5. Review each by clicking cards
6. Status badges show approval state

### Workflow 5: Handle On-Call Ticket

1. Receive notification for AS2-360
2. Go to "Jira Non-Sprint" tab
3. Paste Jira URL: `https://anaconda.atlassian.net/browse/AS2-360`
4. Click "+ Add"
5. Click ticket card to open Claude session
6. Ask: "Summarize this support request"
7. Investigate and resolve issue
8. Hover card, click X to remove when complete

### Workflow 6: Track Cross-Project Work

1. Open Settings, configure your user
2. Go to "Jira Non-Sprint" tab
3. Auto-discovered tickets appear (INFRA-123, AS2-456, etc.)
4. Click cards to work on them
5. Sessions persist like sprint tickets
6. Manually add additional tickets as needed

---

## Tips & Tricks

### Keyboard Shortcuts (in terminal)
- **Ctrl+C:** Stop current command
- **Ctrl+D:** Exit Claude session (closes terminal)
- **Ctrl+L:** Clear screen
- **↑/↓:** Navigate command history

### Terminal Interactions
- **Copy:** Select text, then Cmd+C (macOS) or Ctrl+C (outside terminal)
- **Paste:** Cmd+V (macOS) or Ctrl+V
- **Scroll:** Use mouse/trackpad (may trigger tmux copy mode - scroll to bottom to exit)

### Session Management
- **Detach often:** Use 🔓 instead of ❌ to preserve context
- **Name clearly:** Use descriptive names for ad hoc sessions
- **Kill unused:** Free memory by killing old sessions

### Filtering
- **Multiple filters:** Combine status + epic + search
- **Clear all:** Click "Clear Filters" to reset
- **Persistent:** Filters reset when changing sprints

### Auto-Recovery
- Sessions automatically reattach after system sleep/wake
- Check console for recovery counts: `[Jira] Auto-recovered 3 sessions`
- If not auto-recovered, yellow 🟡 icon appears (click to recover)

---

## What's Next?

### Learn More:
- 📖 **[USAGE.md](USAGE.md)** - Detailed feature documentation
- 🏗️ **[DEVELOPMENT.md](DEVELOPMENT.md)** - Architecture and contributing
- 🐛 **[TROUBLESHOOTING.md](TROUBLESHOOTING.md)** - Common issues and fixes

### Customize:
- Edit `backend/.env` for AWS identity filtering
- Adjust ports if 3001/5173 are in use
- Configure Jira/GitHub CLI for your organization

### Get Help:
- Check logs: Backend terminal shows API calls and errors
- Browser console: Shows frontend errors and WebSocket events
- Ask Claude Code: "Why isn't my session attaching?"

---

> **💡 Using with Claude Code:** Ask questions about getting started!
> 
> Try: "How do I create a session on a ticket?", "What's the difference between detach and kill?", "How does auto-recovery work?"

---

**Ready to dive deeper?** → [USAGE.md](USAGE.md)
