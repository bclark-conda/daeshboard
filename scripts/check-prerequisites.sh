#!/bin/bash

# check-prerequisites.sh
# Verifies that all required tools are installed and configured

set -e

echo "=========================================="
echo "  dAEshboard Prerequisites Check"
echo "=========================================="
echo ""

MISSING=()
WARNINGS=()

# Colors
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Check function
check_command() {
    local cmd=$1
    local name=$2
    local install_hint=$3

    if command -v "$cmd" &> /dev/null; then
        echo -e "${GREEN}✓${NC} $name: $(command -v $cmd)"
        if [ "$cmd" = "node" ]; then
            echo "  Version: $(node -v)"
        elif [ "$cmd" = "npm" ]; then
            echo "  Version: $(npm -v)"
        elif [ "$cmd" = "tmux" ]; then
            echo "  Version: $(tmux -V)"
        elif [ "$cmd" = "jira" ]; then
            if jira me &> /dev/null; then
                echo "  Status: Configured ✓"
            else
                echo -e "  Status: ${YELLOW}Not configured${NC}"
                WARNINGS+=("Jira CLI not configured - run: jira init")
            fi
        elif [ "$cmd" = "gh" ]; then
            if gh auth status &> /dev/null; then
                echo "  Status: Authenticated ✓"
            else
                echo -e "  Status: ${YELLOW}Not authenticated${NC}"
                WARNINGS+=("GitHub CLI not authenticated - run: gh auth login")
            fi
        elif [ "$cmd" = "aws" ]; then
            if aws sts get-caller-identity &> /dev/null; then
                echo "  Status: Configured ✓"
            else
                echo -e "  Status: ${YELLOW}Not configured${NC}"
                WARNINGS+=("AWS CLI not configured - run: aws configure")
            fi
        elif [ "$cmd" = "snow" ]; then
            if [ -f ~/.snowflake/config.toml ]; then
                echo "  Status: Configured ✓"
            else
                echo -e "  Status: ${YELLOW}Not configured${NC}"
                WARNINGS+=("Snowflake CLI not configured - run: snow connection add")
            fi
        elif [ "$cmd" = "claude" ]; then
            if claude --version &> /dev/null; then
                echo "  Version: $(claude --version 2>&1 | head -1)"
            else
                echo -e "  Status: ${YELLOW}Version check failed${NC}"
            fi
        fi
    else
        echo -e "${RED}✗${NC} $name: Not found"
        MISSING+=("$name|$install_hint")
    fi
    echo ""
}

echo "=== Required Tools ==="
echo ""

check_command "node" "Node.js" "brew install node"
check_command "npm" "npm" "Included with Node.js"
check_command "tmux" "tmux" "brew install tmux"
check_command "jira" "Jira CLI" "brew tap ankitpokhrel/jira-cli && brew install jira-cli"
check_command "gh" "GitHub CLI" "brew install gh"
check_command "claude" "Claude Code CLI" "Download from claude.ai/code"

echo "=== Optional Tools ==="
echo ""

check_command "aws" "AWS CLI" "brew install awscli"
check_command "snow" "Snowflake CLI" "brew install snowflake-cli"
check_command "dbt" "dbt" "pip install dbt-core dbt-snowflake"

echo "=========================================="
echo "  Summary"
echo "=========================================="
echo ""

if [ ${#MISSING[@]} -eq 0 ]; then
    echo -e "${GREEN}✓ All required tools installed!${NC}"
else
    echo -e "${RED}✗ Missing ${#MISSING[@]} required tool(s):${NC}"
    echo ""
    for item in "${MISSING[@]}"; do
        IFS='|' read -r name hint <<< "$item"
        echo -e "  ${RED}•${NC} $name"
        echo -e "    Install: ${YELLOW}$hint${NC}"
    done
fi

echo ""

if [ ${#WARNINGS[@]} -gt 0 ]; then
    echo -e "${YELLOW}⚠ ${#WARNINGS[@]} warning(s):${NC}"
    echo ""
    for warning in "${WARNINGS[@]}"; do
        echo -e "  ${YELLOW}•${NC} $warning"
    done
    echo ""
fi

echo "=========================================="
echo ""

if [ ${#MISSING[@]} -eq 0 ] && [ ${#WARNINGS[@]} -eq 0 ]; then
    echo -e "${GREEN}Ready to install dependencies!${NC}"
    echo "Run: npm run setup"
    exit 0
elif [ ${#MISSING[@]} -eq 0 ]; then
    echo -e "${YELLOW}Ready to install dependencies, but configuration needed.${NC}"
    echo "Run: npm run setup"
    echo "Then configure tools listed above."
    exit 0
else
    echo -e "${RED}Install missing tools before proceeding.${NC}"
    exit 1
fi
