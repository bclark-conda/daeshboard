#!/bin/bash

# setup-dev.sh
# Automated development environment setup for dAEshboard

set -e

echo "=========================================="
echo "  dAEshboard Development Setup"
echo "=========================================="
echo ""

# Colors
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Detect OS
OS="unknown"
if [[ "$OSTYPE" == "darwin"* ]]; then
    OS="macos"
elif [[ "$OSTYPE" == "linux-gnu"* ]]; then
    OS="linux"
else
    echo -e "${RED}Unsupported OS: $OSTYPE${NC}"
    echo "This script supports macOS and Linux only."
    exit 1
fi

echo -e "${BLUE}Detected OS: $OS${NC}"
echo ""

# Check for package manager
if [ "$OS" = "macos" ]; then
    if ! command -v brew &> /dev/null; then
        echo -e "${YELLOW}Homebrew not found. Installing...${NC}"
        /bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
    else
        echo -e "${GREEN}✓ Homebrew installed${NC}"
    fi
elif [ "$OS" = "linux" ]; then
    if ! command -v apt-get &> /dev/null; then
        echo -e "${RED}apt-get not found. Please install packages manually.${NC}"
        exit 1
    fi
fi

echo ""
echo "=== Installing Required Tools ==="
echo ""

# Install Node.js
if ! command -v node &> /dev/null; then
    echo -e "${YELLOW}Installing Node.js...${NC}"
    if [ "$OS" = "macos" ]; then
        brew install node
    elif [ "$OS" = "linux" ]; then
        curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
        sudo apt-get install -y nodejs
    fi
else
    echo -e "${GREEN}✓ Node.js already installed ($(node -v))${NC}"
fi

# Install tmux
if ! command -v tmux &> /dev/null; then
    echo -e "${YELLOW}Installing tmux...${NC}"
    if [ "$OS" = "macos" ]; then
        brew install tmux
    elif [ "$OS" = "linux" ]; then
        sudo apt-get install -y tmux
    fi
else
    echo -e "${GREEN}✓ tmux already installed ($(tmux -V))${NC}"
fi

# Install Jira CLI
if ! command -v jira &> /dev/null; then
    echo -e "${YELLOW}Installing Jira CLI...${NC}"
    if [ "$OS" = "macos" ]; then
        brew tap ankitpokhrel/jira-cli
        brew install jira-cli
    elif [ "$OS" = "linux" ]; then
        echo -e "${YELLOW}Please install Jira CLI manually:${NC}"
        echo "  https://github.com/ankitpokhrel/jira-cli#installation"
    fi
else
    echo -e "${GREEN}✓ Jira CLI already installed${NC}"
fi

# Install GitHub CLI
if ! command -v gh &> /dev/null; then
    echo -e "${YELLOW}Installing GitHub CLI...${NC}"
    if [ "$OS" = "macos" ]; then
        brew install gh
    elif [ "$OS" = "linux" ]; then
        curl -fsSL https://cli.github.com/packages/githubcli-archive-keyring.gpg | sudo dd of=/usr/share/keyrings/githubcli-archive-keyring.gpg
        echo "deb [arch=$(dpkg --print-architecture) signed-by=/usr/share/keyrings/githubcli-archive-keyring.gpg] https://cli.github.com/packages stable main" | sudo tee /etc/apt/sources.list.d/github-cli.list > /dev/null
        sudo apt update
        sudo apt install gh
    fi
else
    echo -e "${GREEN}✓ GitHub CLI already installed${NC}"
fi

# Install Claude Code CLI
if ! command -v claude &> /dev/null; then
    echo -e "${YELLOW}Claude Code CLI not found.${NC}"
    echo "Please install manually from: https://claude.ai/code"
    echo ""
else
    echo -e "${GREEN}✓ Claude Code CLI already installed${NC}"
fi

echo ""
echo "=== Installing Optional Tools ==="
echo ""

# Install AWS CLI (optional)
if ! command -v aws &> /dev/null; then
    echo -e "${YELLOW}AWS CLI not found (optional for cost tracking)${NC}"
    read -p "Install AWS CLI? (y/n) " -n 1 -r
    echo ""
    if [[ $REPLY =~ ^[Yy]$ ]]; then
        if [ "$OS" = "macos" ]; then
            brew install awscli
        elif [ "$OS" = "linux" ]; then
            sudo apt-get install -y awscli
        fi
    fi
else
    echo -e "${GREEN}✓ AWS CLI already installed${NC}"
fi

# Install Snowflake CLI (optional)
if ! command -v snow &> /dev/null; then
    echo -e "${YELLOW}Snowflake CLI not found (optional for dbt workflows)${NC}"
    read -p "Install Snowflake CLI? (y/n) " -n 1 -r
    echo ""
    if [[ $REPLY =~ ^[Yy]$ ]]; then
        if [ "$OS" = "macos" ]; then
            brew install snowflake-cli
        elif [ "$OS" = "linux" ]; then
            pip install snowflake-cli-labs
        fi
    fi
else
    echo -e "${GREEN}✓ Snowflake CLI already installed${NC}"
fi

echo ""
echo "=== Installing Node.js Dependencies ==="
echo ""

# Install root dependencies
echo -e "${BLUE}Installing root dependencies...${NC}"
npm install

# Install backend dependencies
echo -e "${BLUE}Installing backend dependencies...${NC}"
cd backend && npm install && cd ..

# Install frontend dependencies
echo -e "${BLUE}Installing frontend dependencies...${NC}"
cd frontend && npm install && cd ..

echo ""
echo "=========================================="
echo "  Setup Complete!"
echo "=========================================="
echo ""

echo -e "${GREEN}✓ All dependencies installed${NC}"
echo ""
echo "=== Next Steps ==="
echo ""
echo "1. Configure Jira CLI:"
echo "   $ jira init"
echo ""
echo "2. Authenticate GitHub CLI:"
echo "   $ gh auth login"
echo ""
echo "3. (Optional) Configure AWS CLI:"
echo "   $ aws configure"
echo ""
echo "4. (Optional) Configure Snowflake CLI:"
echo "   $ snow connection add"
echo ""
echo "5. Start the application:"
echo "   $ npm run dev"
echo ""
echo "6. Open browser to http://localhost:5173"
echo ""
echo "=========================================="
echo ""
echo "For more details, see:"
echo "  - INSTALLATION.md"
echo "  - QUICKSTART.md"
echo "  - USAGE.md"
echo ""
