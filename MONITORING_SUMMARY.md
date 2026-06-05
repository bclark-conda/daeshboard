# dAEshboard Monitoring & Freeze Investigation Summary

**System:** MacBook Pro with 48GB RAM  
**Current Status:** ~4.5GB free, ~20.5GB active, ~17GB inactive  
**dAEshboard Memory:** ~2.7GB (Node: ~900MB, Claude: ~524MB, tmux: minimal)

---

## Tools Installed for Monitoring

### 1. Real-time CLI Monitor
**Location:** `~/Github/daeshboard/monitor-app.sh`

**Usage:**
```bash
cd ~/Github/daeshboard
./monitor-app.sh          # Default: 5-second intervals
./monitor-app.sh 10       # Custom: 10-second intervals
```

**Logs to:** `~/.daeshboard/monitoring.log`

**Features:**
- Tracks Node, tmux, Claude process counts and memory
- Counts active tmux sessions
- Monitors system memory pressure
- Alerts when total app memory exceeds 4GB
- Timestamps every entry

**When to use:**
- When you notice system slowdown
- Before/during suspected freeze
- Leave running in background while using app
- Review logs after a freeze to see memory trend

---

### 2. Cleanup Script
**Location:** `~/Github/daeshboard/cleanup-orphans.sh`

**Usage:**
```bash
cd ~/Github/daeshboard
./cleanup-orphans.sh
```

**What it cleans:**
- Orphaned tmux sessions (detached but no browser connection)
- Node processes from dAEshboard that are hanging
- Claude processes in worktrees (with confirmation)

**When to use:**
- After a crash/freeze
- End of workday cleanup
- When you notice high memory usage
- Before closing your laptop for the day

**Safe to run:** Only targets dAEshboard-related processes, interactive confirmations

---

### 3. In-App Health Monitor
**Location:** Top-right of app header (bar chart icon)

**Features:**
- Real-time memory usage badge
- Expandable panel with detailed metrics:
  - System memory bar (visual percentage)
  - Node/tmux/Claude memory breakdown
  - Active tmux session list
  - Top 5 node processes by memory
- Warning badges when thresholds exceeded
- Auto-refresh toggle (5-second intervals)
- Manual refresh button

**When to use:**
- Keep open during normal work to establish baseline
- Enable auto-refresh when investigating issues
- Take screenshots of warnings/spikes
- Monitor during session-heavy workflows

---

## Current State Analysis

### Your System Right Now:
- **Total RAM:** 48GB
- **Active Memory:** 20.5GB (43%)
- **Free Memory:** 4.5GB (9%)
- **Inactive Memory:** 17GB (can be reclaimed)

**Verdict:** System is healthy. MacOS aggressively uses RAM for caching.

### dAEshboard Footprint:
- **Node processes:** ~900MB (frontend, backend, tooling)
- **Claude Code CLI:** ~524MB (1 active instance)
- **tmux:** 0MB (no sessions running currently)
- **Total:** ~2.7GB

**Verdict:** Normal for 1 active Claude session. No memory leak detected.

---

## Investigation Strategy

### Phase 1: Establish Baseline (Do This First)
1. **Start fresh after reboot**
2. **Before opening dAEshboard:**
   ```bash
   vm_stat | grep "Pages free" > ~/Desktop/baseline-before.txt
   ps aux | wc -l >> ~/Desktop/baseline-before.txt
   ```
3. **Start dAEshboard, use for 2 hours normally**
4. **Every 30 minutes, log state:**
   ```bash
   echo "$(date): $(ps aux | grep -E '[n]ode.*daeshboard' | awk '{sum+=$6} END {print sum/1024"MB"}')" >> ~/Desktop/usage-log.txt
   ```
5. **If freeze occurs, immediately after recovery:**
   ```bash
   ps aux | grep -E "(node|tmux|claude)" > ~/Desktop/freeze-snapshot.txt
   vm_stat > ~/Desktop/freeze-memory.txt
   cat ~/.daeshboard/monitoring.log | tail -100 > ~/Desktop/freeze-monitor.txt
   ```

### Phase 2: Controlled Testing
If freezes continue, test in isolation:

**Test A: App Only (No Terminals)**
- Start dAEshboard
- Browse tickets, view summaries
- DO NOT launch any Claude terminals
- Use for 2 hours
- If no freeze → Terminal/Claude is the issue

**Test B: Single Terminal**
- Start dAEshboard
- Open ONE ticket, launch Claude
- Leave idle for 1 hour
- Monitor memory every 10 minutes:
  ```bash
  ./monitor-app.sh 600 &  # 10-minute intervals
  ```
- If memory grows continuously (e.g., 1GB → 2GB → 3GB) → Memory leak

**Test C: Multiple Sessions**
- Open 5 tickets, launch Claude in each
- Let them idle (no interaction)
- Monitor with `./monitor-app.sh` for 1 hour
- If total > 8GB → Session accumulation bug

**Test D: Sleep/Wake Cycle**
- Start app with 3 active sessions
- Close laptop lid for 30 minutes
- Wake laptop
- Check session count: `tmux ls | wc -l`
- If sessions doubled or hung → Sleep/wake bug

### Phase 3: Isolate Other Culprits
Your Mac might be freezing for reasons unrelated to dAEshboard:

```bash
# Check for other memory hogs
ps aux | sort -k 4 -r | head -20

# Common suspects
ps aux | grep -E "(Chrome|Slack|Docker)" | awk '{sum+=$6} END {print sum/1024"MB"}'
```

