#!/bin/bash

# dAEshboard Backend Watchdog
# Monitors backend health and auto-restarts if hung

HEALTH_URL="http://localhost:3001/api/health"
TIMEOUT=10
MAX_RETRIES=3
BACKEND_DIR="/Users/bclark/Github/daeshboard/backend"
LOG_FILE="/tmp/daeshboard-watchdog.log"

log() {
    echo "[$(date '+%Y-%m-%d %H:%M:%S')] $1" | tee -a "$LOG_FILE"
}

check_health() {
    response=$(curl -s --max-time "$TIMEOUT" "$HEALTH_URL" 2>&1)
    if [ $? -eq 0 ] && echo "$response" | jq -e '.status' > /dev/null 2>&1; then
        return 0
    else
        return 1
    fi
}

restart_backend() {
    log "Backend is hung, restarting..."

    # Kill existing backend processes
    pkill -f "node dist/index.js" || true
    sleep 2

    # Start backend
    cd "$BACKEND_DIR"
    npm start > /tmp/daeshboard-backend.log 2>&1 &

    log "Backend restarted with PID $!"
    sleep 5

    # Verify restart
    if check_health; then
        log "Backend successfully restarted and responding"
        return 0
    else
        log "ERROR: Backend failed to start after restart"
        return 1
    fi
}

# Main watchdog loop
retries=0

while true; do
    if check_health; then
        retries=0
        log "Backend healthy"
    else
        retries=$((retries + 1))
        log "WARNING: Backend not responding (attempt $retries/$MAX_RETRIES)"

        if [ "$retries" -ge "$MAX_RETRIES" ]; then
            restart_backend
            retries=0
        fi
    fi

    # Check every 60 seconds
    sleep 60
done
