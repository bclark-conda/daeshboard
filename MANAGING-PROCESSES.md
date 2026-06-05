# Managing Node Processes in dAEshboard

## Understanding the "Many node processes" Warning

When you see this warning in the Health Monitor, it means you have more than 10 node processes running. This is often normal, especially if you have VS Code open.

### Typical Node Process Breakdown

| Source | Expected Count | Normal Memory |
|--------|----------------|---------------|
| **dAEshboard** | 4-6 processes | 300-600MB |
| - Backend (tsx) | 2-3 | 100-200MB |
| - Frontend (Vite) | 1-2 | 100-200MB |
| - Root (concurrently) | 1 | 50-100MB |
| **VS Code** | 5-8 processes | 500-1000MB |
| - Language servers, extensions, etc. | Variable | Variable |
| **Other** | 0-3 | Varies |

**Total Expected:** 9-17 processes using 800-1600MB is completely normal.

---

## When to Take Action

### ✅ Normal (No Action Needed)
- **10-15 processes** with VS Code open
- **Total memory < 2GB**
- All processes accounted for (dAEshboard + VS Code + maybe 1-2 others)

### ⚠️ Investigate
- **15-20 processes** 
- **Total memory 2-4GB**
- Several "Other" processes you don't recognize

### 🚨 Take Action
- **20+ processes**
- **Total memory > 4GB**
- Memory growing continuously
- Many orphaned processes from crashed sessions

---

## How to View What's Running

### Option 1: Health Monitor (In-App)

1. **Open the Health Monitor** - Click the bar chart icon in the app header (top-right)
2. **Check the breakdown**:
   - 🟢 dAEshboard - Should be 4-6 processes, 300-600MB
   - 💻 VS Code - Usually 5-8 processes, 500-1000MB
   - ❓ Other - Should be minimal
3. **Scroll down** to see "Top Node Processes" with PIDs and commands
4. **Enable auto-refresh** to watch in real-time

### Option 2: Terminal (Quick Check)

```bash
# Simple list
ps aux | grep -E "[n]ode" | awk '{printf "PID: %-8s | MEM: %6s MB | %s\n", $2, int($6/1024), $11}'

# With categories and colors (formatted)
cd ~/Github/daeshboard
./manage-processes.sh
```

---

## How to Terminate Processes

### Method 1: Interactive CLI Tool (Recommended)

```bash
cd ~/Github/daeshboard
./manage-processes.sh
```

**Features:**
- Color-coded process list with categories
- Memory usage for each process
- Interactive menu with safe options:
  - [1] Kill a specific PID
  - [2] Kill ALL dAEshboard processes
  - [3] Kill frontend only
  - [4] Kill backend only
  - [5] Restart monitoring scripts
  - [r] Refresh list
  - [q] Quit

**Example workflow:**
```
1. Run ./manage-processes.sh
2. Review the list and identify the process
3. Choose option [1] to kill by PID
4. Enter the PID number
5. Confirm when prompted
```

### Method 2: Manual (Terminal)

#### Kill a specific process:
```bash
# Find the PID first
ps aux | grep -E "[n]ode" | grep "something-specific"

# Kill it
kill <PID>

# Force kill if it won't die
kill -9 <PID>
```

#### Kill all dAEshboard processes:
```bash
# Safe way (asks for confirmation)
cd ~/Github/daeshboard
./cleanup-orphans.sh

# Or manually:
ps aux | grep -E "[n]ode.*daeshboard" | awk '{print $2}' | xargs kill
```

#### Kill only frontend or backend:
```bash
# Frontend (Vite)
ps aux | grep -E "[n]ode.*vite" | awk '{print $2}' | xargs kill

# Backend (tsx)
ps aux | grep -E "[n]ode.*tsx.*daeshboard" | awk '{print $2}' | xargs kill
```

### Method 3: Activity Monitor (GUI)

1. Press `Cmd+Space`, type "Activity Monitor"
2. Click "Memory" tab to sort by memory usage
3. Search for "node" in the filter
4. Select a process
5. Click the (X) button in toolbar
6. Choose "Force Quit" if needed

---

## Common Scenarios

### Scenario 1: VS Code Helper processes using too much memory

**Symptom:** VS Code shows 8+ processes, 2-3GB memory

**Cause:** Language servers, extensions running in Node

**Solution:**
1. **Don't kill VS Code processes** - They're necessary
2. Restart VS Code if memory is extreme:
   - `Cmd+Q` to quit VS Code completely
   - Reopen and reload your workspace
3. Disable unused extensions
4. Or just accept it - VS Code is memory-hungry by design

### Scenario 2: Multiple dAEshboard backends running

**Symptom:** See 2-3 "tsx watch" processes for dAEshboard

**Cause:** 
- Started `npm run dev` multiple times
- Previous instance didn't shut down cleanly
- Hot reload created orphan process

**Solution:**
```bash
cd ~/Github/daeshboard
./manage-processes.sh

# Choose option [2] to kill ALL dAEshboard processes
# Then restart fresh:
npm run dev
```

