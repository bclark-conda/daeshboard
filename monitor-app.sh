#!/bin/bash
# dAEshboard Memory & Process Monitor
# Usage: ./monitor-app.sh [interval_seconds]

INTERVAL=${1:-5}  # Default 5 seconds
LOG_FILE="$HOME/.daeshboard/monitoring.log"
ALERT_THRESHOLD_MB=4096  # Alert if total memory exceeds 4GB

mkdir -p "$HOME/.daeshboard"

echo "=== dAEshboard Monitor Started: $(date) ===" | tee -a "$LOG_FILE"
echo "Logging to: $LOG_FILE"
echo "Press Ctrl+C to stop"
echo ""

# Get system total memory
TOTAL_RAM_GB=$(sysctl hw.memsize | awk '{print int($2/1073741824)}')
echo "System RAM: ${TOTAL_RAM_GB}GB" | tee -a "$LOG_FILE"
echo ""

while true; do
    TIMESTAMP=$(date '+%Y-%m-%d %H:%M:%S')

    # Count processes
    NODE_COUNT=$(ps aux | grep -E "node" | grep -v grep | wc -l | xargs)
    TMUX_COUNT=$(ps aux | grep -E "tmux" | grep -v grep | wc -l | xargs)
    CLAUDE_COUNT=$(ps aux | grep -E "claude" | grep -v grep | wc -l | xargs)

    # Memory for each category (in MB)
    NODE_MEM=$(ps aux | grep -E "node" | grep -v grep | awk '{sum+=$6} END {print int(sum/1024)}')
    TMUX_MEM=$(ps aux | grep -E "tmux" | grep -v grep | awk '{sum+=$6} END {print int(sum/1024)}')
    CLAUDE_MEM=$(ps aux | grep -E "claude" | grep -v grep | awk '{sum+=$6} END {print int(sum/1024)}')
    TOTAL_MEM=$((NODE_MEM + TMUX_MEM + CLAUDE_MEM))

    # tmux sessions count
    TMUX_SESSIONS=$(tmux ls 2>/dev/null | wc -l | xargs)
    [[ -z "$TMUX_SESSIONS" ]] && TMUX_SESSIONS=0

    # System memory pressure
    MEMORY_PRESSURE=$(memory_pressure 2>/dev/null | grep "System-wide memory free percentage:" | awk '{print $5}' | tr -d '%')

    # Format output
    OUTPUT="[$TIMESTAMP] Node:${NODE_COUNT}(${NODE_MEM}MB) tmux:${TMUX_COUNT}(${TMUX_MEM}MB) Claude:${CLAUDE_COUNT}(${CLAUDE_MEM}MB) | Total:${TOTAL_MEM}MB | tmux-sessions:${TMUX_SESSIONS} | mem-free:${MEMORY_PRESSURE}%"

    # Alert if memory high
    if [[ $TOTAL_MEM -gt $ALERT_THRESHOLD_MB ]]; then
        OUTPUT="$OUTPUT ⚠️  HIGH MEMORY!"
        echo "$OUTPUT" | tee -a "$LOG_FILE"
    else
        echo "$OUTPUT" | tee -a "$LOG_FILE"
    fi

    sleep "$INTERVAL"
done