**Common non-dAEshboard freeze causes:**
- Chrome with 100+ tabs (can use 10-20GB alone)
- Docker Desktop with large containers
- macOS Time Machine backing up
- Spotlight indexing
- iCloud Photos syncing large library
- macOS Ventura/Sonoma bugs (especially with external displays)

---

## Memory Thresholds

### Expected Usage (Healthy)
| Scenario | Node | tmux | Claude | Total |
|----------|------|------|--------|-------|
| App idle | 200-400MB | 0MB | 0MB | <500MB |
| 1 terminal | 250-450MB | 10-20MB | 400-600MB | 650-1.1GB |
| 3 terminals | 280-470MB | 25-40MB | 1.2-1.8GB | 1.5-2.3GB |
| 5 terminals | 300-500MB | 40-60MB | 2-3GB | 2.3-3.6GB |

### Warning Levels
- **2-4GB total:** Normal for heavy usage (3-5 active sessions)
- **4-6GB total:** High, but may be OK if all sessions active
- **6-8GB total:** Investigate immediately
- **>8GB total:** Critical, likely memory leak

---

## Action Plan Based on Findings

### If App IS Causing Freezes:

1. **Stop using immediately**
2. Run cleanup: `./cleanup-orphans.sh`
3. Collect evidence:
   - Monitoring logs: `~/.daeshboard/monitoring.log`
   - Process snapshots before/during freeze
   - Health Monitor screenshots
4. Open GitHub issue with:
   - System specs (macOS version, RAM, Node/tmux versions)
   - Reproduction steps
   - Evidence files
   - Test results from Phase 2

5. **Temporary workaround while investigating:**
   - Limit to 2-3 concurrent sessions maximum
   - Use "Kill All" instead of "Detach All"
   - Restart app every 2-3 hours
   - Close app when not actively using

### If App is NOT the Culprit:

1. **Check Activity Monitor** (Cmd+Space → "Activity Monitor")
   - Sort by Memory
   - Look for processes using >5GB
   - Common culprits: Chrome, Electron apps, Docker

2. **Check macOS system issues:**
   ```bash
   # Disk space (low disk can cause freezes)
   df -h
   
   # Console logs for kernel panics
   log show --predicate 'eventMessage contains "panic"' --last 1d
   
   # Check for Spotlight indexing
   sudo mdutil -s /
   ```

3. **Common Mac freeze fixes unrelated to dAEshboard:**
   - Quit Chrome, restart with fewer tabs
   - Disable iCloud Photo Library sync temporarily
   - Stop Time Machine backup: `tmutil stopbackup`
   - Reset SMC (System Management Controller)
   - Update macOS to latest patch

---

## Daily Best Practices

To prevent memory accumulation:

1. **End of day routine:**
   ```bash
   cd ~/Github/daeshboard
   ./cleanup-orphans.sh
   ```

2. **Before closing laptop:**
   - Use "Kill All" button in app header
   - Or quit app completely (Cmd+Q in browser, Ctrl+C in terminal)

3. **Weekly check:**
   ```bash
   # Review monitoring logs for patterns
   grep "HIGH MEMORY" ~/.daeshboard/monitoring.log | tail -20
   
   # Count orphaned sessions
   tmux ls 2>/dev/null | wc -l
   ```

4. **Session limits:**
   - Keep max 5 concurrent terminals open
   - Use "Detach" instead of closing browser tab
   - Kill sessions when done with ticket

---

## Next Steps

### Right Now:
1. ✅ Monitoring tools installed
2. ✅ Health monitor added to UI
3. ✅ Cleanup script ready
4. ⏭️ Start Phase 1: Establish baseline

### During Next 48 Hours:
- [ ] Run `./monitor-app.sh` in background while using app
- [ ] Note any freezes with timestamp
- [ ] Check monitoring log after any freeze
- [ ] Take Health Monitor screenshots if warnings appear

### If Freeze Occurs Again:
1. Check `~/.daeshboard/monitoring.log` for memory spike
2. Run `./cleanup-orphans.sh` 
3. Check Activity Monitor for non-dAEshboard culprits
4. Collect evidence files
5. Report findings

---

## Quick Commands Reference

```bash
# Start monitoring (background, logs to file)
cd ~/Github/daeshboard && ./monitor-app.sh 10 &

# Check current app memory
ps aux | grep -E "(node|claude|tmux)" | grep -v grep | awk '{sum+=$6} END {print sum/1024"MB"}'

# Clean up orphans
cd ~/Github/daeshboard && ./cleanup-orphans.sh

# View recent monitoring log
tail -50 ~/.daeshboard/monitoring.log

# Check system memory pressure
memory_pressure

# Top memory hogs (all processes)
ps aux | sort -k 4 -r | head -10
```

---

## Confidence Level for Root Cause

After implementing these tools, you can determine with high confidence:

**dAEshboard IS the cause if:**
- Monitoring log shows app memory > 6GB before freeze
- Freeze only happens when app is running
- Memory grows continuously even when idle
- Cleanup script recovers 5+ GB after freeze

**dAEshboard is NOT the cause if:**
- App memory stays < 4GB even with 5 sessions
- Freeze happens when app is closed
- Other processes (Chrome, Docker) using more memory
- System memory pressure was already critical before app started

**Inconclusive if:**
- Freeze happened but monitoring wasn't running
- Multiple high-memory apps running simultaneously
- Can't reproduce freeze in controlled testing

In inconclusive cases, continue Phase 1 & 2 testing until you have clear data.
