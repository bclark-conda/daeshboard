# dAEshboard Troubleshooting Guide

## System Freeze / High Memory Usage Investigation

This guide helps diagnose whether dAEshboard is causing system freezes or high memory usage on your MacBook.

---

## Quick Diagnostic Steps

### 1. Check Current State

```bash
# Quick status check
ps aux | grep -E "(node|tmux|claude)" | grep -v grep
tmux ls
```

### 2. Memory Snapshot

```bash
# Get total memory usage for app-related processes
ps aux | grep -E "(node|tmux|claude)" | grep -v grep | awk '{sum+=$6} END {print "Total Memory: "sum/1024" MB"}'

# System memory
sysctl hw.memsize | awk '{print "Total RAM: "$2/1073741824" GB"}'
vm_stat | perl -ne '/page size of (\d+)/ and $size=$1; /Pages\s+([^:]+)[^\d]+(\d+)/ and printf("%-16s % 16.2f MB\n", "$1:", $2 * $size / 1048576);'
```

---

## Built-in Monitoring Tools

### 1. Real-time Monitor (Recommended)

Run this script to continuously monitor dAEshboard's resource usage:

```bash
cd ~/Github/daeshboard
./monitor-app.sh
```

**What it monitors:**
- Node process count and memory
- tmux session count and memory
- Claude instance count and memory
- System memory pressure
- Alerts when memory exceeds 4GB

**Output example:**
```
[2026-04-28 10:45:32] Node:3(412MB) tmux:0(0MB) Claude:1(524MB) | Total:936MB | tmux-sessions:0 | mem-free:45%
```

**To log to file only:**
```bash
./monitor-app.sh 5 > /dev/null  # Runs in background, only logs
```

**To analyze logs later:**
```bash
tail -100 ~/.daeshboard/monitoring.log
grep "HIGH MEMORY" ~/.daeshboard/monitoring.log
```

### 2. Health Monitor UI

The app now includes a built-in health monitor in the header:

- **Icon button** shows current memory usage
- **Badge** appears when warnings are detected
- **Click to expand** for detailed metrics:
  - System memory bar
  - Per-process memory breakdown
  - Active tmux sessions list
  - Top node processes
- **Auto-refresh** option (5-second intervals)

**Recommended workflow:**
1. Enable auto-refresh when experiencing issues
2. Leave it open while using the app
3. Watch for warnings or memory spikes
4. Take screenshots of anomalies

---

## Cleanup Tools

### Automatic Cleanup Script

```bash
cd ~/Github/daeshboard
./cleanup-orphans.sh
```

**What it cleans:**
- Orphaned tmux sessions (no browser connected)
- Orphaned node processes from dAEshboard
- Claude processes in worktrees (with confirmation)

**Safe to run anytime** - only targets dAEshboard-related processes.

### Manual Cleanup Commands

```bash
# Kill all dAEshboard tmux sessions
tmux ls | grep daeshboard | cut -d: -f1 | xargs -I {} tmux kill-session -t {}

# Kill dAEshboard node processes
ps aux | grep "[n]ode.*daeshboard" | awk '{print $2}' | xargs kill

# Kill orphaned Claude processes (be careful - may include active sessions)
ps aux | grep "[c]laude" | grep -E "DATA-[0-9]+" | awk '{print $2}' | xargs kill
```

---

## Diagnosing Memory Leaks

### Hypothesis Testing

#### Test 1: Baseline (No App)
1. **Reboot** your laptop
2. **Before starting dAEshboard**, capture baseline:
   ```bash
   vm_stat | grep "Pages free"
   ps aux | wc -l  # Total process count
   ```
3. Note the values

#### Test 2: App Idle
1. Start dAEshboard: `cd ~/Github/daeshboard && npm run dev`
2. Open browser to http://localhost:5173
3. **Do NOT open any terminals or tickets**
4. Wait 10 minutes
5. Check memory:
   ```bash
   ps aux | grep -E "[n]ode.*daeshboard" | awk '{sum+=$6} END {print sum/1024" MB"}'
   ```
