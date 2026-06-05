#!/bin/bash
# Clean up orphaned tmux sessions and processes
# Safe to run anytime - only kills daeshboard-related processes

echo "=== dAEshboard Cleanup Utility ==="
echo ""

# Find orphaned tmux sessions (no browser connected)
echo "Checking for tmux sessions..."
TMUX_SESSIONS=$(tmux ls 2>/dev/null | grep "daeshboard-" | cut -d: -f1)

if [[ -z "$TMUX_SESSIONS" ]]; then
    echo "✓ No daeshboard tmux sessions found"
else
    echo "Found tmux sessions:"
    echo "$TMUX_SESSIONS"
    echo ""
    read -p "Kill all daeshboard tmux sessions? (y/N): " -n 1 -r
    echo ""
    if [[ $REPLY =~ ^[Yy]$ ]]; then
        echo "$TMUX_SESSIONS" | while read -r session; do
            tmux kill-session -t "$session" 2>/dev/null
            echo "  Killed: $session"
        done
    fi
fi

echo ""

# Find orphaned node processes from daeshboard
echo "Checking for daeshboard node processes..."
NODE_PIDS=$(ps aux | grep "[n]ode.*daeshboard" | awk '{print $2}')

if [[ -z "$NODE_PIDS" ]]; then
    echo "✓ No daeshboard node processes found"
else
    echo "Found node processes (PIDs): $NODE_PIDS"
    NODE_MEM=$(ps aux | grep "[n]ode.*daeshboard" | awk '{sum+=$6} END {print int(sum/1024)}')
    echo "Using: ${NODE_MEM}MB"
    echo ""
    read -p "Kill daeshboard node processes? (y/N): " -n 1 -r
    echo ""
    if [[ $REPLY =~ ^[Yy]$ ]]; then
        echo "$NODE_PIDS" | while read -r pid; do
            kill "$pid" 2>/dev/null
            echo "  Killed PID: $pid"
        done
    fi
fi

echo ""

# Check for Claude processes in worktrees
echo "Checking for Claude processes in worktrees..."
CLAUDE_PIDS=$(ps aux | grep "[c]laude" | grep -E "DATA-[0-9]+" | awk '{print $2}')

if [[ -z "$CLAUDE_PIDS" ]]; then
    echo "✓ No orphaned Claude processes found"
else
    echo "Found Claude processes (PIDs): $CLAUDE_PIDS"
    CLAUDE_MEM=$(ps aux | grep "[c]laude" | grep -E "DATA-[0-9]+" | awk '{sum+=$6} END {print int(sum/1024)}')
    echo "Using: ${CLAUDE_MEM}MB"
    echo ""
    echo "WARNING: These may be active Claude sessions!"
    read -p "Kill Claude processes? (y/N): " -n 1 -r
    echo ""
    if [[ $REPLY =~ ^[Yy]$ ]]; then
        echo "$CLAUDE_PIDS" | while read -r pid; do
            kill "$pid" 2>/dev/null
            echo "  Killed PID: $pid"
        done
    fi
fi

echo ""
echo "=== Cleanup Complete ==="
