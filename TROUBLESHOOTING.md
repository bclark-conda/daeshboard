# Troubleshooting Guide

Common issues and solutions for dAEshboard.

---

## Table of Contents

- [Installation Issues](#installation-issues)
- [Session Problems](#session-problems)
- [Display Issues](#display-issues)
- [Performance Issues](#performance-issues)
- [Integration Issues](#integration-issues)
- [Cost Tracking Issues](#cost-tracking-issues)
- [Terminal Issues](#terminal-issues)

---

## Installation Issues

### Issue: `npm run check` shows "command not found" for tools

**Symptoms:**
```bash
$ npm run check
...
Jira: command not found
GitHub: command not found
```

**Solution:**

Install missing tools:

```bash
# Jira CLI
brew tap ankitpokhrel/jira-cli
brew install jira-cli

# GitHub CLI
brew install gh

# tmux
brew install tmux

# AWS CLI
brew install awscli

# Snowflake CLI
brew install snowflake-cli
```

---

### Issue: Backend won't start - "Port already in use"

**Symptoms:**
```
Error: listen EADDRINUSE: address already in use :::3001
```

**Solution:**

Find and kill process using port 3001:

```bash
# Find process
lsof -i :3001

# Kill process
kill -9 <PID>

# Or use different port
cd backend
PORT=3002 npm run dev
```

---

### Issue: Frontend shows "Failed to connect to backend"

**Symptoms:**
- Browser console: `WebSocket connection failed`
- Network tab: 502 Bad Gateway on http://localhost:3001

**Causes:**
1. Backend not running
2. Backend on different port
3. CORS issues

**Solutions:**

```bash
# 1. Check backend is running
curl http://localhost:3001/api/health
# Should return JSON with system stats

# 2. Restart backend
cd backend
npm run dev

# 3. Check CORS settings in backend/src/index.ts
# Ensure origin matches frontend URL
```

---

## Session Problems

### Issue: No tickets displaying in Jira Tickets view

**Symptoms:**
- Sprint selected
- Backend returns tickets (check Network tab)
- UI shows "No tickets found"

**Cause:** Filter arrays initialized empty, blocking all tickets

**Solution:**

1. **Check filters:**
   - Ensure some statuses are selected (not all deselected)
   - Ensure some epics are selected
   - Clear search box

2. **Reset filters:**
   - Click "Clear Filters" button (top-right)
   - Should restore all selections

3. **Refresh page:**
   - Hard refresh: Cmd+Shift+R (macOS) or Ctrl+Shift+R (Windows/Linux)

**Prevention:**
- Filters auto-initialize on load
- If issue persists, check browser console for errors

---

### Issue: Sessions not persisting after restart

**Symptoms:**
- Created sessions disappear after app restart
- Yellow abandoned icons appear

**Cause:** tmux sessions killed (system restart) or app state lost

**Solutions:**

**If tmux sessions exist:**
```bash
# Check tmux sessions
tmux ls

# Should see: daesh-BUSI-1234, daesh-adhoc-123456, etc.
# If present, sessions can be recovered
```

1. **Auto-recovery:**
   - Wait 1-2 seconds after app loads
   - Check console: `[Jira] Auto-recovered N sessions`
   - Sessions should reattach automatically

2. **Manual recovery:**
   - Click yellow 🟡 icon on ticket card
   - Or use SessionRecovery modal at top of view

**If tmux sessions don't exist:**
- Sessions lost after system restart
- Must create new sessions

**Prevention:**
- Use Detach (🔓) instead of Kill (❌) to preserve sessions
- Detached sessions survive app restarts (but not system restarts)

---

### Issue: Abandoned sessions appearing after system sleep/wake

**Symptoms:**
- Put Mac to sleep
- Wake up
- Yellow 🟡 icons appear on ticket cards

**Expected Behavior:** This is normal. Auto-recovery should handle it.

**Solution:**

1. **Wait for auto-recovery:**
   - Should happen within 1-2 seconds
   - Check console: `[Jira] Auto-recovered N sessions`

2. **If not auto-recovered:**
   - Click yellow 🟡 icon to manually recover
   - Session will reattach

3. **If you want to kill instead:**
   - Hover yellow icon → Red X appears
   - Click X → Confirm
   - Session terminated, memory freed

---

### Issue: Can't attach to existing session

**Symptoms:**
- Click ticket card
- Terminal doesn't open
- No error message

**Causes:**
1. Session doesn't exist in tmux
2. Session name mismatch
3. tmux not responding

**Solutions:**

```bash
# 1. Check if session exists
tmux has-session -t daesh-BUSI-1234
echo $?
# 0 = exists, 1 = doesn't exist

# 2. If exists, try manual attach
tmux attach-session -t daesh-BUSI-1234

# 3. If manual attach fails, kill and recreate
tmux kill-session -t daesh-BUSI-1234
# Then create new session via UI

# 4. If tmux not responding, restart tmux server
tmux kill-server
# CAUTION: This kills ALL tmux sessions
```

---

### Issue: Session created but terminal doesn't show output

**Symptoms:**
- Terminal opens
- Cursor visible
- No prompt or output

**Causes:**
1. Claude Code CLI not starting
2. tmux session frozen
3. WebSocket not connected

**Solutions:**

1. **Check backend logs:**
   - Look for errors in terminal running `npm run dev:backend`
   - Should see: `[Terminal] Created session for ...`

2. **Check browser console:**
   - Should see: `[Socket] Connected`
   - Should see: `[Terminal] Data received`

3. **Detach and reattach:**
   - Click 🔓 Detach
   - Click card again to reattach

4. **Kill and recreate:**
   - Click ❌ Kill
   - Click card again to create fresh session

---

## Display Issues

### Issue: PR status showing "Unknown"

**Symptoms:**
- Added PR via URL
- Status badge shows "Unknown" (gray)

**Causes:**
1. GitHub CLI not authenticated
2. PR doesn't exist
3. No access to repository
4. Rate limit exceeded

**Solutions:**

```bash
# 1. Check GitHub CLI auth
gh auth status
# Should show: ✓ Logged in to github.com

# If not authenticated:
gh auth login

# 2. Test PR access manually
gh pr view 123 --repo owner/repo
# Should show PR details

# 3. Check rate limit
gh api rate_limit
# Should show remaining requests

# 4. Refresh status in UI
# Click 🔄 icon on PR card
```

---

### Issue: Health Monitor has transparent background

**Symptoms:**
- Click 🏥 Health icon
- Panel appears but text hard to read
- Background not solid

**Solution:**

This was fixed in recent version. Update to latest:

```bash
git pull origin main
npm run setup
npm run dev
```

If issue persists, check `frontend/src/components/HealthMonitor.svelte`:

```css
.health-panel {
  background: #0D1117;  /* Should be solid, not transparent */
}
```

---

### Issue: Terminal text unreadable (colors wrong)

**Symptoms:**
- Terminal background wrong color
- Text colors don't match theme
- ANSI colors broken

**Solutions:**

1. **Check xterm.js theme in `frontend/src/components/Terminal.svelte`:**

```typescript
const terminal = new Terminal({
  theme: {
    background: '#1a1a1a',  // Dark background
    foreground: '#d4d4d4',  // Light text
    cursor: '#ffffff',
    selection: '#4a4a4a'
  }
});
```

2. **Check terminal font:**
   - Should use monospace font
   - Recommended: Menlo, Monaco, Courier New

3. **Check browser zoom:**
   - Reset to 100%: Cmd+0 (macOS) or Ctrl+0 (Windows/Linux)

---

## Performance Issues

### Issue: App feels slow, memory usage high

**Symptoms:**
- Slow UI interactions
- Health Monitor shows >90% memory usage
- Many Claude processes in Activity Monitor

**Causes:**
- Too many active sessions
- Abandoned sessions not killed
- System low on memory

**Solutions:**

1. **Check session count:**
   - Click 🏥 Health icon
   - View "Active Sessions" count
   - Recommended: <20 sessions

2. **Kill unused sessions:**
   ```bash
   # List all sessions
   tmux ls
   
   # Kill specific session
   tmux kill-session -t daesh-BUSI-1234
   
   # Or use UI: Click ❌ Kill on each card
   ```

3. **Kill all sessions (nuclear option):**
   ```bash
   tmux kill-server
   # CAUTION: Kills ALL sessions, loses all context
   ```

4. **Restart app:**
   - Stop backend and frontend
   - Start again: `npm run dev`

5. **Restart system:**
   - If memory doesn't free up
   - Last resort

**For detailed memory diagnostics, see [TROUBLESHOOTING_MEMORY.md](TROUBLESHOOTING_MEMORY.md)**

---

### Issue: Terminal scrolling laggy

**Symptoms:**
- Terminal output slow to appear
- Scrolling not smooth
- High CPU usage

**Causes:**
1. Massive output (MB of data)
2. xterm.js buffer overflow
3. Browser tab not focused

**Solutions:**

1. **Limit output:**
   ```bash
   # Add | head to limit lines
   ls -la | head -100
   
   # Or redirect to file
   command > output.txt
   tail output.txt
   ```

2. **Clear terminal:**
   - Cmd+K or Ctrl+L to clear
   - Or type: `clear`

3. **Detach and reattach:**
   - Click 🔓 Detach
   - Terminal closes, buffer resets
   - Click card to reattach

---

## Integration Issues

### Issue: Jira CLI shows "No result found for given query"

**Symptoms:**
```bash
$ jira sprint list
No result found for given query in project "BUSI"
```

**Causes:**
1. Not authenticated
2. Wrong project key
3. No permissions

**Solutions:**

```bash
# 1. Re-authenticate
jira init
# Follow prompts

# 2. Test authentication
jira me
# Should show: Logged in as: your-email@example.com

# 3. Test query with explicit project
jira sprint list --project BUSI

# 4. Check permissions
# Contact Jira admin if no access to project
```

---

### Issue: GitHub CLI shows "authentication required"

**Symptoms:**
```bash
$ gh pr list
To get started with GitHub CLI, please run:  gh auth login
```

**Solution:**

```bash
# Authenticate
gh auth login

# Follow prompts:
# - Account: GitHub.com
# - Protocol: HTTPS
# - Authenticate: Browser

# Test
gh auth status
# Should show: ✓ Logged in to github.com

gh pr list
# Should show PRs (if in git repo)
```

---

### Issue: Snowflake CLI prompts for password repeatedly

**Symptoms:**
- `snow sql` command prompts for password
- Browser SSO not working

**Solution:**

Ensure `externalbrowser` authenticator is configured:

```bash
# Check config
cat ~/.snowflake/config.toml

# Should have:
# [connections.shared_vault]
# authenticator = "externalbrowser"

# If not, reconfigure
snow connection add
# Select "externalbrowser" for authenticator
```

---

## Cost Tracking Issues

### Issue: Cost tracking shows $0.00

**Symptoms:**
- "My Usage" shows $0.00 / 0 tokens
- Today and This Month both $0.00

**Causes:**
1. AWS CLI not configured
2. No Bedrock access
3. Wrong CloudWatch log group
4. Wrong identity filter
5. No usage yet today

**Solutions:**

```bash
# 1. Test AWS access
aws sts get-caller-identity
# Should show your AWS account

# 2. Check Bedrock access
aws bedrock list-foundation-models
# Should return list of models

# 3. Verify log group exists
aws logs describe-log-groups --log-group-name-prefix /aws/bedrock
# Should show: /aws/bedrock/model-invocation-logs

# 4. Update backend/.env with correct identity
echo "AWS_IDENTITY_FILTER=your-iam-username" >> backend/.env
# Restart backend

# 5. Use Claude, wait 5-10 minutes, refresh
```

**Finding Your IAM Username:**

```bash
aws sts get-caller-identity

# Output:
# "Arn": "arn:aws:iam::123456789:user/your-iam-username"
#                                        ^^^^^^^^^^^^^^^^
# Use this value for AWS_IDENTITY_FILTER
```

---

### Issue: Cost seems too high

**Symptoms:**
- Cost shows $150+ for a day
- Token count very high

**Causes:**
1. Not using prompt caching effectively
2. Calculation error (fixed in recent version)

**Solutions:**

1. **Check token breakdown (hover cost tooltip):**
   - Should be 80-90% cache reads (cheap)
   - If mostly base input: Not reusing context

2. **Update to latest version:**
   ```bash
   git pull origin main
   npm run setup
   npm run dev
   ```

3. **Optimize usage:**
   - Load documentation once, ask multiple questions
   - Use detach (not kill) to preserve context
   - Reuse sessions

**Expected Distribution (Optimized):**
- Base Input: 1-2%
- Cache Reads: 85-90% ← Most tokens (cheap!)
- Cache Writes: 8-12%
- Output: 1-2%

---

### Issue: Cost seems too low

**Symptoms:**
- Used Claude extensively but cost shows <$1

**Causes:**
1. CloudWatch logs delayed (5-10 min)
2. Identity filter too narrow
3. Logs not being written

**Solutions:**

1. **Wait 10 minutes:**
   - CloudWatch logs delayed
   - Refresh after waiting

2. **Check logs are being written:**
   ```bash
   aws logs tail /aws/bedrock/model-invocation-logs --since 1h
   # Should show recent logs
   ```

3. **Verify identity filter matches logs:**
   ```bash
   aws logs filter-log-events \
     --log-group-name /aws/bedrock/model-invocation-logs \
     --filter-pattern "your-iam-username" \
     --max-items 1
   # Should return at least 1 event
   ```

---

## Terminal Issues

### Issue: tmux copy mode (yellow highlighting) won't exit

**Symptoms:**
- Mouse scrolling in terminal causes yellow highlighting
- Can't copy text with Cmd+C
- Terminal unresponsive

**What is tmux copy mode?**
- tmux feature for selecting/copying text
- Triggered by scrolling in certain configurations

**Solutions:**

1. **Exit copy mode:**
   - Press `q`
   - Or press `Escape`
   - Or press `Ctrl+c`

2. **Scroll to bottom:**
   - Keep scrolling down
   - Copy mode auto-exits at current prompt

3. **Click outside terminal:**
   - Click browser window outside terminal area
   - Click back in terminal

4. **Use browser scrollbar:**
   - Scroll using right-edge scrollbar (not inside terminal)
   - Avoids triggering tmux copy mode

**Prevention:**

Configure tmux to disable copy mode on scroll (optional):

```bash
# Add to ~/.tmux.conf
set -g mouse off

# Reload config
tmux source-file ~/.tmux.conf
```

**Note:** This disables mouse support in tmux entirely.

---

### Issue: Can't paste into terminal

**Symptoms:**
- Cmd+V (macOS) or Ctrl+V (Windows/Linux) doesn't work
- Paste menu item grayed out

**Solution:**

Use browser paste:
- Right-click inside terminal → Paste
- Or use keyboard shortcut (depends on browser)

**xterm.js limitation:**
- Browser security prevents direct clipboard access
- Right-click paste usually works

---

### Issue: Terminal shows garbled text or broken characters

**Symptoms:**
- Special characters don't render
- Box characters instead of lines
- Emoji broken

**Causes:**
1. Font doesn't support characters
2. Terminal encoding wrong

**Solutions:**

1. **Check font has character support:**
   - Recommended: Menlo, Monaco, SF Mono (macOS)
   - Install font if missing

2. **Check encoding:**
   - Should be UTF-8
   - `echo $LANG` → should show `en_US.UTF-8`

3. **Restart terminal:**
   - Detach and reattach
   - Or kill and recreate

---

## Getting More Help

### Check Logs

**Backend logs:**
- Terminal running `npm run dev:backend`
- Shows API calls, tmux commands, errors

**Frontend logs:**
- Browser DevTools → Console
- Shows WebSocket events, component errors

### Enable Debug Mode

**Backend:**

```typescript
// backend/src/index.ts
// Add debug logs
console.log('[DEBUG]', ...);
```

**Frontend:**

```typescript
// frontend/src/components/SprintBoard.svelte
$: console.log('[DEBUG] tickets:', $tickets);
```

### Useful Commands

```bash
# List all tmux sessions
tmux ls

# Attach to session manually
tmux attach-session -t daesh-BUSI-1234

# View session buffer
tmux capture-pane -t daesh-BUSI-1234 -p

# Kill specific session
tmux kill-session -t daesh-BUSI-1234

# Kill all sessions
tmux kill-server

# Check process usage
ps aux | grep claude
ps aux | grep node
ps aux | grep tmux

# Check port usage
lsof -i :3001
lsof -i :5173
```

### Ask Claude Code

You can ask Claude Code directly:

```
"Why isn't my session attaching?"
"How do I fix the cost tracking?"
"Explain the abandoned session icon"
```

---

## Additional Resources

- **Memory/Performance Issues:** See [TROUBLESHOOTING_MEMORY.md](TROUBLESHOOTING_MEMORY.md) for detailed diagnostics
- **Architecture Questions:** See [ARCHITECTURE.md](ARCHITECTURE.md)
- **Development Issues:** See [DEVELOPMENT.md](DEVELOPMENT.md)
- **Complete Feature Docs:** See [USAGE.md](USAGE.md)

---

## Still Stuck?

1. **Check [APP_SPEC.md](APP_SPEC.md)** for detailed development history
2. **Review [ARCHITECTURE.md](ARCHITECTURE.md)** for system design details
3. **Open an issue** on GitHub with:
   - Steps to reproduce
   - Expected vs. actual behavior
   - Screenshots (if UI issue)
   - Backend logs
   - Browser console errors

---

> **💡 Using with Claude Code:** Ask troubleshooting questions!
> 
> Try: "My sessions aren't persisting, what should I check?", "Cost tracking shows $0, help me debug", "Terminal is laggy, how do I fix it?"
