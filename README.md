# dAEshboard 🚀

> **d**ashboard for **A**nalytics **E**ngineers

A real-time workflow management dashboard that integrates Jira tickets, GitHub pull requests, and Claude AI to streamline analytics engineering tasks. Built for teams using dbt, Snowflake, and modern data stack tools.

![License](https://img.shields.io/badge/license-MIT-blue.svg)
![Node](https://img.shields.io/badge/node-%3E%3D18.0.0-brightgreen.svg)
![TypeScript](https://img.shields.io/badge/TypeScript-5.3-blue.svg)

---

## ✨ Features

### 🎫 Jira Ticket Management
- **Sprint View:** Track tickets from active sprints across multiple projects (BUSI, DATA, DATAN)
- **Non-Sprint View:** Monitor on-call tickets and manually added tickets (AS2, etc.)
- **User Filtering:** Configure which user's tickets to display (multi-user support)
- **Smart Filters:** Filter by status, epic, assignee, or search keywords
- **Persistent Sessions:** Claude AI sessions attached to individual tickets
- **Auto-Recovery:** Automatic session recovery after system sleep/wake

### 🔀 Pull Request Analysis
- Track PR status across repositories (Open, Approved, Changes Requested, Merged, Closed)
- Run Claude AI analysis sessions on PRs
- Batch import PRs from Jira tickets
- Real-time status refresh

### 🧪 Ad Hoc Analysis
- Create named Claude AI sessions for general queries
- Perfect for exploratory work not tied to specific tickets
- Persistent sessions with custom naming

### 💰 Cost Monitoring
- Real-time AWS Bedrock usage tracking
- Token breakdown (base input, cache reads/writes, output)
- Daily and monthly cost estimates
- Prompt caching optimization insights

### 🏥 System Health
- Monitor memory, CPU, and active sessions
- Track tmux sessions and process counts
- Automatic cleanup recommendations

---

## 🚀 Quick Start

### Prerequisites
- Node.js 18+ and npm
- tmux (terminal multiplexer)
- Jira CLI (`jira`) - configured with credentials
- GitHub CLI (`gh`) - authenticated
- AWS CLI - configured for Bedrock access (optional, for cost tracking)
- Snowflake CLI (`snow`) - configured (optional, for dbt workflows)
- Claude Code CLI (`claude`) - installed and authenticated

### Installation

```bash
# Clone the repository
git clone https://github.com/yourusername/daeshboard.git
cd daeshboard

# Check prerequisites
npm run check

# Install all dependencies
npm run setup

# Start development servers
npm run dev
```

The app will open at:
- **Frontend:** http://localhost:5173
- **Backend API:** http://localhost:3001

📖 **Detailed setup:** See [INSTALLATION.md](INSTALLATION.md)

---

## 📚 Documentation

| Document | Description |
|----------|-------------|
| [**INSTALLATION.md**](INSTALLATION.md) | Complete setup guide with prerequisites and configuration |
| [**QUICKSTART.md**](QUICKSTART.md) | 5-minute guide to get productive immediately |
| [**USAGE.md**](USAGE.md) | Comprehensive feature documentation |
| [**DEVELOPMENT.md**](DEVELOPMENT.md) | Architecture and contributor guide |
| [**ARCHITECTURE.md**](ARCHITECTURE.md) | Technical deep dive into system design |
| [**APP_SPEC.md**](APP_SPEC.md) | Development history and troubleshooting reference |
| [**TROUBLESHOOTING.md**](TROUBLESHOOTING.md) | Common issues and solutions |

---

## 🛠️ Tech Stack

**Backend:**
- Node.js + Express + Socket.io
- TypeScript
- node-pty (terminal management)
- tmux (session persistence)

**Frontend:**
- SvelteKit
- TypeScript
- Tailwind CSS
- xterm.js (terminal UI)
- Socket.io Client

**Integrations:**
- Jira CLI
- GitHub CLI
- AWS Bedrock (Claude AI)
- Snowflake CLI
- dbt

---

## 💡 Using with Claude Code

This documentation is optimized for Claude Code interaction. You can ask questions like:

```
"How do I install the prerequisites?"
"Explain how session management works"
"Show me how to add a PR for analysis"
"What are the available filters in the Jira view?"
```

---

## 🤝 Contributing

Contributions are welcome! Please see [DEVELOPMENT.md](DEVELOPMENT.md) for:
- Architecture overview
- Development workflow
- Code style guidelines
- Testing practices

---

## 📋 Project Structure

```
daeshboard/
├── backend/          # Express + Socket.io server
│   ├── src/
│   │   ├── index.ts                    # Main server
│   │   └── services/
│   │       ├── pty.ts                  # Terminal/tmux management
│   │       ├── sessionMapping.ts       # Session persistence
│   │       ├── github.ts               # PR status detection
│   │       ├── costs.ts                # AWS cost tracking
│   │       └── jira.ts                 # Jira integration
│   └── package.json
├── frontend/         # SvelteKit application
│   ├── src/
│   │   ├── components/
│   │   │   ├── SprintBoard.svelte       # Jira Sprint view
│   │   │   ├── NonSprintBoard.svelte    # Jira Non-Sprint view
│   │   │   ├── PRBoard.svelte           # PR Analysis view
│   │   │   ├── AdHocBoard.svelte        # Ad Hoc view
│   │   │   ├── Terminal.svelte          # Terminal UI
│   │   │   ├── UserConfig.svelte        # User configuration
│   │   │   └── SessionRecovery.svelte   # Recovery modal
│   │   ├── stores/                       # State management
│   │   │   ├── tickets.ts               # Sprint tickets
│   │   │   ├── nonSprintTickets.ts      # Non-sprint tickets
│   │   │   ├── prs.ts                   # PR analysis
│   │   │   └── ...
│   │   └── lib/                          # Utilities
│   └── package.json
├── scripts/          # Setup and utility scripts
└── docs/             # Additional documentation
```

---

## 🔒 Security

- Never commit sensitive credentials (`.env`, tokens)
- Use environment variables for configuration
- Audit dependencies regularly
- See [Security_Report_2026-04-16.md](Security_Report_2026-04-16.md) for security review

---

## 📜 License

MIT License - See [LICENSE](LICENSE) file for details

---

## 🐛 Issues & Support

Found a bug or have a question?
- Check [TROUBLESHOOTING.md](TROUBLESHOOTING.md) for common issues
- Search [existing issues](https://github.com/yourusername/daeshboard/issues)
- Open a new issue with detailed description

---

## 🙏 Acknowledgments

Built for analytics engineers working with:
- [Jira](https://www.atlassian.com/software/jira) - Project management
- [GitHub](https://github.com) - Version control
- [Anthropic Claude](https://www.anthropic.com/claude) - AI assistance
- [dbt](https://www.getdbt.com/) - Data transformation
- [Snowflake](https://www.snowflake.com/) - Data warehouse

---

**Made with ❤️ for analytics engineers who love efficient workflows**
