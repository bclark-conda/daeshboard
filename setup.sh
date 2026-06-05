#!/bin/bash
# setup.sh - Complete dAEshboard setup
# Run with: chmod +x setup.sh && ./setup.sh

set -e

echo "=========================================="
echo "       dAEshboard Setup Script"
echo "=========================================="
echo ""

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Check if a command exists
check_command() {
    if command -v $1 &> /dev/null; then
        echo -e "${GREEN}[OK]${NC} $1 found: $(command -v $1)"
        return 0
    else
        echo -e "${RED}[MISSING]${NC} $1 is not installed"
        return 1
    fi
}

# Check prerequisites
echo "Checking prerequisites..."
echo ""

MISSING=0

check_command node || MISSING=1
check_command npm || MISSING=1
check_command tmux || MISSING=1
check_command jira || MISSING=1
check_command gh || MISSING=1
check_command git || MISSING=1

echo ""

if [ $MISSING -eq 1 ]; then
    echo -e "${RED}Some prerequisites are missing.${NC}"
    echo ""
    echo "Install missing tools with Homebrew:"
    echo "  brew install node tmux gh git"
    echo "  brew tap ankitpokhrel/jira-cli && brew install jira-cli"
    echo ""
    echo "Then run this script again."
    exit 1
fi

# Check Node version
NODE_VERSION=$(node -v | cut -d'v' -f2 | cut -d'.' -f1)
if [ "$NODE_VERSION" -lt 24 ]; then
    echo -e "${YELLOW}[WARNING]${NC} Node.js 24+ recommended. Current: $(node -v)"
    echo "  Upgrade with: brew upgrade node"
    echo ""
fi

echo -e "${GREEN}All prerequisites found!${NC}"
echo ""

# Check authentication status
echo "Checking service authentication..."
echo ""

# Check Jira auth
if jira me &> /dev/null; then
    JIRA_USER=$(jira me 2>/dev/null | head -1)
    echo -e "${GREEN}[OK]${NC} Jira authenticated as: $JIRA_USER"
else
    echo -e "${YELLOW}[NOT CONFIGURED]${NC} Jira CLI not authenticated"
    echo "    Run 'jira init' after setup to configure"
fi

# Check GitHub auth
if gh auth status &> /dev/null; then
    echo -e "${GREEN}[OK]${NC} GitHub CLI authenticated"
else
    echo -e "${YELLOW}[NOT CONFIGURED]${NC} GitHub CLI not authenticated"
    echo "    Run 'gh auth login' after setup to configure"
fi

# Check for Anthropic API key
if [ -n "$ANTHROPIC_API_KEY" ]; then
    echo -e "${GREEN}[OK]${NC} ANTHROPIC_API_KEY is set"
else
    echo -e "${YELLOW}[OPTIONAL]${NC} ANTHROPIC_API_KEY not set (needed for AI summaries)"
    echo "    Add to ~/.zshrc: export ANTHROPIC_API_KEY=\"your-key\""
fi

echo ""

# Install dependencies
echo "Installing dependencies..."
echo ""

echo "Installing root dependencies..."
npm install

echo ""
echo "Installing backend dependencies..."
cd backend && npm install && cd ..

echo ""
echo "Installing frontend dependencies..."
cd frontend && npm install && cd ..

echo ""

# Create default directories
echo "Creating default directories..."

mkdir -p ~/Documents/daeshboard_md_files
echo -e "${GREEN}[OK]${NC} Created ~/Documents/daeshboard_md_files"

mkdir -p ~/.daeshboard
echo -e "${GREEN}[OK]${NC} Created ~/.daeshboard"

mkdir -p ~/.daeshboard/costs
echo -e "${GREEN}[OK]${NC} Created ~/.daeshboard/costs"

echo ""
echo "=========================================="
echo -e "${GREEN}       Setup Complete!${NC}"
echo "=========================================="
echo ""
echo "Next steps:"
echo ""
if ! jira me &> /dev/null; then
    echo "  1. Configure Jira CLI:"
    echo "     jira init"
    echo ""
fi
if ! gh auth status &> /dev/null; then
    echo "  2. Authenticate GitHub CLI:"
    echo "     gh auth login"
    echo ""
fi
if [ -z "$ANTHROPIC_API_KEY" ]; then
    echo "  3. (Optional) Set Anthropic API key for AI summaries:"
    echo "     echo 'export ANTHROPIC_API_KEY=\"your-key\"' >> ~/.zshrc"
    echo "     source ~/.zshrc"
    echo ""
fi
echo "  Start the application:"
echo "     npm run dev"
echo ""
echo "  Then open http://localhost:5173 in your browser."
echo ""
