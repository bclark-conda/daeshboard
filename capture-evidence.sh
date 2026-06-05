#!/bin/bash
# Capture comprehensive diagnostic evidence after a freeze or during investigation
# Usage: ./capture-evidence.sh [output-directory]

TIMESTAMP=$(date '+%Y%m%d_%H%M%S')
OUTPUT_DIR="${1:-$HOME/Desktop/daeshboard-evidence-$TIMESTAMP}"

mkdir -p "$OUTPUT_DIR"

echo "=== dAEshboard Evidence Capture ==="
echo "Saving to: $OUTPUT_DIR"
echo ""

# System info
echo "Capturing system information..."
sysctl hw.memsize hw.physmem hw.ncpu > "$OUTPUT_DIR/system-specs.txt"
sw_vers >> "$OUTPUT_DIR/system-specs.txt"
echo "" >> "$OUTPUT_DIR/system-specs.txt"
node --version >> "$OUTPUT_DIR/system-specs.txt"
npm --version >> "$OUTPUT_DIR/system-specs.txt"
tmux -V >> "$OUTPUT_DIR/system-specs.txt"

# Memory state
echo "Capturing memory state..."
vm_stat > "$OUTPUT_DIR/vm_stat.txt"
memory_pressure > "$OUTPUT_DIR/memory_pressure.txt" 2>&1 || echo "memory_pressure not available" > "$OUTPUT_DIR/memory_pressure.txt"
top -l 1 -n 20 -o mem > "$OUTPUT_DIR/top-processes.txt"

# Process snapshots
echo "Capturing process information..."
ps aux > "$OUTPUT_DIR/all-processes.txt"
ps aux | grep -E "(node|tmux|claude)" | grep -v grep > "$OUTPUT_DIR/daeshboard-processes.txt"

# Memory calculations
echo "Calculating memory usage..."
{
    echo "=== dAEshboard Memory Breakdown ==="
    echo ""
    echo "Node Processes:"
    ps aux | grep -E "[n]ode" | awk '{printf "  PID %-8s %8s KB  %s\n", $2, $6, $11}'
    NODE_TOTAL=$(ps aux | grep -E "[n]ode" | awk '{sum+=$6} END {print sum}')
    echo "  Total: $(echo "scale=2; $NODE_TOTAL/1024" | bc) MB"
    echo ""

    echo "tmux Processes:"
    ps aux | grep -E "[t]mux" | awk '{printf "  PID %-8s %8s KB  %s\n", $2, $6, $11}'
    TMUX_TOTAL=$(ps aux | grep -E "[t]mux" | awk '{sum+=$6} END {print sum}')
    echo "  Total: $(echo "scale=2; $TMUX_TOTAL/1024" | bc) MB"
    echo ""

    echo "Claude Processes:"
    ps aux | grep -E "[c]laude" | awk '{printf "  PID %-8s %8s KB  %s\n", $2, $6, $11}'
    CLAUDE_TOTAL=$(ps aux | grep -E "[c]laude" | awk '{sum+=$6} END {print sum}')
    echo "  Total: $(echo "scale=2; $CLAUDE_TOTAL/1024" | bc) MB"
    echo ""

    GRAND_TOTAL=$(echo "$NODE_TOTAL + $TMUX_TOTAL + $CLAUDE_TOTAL" | bc)
    echo "=== Grand Total: $(echo "scale=2; $GRAND_TOTAL/1024" | bc) MB ==="
} > "$OUTPUT_DIR/memory-breakdown.txt"

# tmux sessions
echo "Capturing tmux sessions..."
tmux ls > "$OUTPUT_DIR/tmux-sessions.txt" 2>&1 || echo "No tmux sessions running" > "$OUTPUT_DIR/tmux-sessions.txt"

# dAEshboard monitoring log
if [ -f "$HOME/.daeshboard/monitoring.log" ]; then
    echo "Copying monitoring log..."
    tail -500 "$HOME/.daeshboard/monitoring.log" > "$OUTPUT_DIR/monitoring-log-recent.txt"
    grep "HIGH MEMORY\|⚠️" "$HOME/.daeshboard/monitoring.log" > "$OUTPUT_DIR/monitoring-log-warnings.txt"
else
    echo "No monitoring log found" > "$OUTPUT_DIR/monitoring-log-recent.txt"
fi

# Chrome/Electron processes (common culprits)
echo "Capturing Chrome/Electron processes..."
ps aux | grep -E "(Chrome|Electron|Slack)" | grep -v grep > "$OUTPUT_DIR/chrome-electron-processes.txt"

# Disk space
echo "Capturing disk space..."
df -h > "$OUTPUT_DIR/disk-space.txt"

# Network connections (in case of runaway connections)
echo "Capturing network connections..."
netstat -an | grep -E "(ESTABLISHED|LISTEN)" | grep -E "(3001|5173|5174)" > "$OUTPUT_DIR/network-connections.txt" 2>&1 || echo "No relevant network connections" > "$OUTPUT_DIR/network-connections.txt"

# Recent logs from dAEshboard backend (if running)
echo "Checking for dAEshboard logs..."
if [ -f "/tmp/daeshboard-backend.log" ]; then
    tail -500 "/tmp/daeshboard-backend.log" > "$OUTPUT_DIR/backend-log.txt"
else
    echo "No backend log found" > "$OUTPUT_DIR/backend-log.txt"
fi

# Create summary report
echo "Generating summary report..."
{
    echo "=== dAEshboard Evidence Report ==="
    echo "Captured: $(date)"
    echo "System: $(sw_vers -productName) $(sw_vers -productVersion)"
    echo "Hardware: $(sysctl -n hw.model)"
    echo ""

    echo "=== Memory Usage ==="
    cat "$OUTPUT_DIR/memory-breakdown.txt"
    echo ""

    echo "=== System Memory ==="
    grep -E "(Pages free|Pages active|Pages wired)" "$OUTPUT_DIR/vm_stat.txt" | head -3
    echo ""

    echo "=== tmux Sessions ==="
    cat "$OUTPUT_DIR/tmux-sessions.txt"
    echo ""

    echo "=== Top Memory Consumers (All Processes) ==="
    head -11 "$OUTPUT_DIR/top-processes.txt"
    echo ""

    echo "=== Recent Monitoring Warnings ==="
    if [ -s "$OUTPUT_DIR/monitoring-log-warnings.txt" ]; then
        tail -20 "$OUTPUT_DIR/monitoring-log-warnings.txt"
    else
        echo "No warnings found"
    fi
    echo ""

    echo "=== Files Captured ==="
    ls -lh "$OUTPUT_DIR"
} > "$OUTPUT_DIR/SUMMARY.txt"

# Display summary
cat "$OUTPUT_DIR/SUMMARY.txt"

echo ""
echo "=== Evidence capture complete! ==="
echo "Location: $OUTPUT_DIR"
echo ""
echo "Files created:"
ls -1 "$OUTPUT_DIR"
echo ""
echo "To share for bug report, compress the folder:"
echo "  cd $(dirname "$OUTPUT_DIR")"
echo "  tar -czf $(basename "$OUTPUT_DIR").tar.gz $(basename "$OUTPUT_DIR")"
echo ""