6. If memory > 1GB: **App has idle memory leak**

#### Test 3: Single Terminal
1. Start app, open **one ticket**, launch Claude terminal
2. Let it run for 30 minutes
3. Check memory every 5 minutes:
   ```bash
   watch -n 300 'ps aux | grep -E "(node|claude)" | grep -v grep | awk "{sum+=\$6} END {print sum/1024\" MB\"}"'
   ```
4. If memory grows continuously (e.g., 500MB → 800MB → 1.2GB): **Terminal/PTY memory leak**

#### Test 4: Multiple Sessions
1. Open 5 different tickets
2. Launch Claude in each
3. Let them idle (don't interact)
4. Monitor with `./monitor-app.sh` for 1 hour
5. If total memory > 8GB: **Session accumulation issue**

#### Test 5: Laptop Sleep/Wake
1. Start app with 3 active terminals
2. **Close laptop lid** for 10 minutes
3. **Wake laptop**
4. Check sessions:
   ```bash
   tmux ls | wc -l
   ps aux | grep "[c]laude" | wc -l
   ```
5. If sessions doubled or processes hung: **Sleep/wake bug**

---

## Known MacOS System Issues

### Memory Pressure vs. Free Memory

MacOS uses "memory pressure" not "free memory" to manage resources:

```bash
# Check memory pressure (more reliable than free RAM)
memory_pressure
```

**Interpret results:**
- `System-wide memory free percentage: 60%+` = Healthy
- `System-wide memory free percentage: 30-60%` = Normal
- `System-wide memory free percentage: <30%` = High pressure
- Any "swap used" = System struggling

**Important:** MacOS aggressively uses all available RAM. Having "low free memory" is normal. Only worry if:
1. Memory pressure is critical, OR
2. Swap usage is high, OR
3. System becomes unresponsive

### Check for Other Culprits

```bash
# Top memory consumers (all processes)
ps aux | sort -k 4 -r | head -20

# Common memory hogs
ps aux | grep -E "(Chrome|Electron|Docker|Slack)" | awk '{sum+=$6} END {print sum/1024" MB"}'
```

**Common causes of Mac freezes unrelated to dAEshboard:**
- Chrome with 100+ tabs
- Docker Desktop with large containers
- Time Machine backup running
- Spotlight indexing
- iCloud Photo Library syncing
- macOS Ventura/Sonoma bugs with external displays

---

## Evidence Collection for Bug Reports

If you determine the app IS causing issues, collect this evidence:

### 1. Before Freeze Snapshot

```bash
# Run these BEFORE a freeze occurs (while app is running)
ps aux | grep -E "(node|tmux|claude)" | grep -v grep > ~/Desktop/daeshboard-processes.txt
tmux ls > ~/Desktop/daeshboard-sessions.txt
vm_stat > ~/Desktop/system-memory.txt
memory_pressure > ~/Desktop/memory-pressure.txt
```

### 2. Monitoring Log

```bash
# Let this run for at least 1 hour before a freeze
./monitor-app.sh 10 &  # Monitor every 10 seconds
# After freeze (or near-freeze), send the log:
tail -500 ~/.daeshboard/monitoring.log > ~/Desktop/daeshboard-monitor.log
```

### 3. Health Monitor Screenshots

- Open Health Monitor UI
- Enable auto-refresh
- When memory spikes, take screenshot
- Note the timestamp and what you were doing

### 4. System Report

```bash
# macOS system diagnostics
system_profiler SPHardwareDataType SPSoftwareDataType > ~/Desktop/system-info.txt

# Active processes summary
top -l 1 -n 20 -o mem > ~/Desktop/top-processes.txt
```

---

## Preventive Measures

### 1. Session Limits

Set a personal limit on concurrent terminal sessions:
- **Recommended max:** 5 active sessions at once
- Use "Detach All" before closing laptop lid
- Use "Kill All" at end of workday

### 2. Regular Cleanup

Add to your end-of-day routine:
```bash
cd ~/Github/daeshboard
./cleanup-orphans.sh
```

### 3. Monitor Trends

Check weekly:
```bash
# How many orphaned sessions accumulated this week?
tmux ls 2>/dev/null | wc -l

# Review monitoring logs for patterns
grep "HIGH MEMORY" ~/.daeshboard/monitoring.log | tail -20
```

### 4. Update Node/tmux

Ensure you're on latest stable versions:
```bash
brew upgrade node tmux
node --version  # Should be 24.x
tmux -V         # Should be 3.x
```

---

## Performance Baselines

### Expected Memory Usage (Healthy)

| State | Node | tmux | Claude | Total |
|-------|------|------|--------|-------|
| App idle (no tickets) | 200-400MB | 0MB | 0MB | 200-400MB |
| 1 active terminal | 250-450MB | 10-20MB | 400-600MB | 650-1.1GB |
| 5 active terminals | 300-500MB | 40-60MB | 2-3GB | 2.3-3.6GB |
| 5 detached sessions | 300-500MB | 40-60MB | 0MB | 340-560MB |

### Warning Thresholds

- **Single node process** > 1GB: Investigate
- **Total app memory** > 4GB: Warning
- **Total app memory** > 8GB: Critical
- **tmux sessions** > 20: Cleanup needed
- **System memory pressure** < 30%: Address immediately

---

## Isolating the Issue

### Is it tmux?

```bash
# Test WITHOUT tmux (requires code change)
# In backend/src/services/pty.ts, comment out tmux creation

# Then monitor just node-pty memory usage
ps aux | grep "[n]ode.*daeshboard" | awk '{print $6/1024" MB"}'
```

If memory issues disappear → tmux is the culprit

### Is it Claude Code CLI?

```bash
# Test WITHOUT auto-starting Claude
# In frontend: Don't launch any terminals, just view tickets/summaries

# Monitor for 1 hour
./monitor-app.sh 60
```

If memory stays stable → Claude CLI is the culprit

### Is it node-pty?

```bash
# Check for node-pty known issues
npm ls node-pty
# Should be 1.2.0-beta.12 for Node 24 compatibility

# Check for rebuild issues
cd backend && npm rebuild node-pty
```

### Is it WebSocket connections?

Check browser dev console (F12) for:
- WebSocket connection errors
- Memory leaks in xterm.js
- Uncleared intervals/timers

---

## Reporting Findings

If you confirm the app is causing freezes, open a GitHub issue with:

1. **System specs:**
   - macOS version
   - RAM amount
   - Node/npm/tmux versions

2. **Reproduction steps:**
   - Exact sequence that causes the freeze
   - How long until freeze occurs

3. **Evidence files:**
   - `daeshboard-monitor.log`
   - Health Monitor screenshots
   - Process/memory snapshots

4. **Test results:**
   - Which hypothesis tests you ran
   - What memory usage you observed

---

## Quick Decision Tree

```
Laptop froze?
├─ Is dAEshboard running? NO → Not the app
│  └─ YES ↓
├─ Open Activity Monitor (Cmd+Space → "Activity Monitor")
│  └─ Sort by Memory ↓
├─ Is "node" or "Claude" in top 5? NO → Not the app
│  └─ YES ↓
├─ How much memory total?
│  ├─ < 2GB → Probably not the cause (normal usage)
│  ├─ 2-4GB → Possible contributor (test with baseline)
│  └─ > 4GB → Likely the cause (collect evidence)
```

---

## Contact & Support

If you determine the app is causing system instability:

1. **Stop using immediately** until diagnosed
2. Run `./cleanup-orphans.sh` to clear state
3. Collect evidence using scripts above
4. Open GitHub issue: https://github.com/anaconda/daeshboard/issues
5. Attach evidence files and monitoring logs

**Do NOT continue using the app if it's causing freezes** - your work is more important than the tool.