### Scenario 3: Orphaned esbuild processes

**Symptom:** Multiple "@esbuild/darwin-arm64" processes

**Cause:** Build tool workers that didn't clean up

**Solution:**
```bash
# Kill them safely - they'll restart if needed
ps aux | grep -E "[e]sbuild" | awk '{print $2}' | xargs kill

# Or use the interactive tool:
./manage-processes.sh
# Choose option [1], enter each PID
```

### Scenario 4: Unknown "Other" node processes

**Symptom:** 3-5 processes in "Other" category you don't recognize

**Cause:** Could be:
- Other dev tools (Webpack, Parcel, etc.)
- npm/npx scripts from other projects
- Browser development tools
- Chrome DevTools

**Solution:**
1. **Check the full command**:
   ```bash
   ps aux | grep -E "[n]ode" | grep -v -E "(daeshboard|Code Helper)"
   ```

2. **Identify the process** - Look for project paths or tool names

3. **If it's not yours** - Safe to investigate:
   ```bash
   lsof -p <PID>  # See what files it has open
   ```

4. **Kill if truly orphaned**:
   ```bash
   kill <PID>
   ```

---

## Safety Notes

### Safe to Kill:
- ✅ Old dAEshboard processes (if you've restarted the app)
- ✅ Orphaned esbuild workers
- ✅ Orphaned monitoring scripts
- ✅ Node processes from closed projects

### Be Careful:
- ⚠️ VS Code Helper processes (might lose unsaved work)
- ⚠️ Active dAEshboard backend (will disconnect terminals)
- ⚠️ Claude Code processes (will terminate Claude sessions)

### Never Kill:
- 🚫 System node processes (rare, but check if owned by root)
- 🚫 Processes you can't identify (research first)

---

## Preventing Process Accumulation

### Daily Habits:
1. **Quit apps properly** - Don't force-quit or crash them
2. **End of day cleanup**:
   ```bash
   cd ~/Github/daeshboard && ./cleanup-orphans.sh
   ```
3. **Restart dAEshboard** if you notice memory growing
4. **Restart VS Code** once a day if it's getting heavy

### Monitoring:
1. **Enable Health Monitor auto-refresh** when working
2. **Check breakdown** if you see warnings
3. **Run monitoring script** during heavy usage:
   ```bash
   cd ~/Github/daeshboard && ./monitor-app.sh &
   ```

---

## Quick Commands Reference

```bash
# View all node processes
ps aux | grep -E "[n]ode" | grep -v grep

# Count node processes
ps aux | grep -E "[n]ode" | grep -v grep | wc -l

# Total node memory
ps aux | grep -E "[n]ode" | awk '{sum+=$6} END {print sum/1024"MB"}'

# Interactive manager
cd ~/Github/daeshboard && ./manage-processes.sh

# Clean up orphans
cd ~/Github/daeshboard && ./cleanup-orphans.sh

# Kill all dAEshboard
ps aux | grep -E "[n]ode.*daeshboard" | awk '{print $2}' | xargs kill

# Restart app
cd ~/Github/daeshboard
# Press Ctrl+C if running
npm run dev
```

---

## Understanding the Numbers

### What the Health Monitor Shows:

**"Node Processes: 11 (1.2GB)"**
- **11** = Total count of all node processes
- **1.2GB** = Combined memory of all node processes

**Breakdown:**
- **dAEshboard: 4 processes (350MB)** - The app itself
- **VS Code: 6 processes (750MB)** - Your editor
- **Other: 1 process (100MB)** - Something else

### When It Warns:

- **Many node processes** = Count > 10 (often normal with VS Code)
- **High memory usage** = Total app memory > 4GB (investigate)
- **Critical** = Total app memory > 8GB (take action)

---

## Still Confused?

**Quick Decision Tree:**

```
Health Monitor shows "Many node processes"?
├─ Check breakdown section
│  ├─ Mostly VS Code? ✅ Normal, ignore warning
│  ├─ Mostly dAEshboard? ⚠️ Investigate, might have duplicates
│  └─ Lots of "Other"? 🔍 Run ./manage-processes.sh to see details
│
└─ Total memory < 2GB? ✅ You're fine, ignore warning
   └─ Total memory > 4GB? 🚨 Use ./cleanup-orphans.sh
```

**Still not sure?**
1. Run `./manage-processes.sh` and review the list
2. Take a screenshot of the Health Monitor
3. Capture evidence: `./capture-evidence.sh`
4. Ask for help with the evidence file

---

## Summary

- **11-15 node processes** with VS Code open is **completely normal**
- Use **Health Monitor** to see the breakdown
- Use `**./manage-processes.sh**` to safely kill specific processes
- **VS Code uses 5-8 processes** - don't kill them unless necessary
- Run **`./cleanup-orphans.sh`** daily to prevent accumulation
- Only worry if **total memory > 4GB** or processes growing continuously
