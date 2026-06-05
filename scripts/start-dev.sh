#!/bin/bash

# start-dev.sh
# Convenient script to start both backend and frontend servers

set -e

echo "=========================================="
echo "  Starting dAEshboard Development Servers"
echo "=========================================="
echo ""

# Colors
GREEN='\033[0;32m'
BLUE='\033[0;34m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Check if in correct directory
if [ ! -f "package.json" ]; then
    echo -e "${YELLOW}Error: package.json not found${NC}"
    echo "Please run this script from the project root directory."
    exit 1
fi

# Check if dependencies are installed
if [ ! -d "node_modules" ] || [ ! -d "backend/node_modules" ] || [ ! -d "frontend/node_modules" ]; then
    echo -e "${YELLOW}Dependencies not installed. Running npm run setup...${NC}"
    npm run setup
    echo ""
fi

echo -e "${BLUE}Backend will start on:${NC} http://localhost:3001"
echo -e "${BLUE}Frontend will start on:${NC} http://localhost:5173"
echo ""
echo -e "${GREEN}Press Ctrl+C to stop all servers${NC}"
echo ""
echo "=========================================="
echo ""

# Start both servers using concurrently
npm run dev
