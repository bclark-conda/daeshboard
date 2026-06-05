# Installation Guide

Complete setup instructions for getting dAEshboard running on your machine.

---

## Prerequisites

### Required Tools

| Tool | Version | Purpose | Installation |
|------|---------|---------|--------------|
| **Node.js** | 18+ | Runtime for backend and frontend | [nodejs.org](https://nodejs.org) |
| **npm** | 8+ | Package manager | Included with Node.js |
| **tmux** | 3.0+ | Terminal multiplexer for persistent sessions | `brew install tmux` (macOS) |
| **Jira CLI** | Latest | Query Jira tickets and sprints | [github.com/ankitpokhrel/jira-cli](https://github.com/ankitpokhrel/jira-cli) |
| **GitHub CLI** | Latest | Query PR status and details | [cli.github.com](https://cli.github.com) |
| **Claude Code CLI** | Latest | AI assistance in terminal sessions | [claude.ai/code](https://claude.ai/code) |

### Optional Tools

| Tool | Version | Purpose | Installation |
|------|---------|---------|--------------|
| **AWS CLI** | 2.0+ | Cost tracking via CloudWatch | [aws.amazon.com/cli](https://aws.amazon.com/cli) |
| **Snowflake CLI** | Latest | Query Snowflake databases | [docs.snowflake.com/en/developer-guide/snowflake-cli/index](https://docs.snowflake.com/en/developer-guide/snowflake-cli/index) |
| **dbt** | 1.0+ | Data transformation tool | [docs.getdbt.com/docs/core/installation](https://docs.getdbt.com/docs/core/installation) |

---

## Quick Setup

### Automated Check

Run the prerequisite checker to see what's already installed:

```bash
cd daeshboard
npm run check
```

Expected output if all tools are installed:
```
=== Checking prerequisites ===
v20.11.0
10.2.4

Jira:
Success! You are logged in as: your-email@example.com

GitHub:
✓ Logged in to github.com as username

tmux:
tmux 3.3a
```

---

## Step-by-Step Installation

### 1. Clone the Repository

```bash
git clone https://github.com/yourusername/daeshboard.git
cd daeshboard
```

### 2. Install Node.js Dependencies

```bash
# Install all dependencies (root, backend, frontend)
npm run setup
```

This runs:
- `npm install` in project root (installs `concurrently`)
- `npm install` in `backend/` (installs Express, Socket.io, etc.)
- `npm install` in `frontend/` (installs SvelteKit, Tailwind, etc.)

### 3. Configure Jira CLI

```bash
# Initialize Jira configuration
jira init

# Follow prompts:
# - Installation type: Cloud
# - Jira site URL: https://your-company.atlassian.net
# - Login method: Browser (recommended)
# - Project key: Your default project (e.g., BUSI, DATA)
```

**Configuration location:** `~/.config/.jira/config.yml`

**Test configuration:**
```bash
jira me
# Should show: Logged in as: your-email@example.com

jira sprint list --current
# Should show current sprint(s)
```

### 4. Authenticate GitHub CLI

```bash
# Login to GitHub
gh auth login

# Follow prompts:
# - Account: GitHub.com
# - Protocol: HTTPS
# - Authenticate: Browser
```

**Test configuration:**
```bash
gh auth status
# Should show: ✓ Logged in to github.com as username

gh pr list
# Should show PRs (if you're in a git repo)
```

### 5. Configure AWS CLI (Optional - For Cost Tracking)

```bash
# Install AWS CLI
brew install awscli  # macOS
# or download from aws.amazon.com/cli

# Configure credentials
aws configure

# Enter:
# - AWS Access Key ID
# - AWS Secret Access Key
# - Default region: us-east-1
# - Output format: json
```

**Requirements for cost tracking:**
- AWS Bedrock access enabled
- CloudWatch Logs access
- Log group: `/aws/bedrock/model-invocation-logs`

**Test configuration:**
```bash
aws sts get-caller-identity
# Should show your AWS account details
```

**Set up cost tracking identity filter:**

Create or edit `backend/.env`:
```bash
# Your AWS IAM user/role identifier for filtering costs
AWS_IDENTITY_FILTER=your-iam-username
```

### 6. Configure Snowflake CLI (Optional - For dbt Workflows)

```bash
# Install Snowflake CLI
brew install snowflake-cli  # macOS

# Create connection config: ~/.snowflake/config.toml
snow connection add

# Follow prompts:
# - Connection name: shared_vault
# - Account: your-account.snowflakecomputing.com
# - User: your-username
# - Authenticator: externalbrowser
# - Database: analytics
# - Schema: metadata
# - Warehouse: default
# - Role: dbt_developer
```

**Test configuration:**
```bash
snow sql -c shared_vault -q "SELECT current_user()"
# Browser window opens for SSO authentication
# Should return your username
```

### 7. Install Claude Code CLI (Required)

```bash
# Download from claude.ai/code
# Or install via npm (if available)
npm install -g @anthropic-ai/claude-code

# Authenticate
claude auth login
```

**Test configuration:**
```bash
claude --version
# Should show version number

claude "What is 2+2?"
# Should get AI response
```

---

## Configuration Files

### Backend Environment Variables

Create `backend/.env` (optional):

```bash
# Port for backend server (default: 3001)
PORT=3001

# AWS identity for cost filtering
AWS_IDENTITY_FILTER=your-iam-username

# Snowflake connection name (default: shared_vault)
SNOWFLAKE_CONNECTION=shared_vault
```

### Frontend Configuration

No environment variables required. The frontend automatically connects to backend at `http://localhost:3001`.

To change the backend URL, edit `frontend/src/lib/socket.ts`:

```typescript
const BACKEND_URL = 'http://localhost:3001'; // Change if needed
```

---

## Starting the Application

### Development Mode (Recommended)

```bash
# Start both backend and frontend with hot reload
npm run dev
```

This runs:
- Backend on http://localhost:3001
- Frontend on http://localhost:5173

**Both servers watch for file changes and auto-reload.**

### Start Services Individually

```bash
# Terminal 1: Backend
npm run dev:backend

# Terminal 2: Frontend
npm run dev:frontend
```

### Production Build

```bash
# Build both backend and frontend
npm run build

# Start backend
cd backend
npm start

# Serve frontend (use a static server or reverse proxy)
cd frontend
npm run preview  # Preview only, not for production
```

---

## Verification

Once the app is running, verify everything works:

### 1. Access the App
Open http://localhost:5173 in your browser.

### 2. Check Health Status
Click the 🏥 icon in the top-right corner. You should see:
- System memory usage
- Active Claude processes
- Active tmux sessions
- Node.js processes

### 3. Test Jira Integration
- Navigate to "Jira Tickets" tab
- Click sprint dropdown
- Select a sprint
- Tickets should appear

**If no tickets appear:** Check Jira CLI configuration and permissions.

### 4. Test PR Integration
- Navigate to "PR Analysis" tab
- Paste a GitHub PR URL (e.g., `https://github.com/owner/repo/pull/123`)
- Click "Add PR"
- PR should appear with status badge

**If status shows "Unknown":** Check GitHub CLI authentication.

### 5. Test Ad Hoc Sessions
- Navigate to "Ad Hoc Analysis" tab
- Click "+ New Session"
- Enter a name (e.g., "Test Session")
- Click card to open terminal
- Type a command and press Enter

**Terminal should show output.**

---

## Troubleshooting

### Issue: `npm run check` shows "command not found" for tools

**Solution:** Install missing tools using the links in Prerequisites section.

### Issue: Jira CLI shows "No result found for given query"

**Causes:**
- Not logged in: Run `jira init`
- Wrong project: Check project key in Jira config
- No permissions: Contact Jira admin

**Solution:**
```bash
# Re-initialize Jira
jira init

# Test with your email
jira issue list -a your-email@example.com
```

### Issue: GitHub CLI shows "authentication required"

**Solution:**
```bash
# Re-authenticate
gh auth login

# Test
gh auth status
```

### Issue: Backend won't start - "Port 3001 already in use"

**Solution:**
```bash
# Find process using port 3001
lsof -i :3001

# Kill the process
kill -9 <PID>

# Or use a different port
cd backend
PORT=3002 npm run dev
```

### Issue: Frontend shows "Failed to connect to backend"

**Causes:**
- Backend not running
- Backend on different port
- CORS issues

**Solution:**
```bash
# Check backend is running
curl http://localhost:3001/api/health

# Should return JSON with system stats
```

### Issue: Cost tracking shows $0.00

**Causes:**
- AWS CLI not configured
- No Bedrock access
- Wrong CloudWatch log group
- Wrong identity filter

**Solution:**
```bash
# Test AWS access
aws sts get-caller-identity

# Check CloudWatch logs exist
aws logs describe-log-groups --log-group-name-prefix /aws/bedrock

# Update backend/.env with correct AWS_IDENTITY_FILTER
```

### Issue: Sessions not persisting after restart

**Cause:** tmux sessions were killed.

**Solution:**
- tmux sessions persist until explicitly killed
- After system restart, tmux sessions are lost
- Use "Detach" button (not "Kill") to preserve sessions
- Check running sessions: `tmux ls`

---

## Automated Setup Script

For a more automated setup experience, use:

```bash
./scripts/check-prerequisites.sh
```

This script will:
- Check all required tools
- Report version numbers
- Highlight missing dependencies
- Provide installation commands

For full installation automation:

```bash
./scripts/setup-dev.sh
```

**⚠️ Note:** This script will attempt to install missing dependencies using Homebrew (macOS) or apt (Linux). Review the script before running.

---

## Next Steps

✅ Installation complete! Now:

1. Read [QUICKSTART.md](QUICKSTART.md) for a 5-minute tour
2. Explore [USAGE.md](USAGE.md) for detailed feature documentation
3. Check [DEVELOPMENT.md](DEVELOPMENT.md) if you want to contribute

---

> **💡 Using with Claude Code:** Ask questions about installation!
> 
> Try: "How do I configure Jira CLI?", "Why does cost tracking show $0.00?", "How do I change the backend port?"
