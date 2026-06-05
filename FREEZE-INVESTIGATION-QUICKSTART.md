# Laptop Freeze Investigation - Quick Start Guide

## Is dAEshboard Causing Your Laptop to Freeze?

Follow these steps to find out with confidence.

---

## ⚡ Right Now (5 minutes)

### 1. Start Monitoring
```bash
cd ~/Github/daeshboard
./monitor-app.sh &
```
**What this does:** Tracks memory usage every 5 seconds to `~/.daeshboard/monitoring.log`

### 2. Check Current State
Open the app (http://localhost:5173) and click the **bar chart icon** in the top-right header.

**Look for:**
- Total app memory > 4GB = Warning
- Total app memory > 8GB = Critical
- Warning badges on the icon

### 3. Baseline Check
```bash
# How much memory is the app using right now?
ps aux | grep -E "(node|claude|tmux)" | grep -v grep | awk '{sum+=$6} END {print sum/1024"MB"}'
```

**Expected values:**
- App idle: 200-500MB
- 1 active terminal: 650-1100MB  
- 5 active terminals: 2300-3600MB

**If your value is 2x these numbers → Problem detected**

---

## 📊 Next 48 Hours (Continuous)

### Leave Monitoring Running
The `monitor-app.sh` script is now running in background. It will log continuously.

### When a Freeze Happens

**Immediately after recovery, run:**
```bash
cd ~/Github/daeshboard
./capture-evidence.sh
```

This creates a folder on your Desktop with:
- Memory snapshots
- Process lists
- Monitoring logs
- System state

---

## 🔍 Quick Diagnosis (10 minutes)

### Test: Is dAEshboard the culprit?

**Step 1: Check the logs**
```bash
tail -50 ~/.daeshboard/monitoring.log
```

Look for the **last entry before the freeze**:
- If it shows Total > 6GB → dAEshboard likely at fault
- If it shows Total < 2GB → Not dAEshboard

**Step 2: Check Activity Monitor**
1. Press `Cmd+Space`, type "Activity Monitor"
2. Click "Memory" tab to sort by memory usage
3. Look at top 5 processes

**Common non-dAEshboard culprits:**
- Chrome Helper (multiple) using 5-10GB → Chrome is the issue
- Docker using 3-5GB → Docker is the issue
- kernel_task using lots of CPU → macOS thermal throttling
- WindowServer high → Display/graphics issue

---

## 🧪 Controlled Test (1 hour)

To definitively prove whether it's the app:

### Test A: No Terminals
1. Start dAEshboard
2. Browse tickets and summaries only
3. **DO NOT launch any Claude terminals**
4. Use for 1 hour

**If no freeze → Terminal/Claude sessions are the issue**

### Test B: Single Terminal
1. Start dAEshboard  
2. Open ONE ticket, launch Claude
3. Leave it idle for 1 hour
4. Watch the Health Monitor

**If memory grows continuously (e.g., 1GB → 2GB → 3GB) → Memory leak**

---

## ✅ Verdict Decision Tree

```
Did your laptop freeze?
├─ Was dAEshboard running? NO → Not the app ✓
│  └─ YES ↓
│
├─ Check ~/Desktop/daeshboard-evidence-*/SUMMARY.txt
│  └─ Total app memory at time of freeze:
│     ├─ < 2GB → Probably NOT dAEshboard ✓
│     ├─ 2-4GB → Maybe, need more testing ⚠️
│     └─ > 6GB → Likely dAEshboard ❌
│
└─ Controlled Test A (No Terminals) result:
   ├─ Froze anyway → NOT dAEshboard ✓
   └─ No freeze → dAEshboard terminals are the issue ❌
```

---

## 🛠️ Immediate Fixes

### If dAEshboard IS Causing Freezes:

**Temporary workarounds:**
```bash
# 1. Clean up orphaned sessions (run daily)
cd ~/Github/daeshboard && ./cleanup-orphans.sh

# 2. Limit concurrent sessions to 2-3 max

# 3. Kill sessions when done, don't just detach
#    (Use "Kill All" button in app header)

# 4. Restart app every 2-3 hours
#    (Ctrl+C in terminal, npm run dev again)
```

**Report the issue:**
- Open GitHub issue: https://github.com/anaconda/daeshboard/issues
- Attach: `~/Desktop/daeshboard-evidence-*/SUMMARY.txt`
- Include: Steps to reproduce, how many sessions when freeze occurred

### If dAEshboard is NOT the Culprit:

**Common Mac freeze fixes:**

1. **Chrome using too much memory:**
   ```bash
   # Check Chrome's memory usage
   ps aux | grep Chrome | awk '{sum+=$6} END {print sum/1024"MB"}'
   ```
   Fix: Quit Chrome, restart with fewer tabs, use Safari for some tasks

2. **Docker Desktop:**
   ```bash
   docker stats --no-stream
   ```
   Fix: Quit Docker when not needed, increase Docker memory limit

3. **Time Machine backing up:**
   ```bash
   tmutil stopbackup  # Stop current backup
   ```
   Fix: Schedule backups for non-work hours

4. **Low disk space:**
   ```bash
   df -h
   ```
   Fix: Free up at least 20GB

5. **macOS bugs:**
   - Update to latest macOS patch
   - Reset SMC: Shut down, hold Shift+Control+Option+Power for 10 sec
   - Reset NVRAM: Restart, hold Cmd+Option+P+R until you hear startup sound twice

---

## 📋 Daily Best Practices

To prevent memory accumulation:

**End of day:**
```bash
cd ~/Github/daeshboard && ./cleanup-orphans.sh
```

**Before closing laptop:**
- Click "Kill All" in app header, OR
- Quit app completely (close browser, Ctrl+C in terminal)

**Session limits:**
- Max 5 concurrent terminals open
- Kill sessions when done with ticket

---

## 📞 Need Help?

1. Review detailed guide: `~/Github/daeshboard/TROUBLESHOOTING.md`
2. Check monitoring summary: `~/Github/daeshboard/MONITORING_SUMMARY.md`
3. Open GitHub issue with evidence folder

---

## Quick Commands Cheat Sheet

```bash
# Start monitoring (background)
cd ~/Github/daeshboard && ./monitor-app.sh &

# Current app memory usage
ps aux | grep -E "(node|claude|tmux)" | grep -v grep | awk '{sum+=$6} END {print sum/1024"MB"}'

# Capture evidence after freeze
cd ~/Github/daeshboard && ./capture-evidence.sh

# Clean up orphaned processes
cd ~/Github/daeshboard && ./cleanup-orphans.sh

# View recent monitoring log  
tail -50 ~/.daeshboard/monitoring.log

# System memory check
memory_pressure

# Top memory hogs (all apps)
ps aux | sort -k 4 -r | head -10
```

---

## Expected Timeline

- **Day 1-2:** Monitoring runs, collect baseline data
- **If freeze occurs:** Capture evidence immediately
- **Day 3:** Review logs, run controlled tests
- **By Day 4:** Clear verdict on root cause

**Most important:** Don't wait for a freeze to happen. Start monitoring NOW so you have data when it does.
