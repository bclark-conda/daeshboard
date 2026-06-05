#!/bin/bash

# clean-sessions.sh
# Safely clean up dAEshboard tmux sessions

set -e

echo "=========================================="
echo "  dAEshboard Session Cleanup"
echo "=========================================="
echo ""

# Colors
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Check if tmux is running
if ! command -v tmux &> /dev/null; then
    echo -e "${RED}tmux not installed${NC}"
    exit 1
fi

# Get all dAEshboard sessions
SESSIONS=$(tmux ls 2>/dev/null | grep "^daesh-" | cut -d: -f1 || true)

if [ -z "$SESSIONS" ]; then
    echo -e "${GREEN}No dAEshboard sessions found.${NC}"
    echo ""
    echo "All clean! ✨"
    exit 0
fi

# Count sessions
SESSION_COUNT=$(echo "$SESSIONS" | wc -l | tr -d ' ')

echo -e "${BLUE}Found $SESSION_COUNT dAEshboard session(s):${NC}"
echo ""

# List sessions with details
echo "$SESSIONS" | while read -r session; do
    # Check if session is attached
    if tmux list-clients -t "$session" 2>/dev/null | grep -q .; then
        echo -e "  ${GREEN}●${NC} $session (attached)"
    else
        echo -e "  ${YELLOW}○${NC} $session (detached)"
    fi
done

echo ""
echo "=========================================="
echo ""

# Ask for confirmation
read -p "Kill all dAEshboard sessions? (y/n) " -n 1 -r
echo ""

if [[ ! $REPLY =~ ^[Yy]$ ]]; then
    echo -e "${YELLOW}Cancelled.${NC}"
    echo ""
    echo "To kill individual sessions:"
    echo "  tmux kill-session -t <session-name>"
    exit 0
fi

echo ""
echo -e "${BLUE}Killing sessions...${NC}"
echo ""

# Kill each session
KILLED=0
FAILED=0

echo "$SESSIONS" | while read -r session; do
    if tmux kill-session -t "$session" 2>/dev/null; then
        echo -e "  ${GREEN}✓${NC} Killed: $session"
        ((KILLED++))
    else
        echo -e "  ${RED}✗${NC} Failed: $session"
        ((FAILED++))
    fi
done

echo ""
echo "=========================================="
echo ""

if [ $FAILED -eq 0 ]; then
    echo -e "${GREEN}✓ Successfully killed $SESSION_COUNT session(s)${NC}"
else
    echo -e "${YELLOW}Killed $KILLED session(s), failed $FAILED${NC}"
fi

echo ""
echo "Memory freed! You can verify with:"
echo "  tmux ls"
echo ""

# Optionally clean up session mappings
if [ -f "backend/sessionMappings.json" ]; then
    read -p "Also clean session mappings file? (y/n) " -n 1 -r
    echo ""
    if [[ $REPLY =~ ^[Yy]$ ]]; then
        echo "[]" > backend/sessionMappings.json
        echo -e "${GREEN}✓ Cleared session mappings${NC}"
    fi
fi

echo ""
echo -e "${GREEN}Cleanup complete!${NC}"
