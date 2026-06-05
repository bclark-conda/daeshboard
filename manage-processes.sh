#!/bin/bash
# Interactive Node Process Manager for dAEshboard
# Shows all node processes with the option to kill specific ones

set -e

echo "=== Node Process Manager ==="
echo ""

# Function to display processes with colors and categories
display_processes() {
    echo "Current Node Processes:"
    echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
    echo ""

    # Get all node processes
    ps aux | grep -E "[n]ode" | sort -k 6 -rn | while IFS= read -r line; do
        PID=$(echo "$line" | awk '{print $2}')
        MEM=$(echo "$line" | awk '{print int($6/1024)}')
        CMD=$(echo "$line" | awk '{print substr($0, index($0,$11))}')

        # Categorize process
        CATEGORY="❓ OTHER"
        COLOR=""

        if [[ "$CMD" == *"daeshboard"* ]]; then
            if [[ "$CMD" == *"backend"* ]]; then
                CATEGORY="🟢 dAEshboard Backend"
                COLOR="backend"
            elif [[ "$CMD" == *"frontend"* ]] || [[ "$CMD" == *"vite"* ]]; then
                CATEGORY="🔵 dAEshboard Frontend"
                COLOR="frontend"
            elif [[ "$CMD" == *"concurrently"* ]]; then
                CATEGORY="🟣 dAEshboard Root"
                COLOR="root"
            else
                CATEGORY="🟡 dAEshboard Other"
                COLOR="daeshboard"
            fi
        elif [[ "$CMD" == *"Visual Studio Code"* ]] || [[ "$CMD" == *"Code Helper"* ]]; then
            CATEGORY="💻 VS Code"
            COLOR="vscode"
        elif [[ "$CMD" == *"Claude"* ]]; then
            CATEGORY="🤖 Claude Code"
            COLOR="claude"
        fi

        # Format output
        printf "%-25s | PID: %-8s | MEM: %6s MB\n" "$CATEGORY" "$PID" "$MEM"
        echo "   └─ $(echo "$CMD" | cut -c1-100)"
        echo ""
    done

    echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
}

# Function to get summary
get_summary() {
    TOTAL=$(ps aux | grep -E "[n]ode" | wc -l | xargs)
    DAESHBOARD=$(ps aux | grep -E "[n]ode.*daeshboard" | wc -l | xargs)
    VSCODE=$(ps aux | grep -E "[n]ode.*Code Helper" | wc -l | xargs)
    TOTAL_MEM=$(ps aux | grep -E "[n]ode" | awk '{sum+=$6} END {print int(sum/1024)}')

    echo ""
    echo "Summary:"
    echo "  Total Node Processes: $TOTAL"
    echo "  dAEshboard: $DAESHBOARD"
    echo "  VS Code: $VSCODE"
    echo "  Total Memory: ${TOTAL_MEM}MB"
    echo ""
}

# Main menu
while true; do
    clear
    display_processes
    get_summary

    echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
    echo ""
    echo "Options:"
    echo "  [1] Kill a specific process by PID"
    echo "  [2] Kill ALL dAEshboard processes (stops the app)"
    echo "  [3] Kill dAEshboard frontend only (backend keeps running)"
    echo "  [4] Kill dAEshboard backend only (frontend keeps running)"
    echo "  [5] Restart monitoring (kill old monitor-app.sh processes)"
    echo "  [r] Refresh process list"
    echo "  [q] Quit"
    echo ""
    read -p "Choose an option: " choice

    case $choice in
        1)
            echo ""
            read -p "Enter PID to kill: " pid
            if [[ "$pid" =~ ^[0-9]+$ ]]; then
                # Check if process exists
                if ps -p "$pid" > /dev/null 2>&1; then
                    PROC_INFO=$(ps -p "$pid" -o command= | cut -c1-80)
                    echo ""
                    echo "Process: $PROC_INFO"
                    read -p "Are you sure you want to kill PID $pid? (y/N): " confirm
                    if [[ "$confirm" =~ ^[Yy]$ ]]; then
                        kill "$pid" 2>/dev/null && echo "✓ Killed PID $pid" || echo "✗ Failed to kill PID $pid"
                    else
                        echo "Cancelled."
                    fi
                else
                    echo "✗ PID $pid not found"
                fi
            else
                echo "✗ Invalid PID"
            fi
            read -p "Press Enter to continue..."
            ;;

        2)
            echo ""
            echo "This will stop the entire dAEshboard app (frontend + backend)"
            read -p "Are you sure? (y/N): " confirm
            if [[ "$confirm" =~ ^[Yy]$ ]]; then
                PIDS=$(ps aux | grep -E "[n]ode.*daeshboard" | awk '{print $2}')
                if [[ -n "$PIDS" ]]; then
                    echo "$PIDS" | while read -r pid; do
                        kill "$pid" 2>/dev/null && echo "✓ Killed PID $pid"
                    done
                    echo ""
                    echo "✓ All dAEshboard processes killed"
                    echo "To restart: cd ~/Github/daeshboard && npm run dev"
                else
                    echo "No dAEshboard processes found"
                fi
            else
                echo "Cancelled."
            fi
            read -p "Press Enter to continue..."
            ;;

        3)
            echo ""
            echo "Killing dAEshboard frontend (Vite)..."
            PIDS=$(ps aux | grep -E "[n]ode.*(vite|daeshboard/frontend)" | grep -v grep | awk '{print $2}')
            if [[ -n "$PIDS" ]]; then
                echo "$PIDS" | while read -r pid; do
                    kill "$pid" 2>/dev/null && echo "✓ Killed PID $pid"
                done
                echo "✓ Frontend killed (backend still running)"
            else
                echo "No frontend processes found"
            fi
            read -p "Press Enter to continue..."
            ;;

        4)
            echo ""
            echo "Killing dAEshboard backend (tsx)..."
            PIDS=$(ps aux | grep -E "[n]ode.*(tsx|daeshboard/backend)" | grep -v grep | awk '{print $2}')
            if [[ -n "$PIDS" ]]; then
                echo "$PIDS" | while read -r pid; do
                    kill "$pid" 2>/dev/null && echo "✓ Killed PID $pid"
                done
                echo "✓ Backend killed (frontend still running)"
            else
                echo "No backend processes found"
            fi
            read -p "Press Enter to continue..."
            ;;

        5)
            echo ""
            echo "Killing old monitor-app.sh processes..."
            PIDS=$(ps aux | grep -E "[m]onitor-app.sh" | awk '{print $2}')
            if [[ -n "$PIDS" ]]; then
                echo "$PIDS" | while read -r pid; do
                    kill "$pid" 2>/dev/null && echo "✓ Killed monitoring PID $pid"
                done
                echo ""
                read -p "Start new monitor? (Y/n): " start_monitor
                if [[ ! "$start_monitor" =~ ^[Nn]$ ]]; then
                    cd ~/Github/daeshboard
                    ./monitor-app.sh &
                    echo "✓ New monitor started (PID: $!)"
                fi
            else
                echo "No monitoring processes found"
            fi
            read -p "Press Enter to continue..."
            ;;

        r|R)
            # Refresh - loop will redraw
            ;;

        q|Q)
            echo ""
            echo "Goodbye!"
            exit 0
            ;;

        *)
            echo ""
            echo "Invalid option. Press Enter to try again..."
            read
            ;;
    esac
done
