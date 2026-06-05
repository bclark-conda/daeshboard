export interface JiraTicket {
  key: string;
  summary: string;
  status: string;
  assignee: string;
  priority: string;
  type: string;
  parentKey: string | null;
  epicKey: string | null;
  epicName: string | null;
  projectKey: string;  // e.g., "DATA", "BUSI"
}

export interface Sprint {
  id: string;
  name: string;
  state: 'active' | 'future' | 'closed';
  isCurrent: boolean;
  projectKey: string;  // e.g., "DATA", "BUSI"
}

export interface TerminalSession {
  id: string;
  ticketKey: string;
  pid: number;
  createdAt: Date;
  lastOutput: string;
  outputBuffer: string[];
  // tmux integration fields
  tmuxSession?: string;      // tmux session name (e.g., "daeshboard-DATA-1234")
  isRecovered?: boolean;     // true if session was recovered from existing tmux session
}

export interface PRInfo {
  number: number;
  title: string;
  url: string;
  totalComments: number;
  resolvedCount: number;
  unresolvedCount: number;
  commentSummaries: string[];  // Brief summaries of key comments
}

// Activity types for the summary log
export type ActivityType =
  | 'task_done'           // Completed task/work item
  | 'task_pending'        // Task still to be done
  | 'pr_submitted'        // PR was created/submitted
  | 'pr_approved'         // PR was approved
  | 'pr_merged'           // PR was merged
  | 'pr_changes'          // Changes requested on PR
  | 'question'            // Question needing answer
  | 'blocker'             // Blocker or impediment
  | 'comment'             // General comment/update
  | 'investigation'       // Research or investigation
  | 'decision';           // Decision was made

export interface ActivityEntry {
  type: ActivityType;
  text: string;
  timestamp?: string;     // ISO date string if known
  source?: 'jira' | 'github' | 'terminal' | 'docs';
  metadata?: {
    prNumber?: number;
    prUrl?: string;
    author?: string;
  };
}

export interface Summary {
  accomplishments: string[];
  outstandingQuestions: string[];
  activityLog: ActivityEntry[];  // New activity log format
  lastUpdated: Date | null;
  // Enhanced data sources
  jiraCommentCount?: number;
  prInfo?: PRInfo[];
}

export interface TicketState {
  ticket: JiraTicket;
  session: TerminalSession | null;
  summary: Summary;
}

// Bedrock model IDs - All available Claude models
// Note: Claude 4.x models require inference profile IDs with 'us.' or 'global.' prefix
export const BEDROCK_MODELS = {
  // Claude 4.x Opus models (most capable) - Use US inference profiles
  'opus-4.8': 'us.anthropic.claude-opus-4-8',
  'opus-4.7': 'us.anthropic.claude-opus-4-7',
  'opus-4.6': 'us.anthropic.claude-opus-4-6-v1',
  'opus-4.5': 'us.anthropic.claude-opus-4-5-20251101-v1:0',
  'opus-4.1': 'us.anthropic.claude-opus-4-1-20250805-v1:0',

  // Claude 4.x Sonnet models (balanced)
  'sonnet-4.6': 'anthropic.claude-sonnet-4-6',
  'sonnet-4.5': 'anthropic.claude-sonnet-4-5-20250929-v1:0',
  'sonnet-4': 'anthropic.claude-sonnet-4-20250514-v1:0',

  // Claude 4.x Haiku models (fastest)
  'haiku-4.5': 'anthropic.claude-haiku-4-5-20251001-v1:0',

  // Claude 3.5 models
  'haiku-3.5': 'anthropic.claude-3-5-haiku-20241022-v1:0',

  // Claude 3 models (legacy)
  'sonnet-3': 'anthropic.claude-3-sonnet-20240229-v1:0',
  'sonnet-3-200k': 'anthropic.claude-3-sonnet-20240229-v1:0:200k',
  'sonnet-3-28k': 'anthropic.claude-3-sonnet-20240229-v1:0:28k',
  'haiku-3': 'anthropic.claude-3-haiku-20240307-v1:0',
  'haiku-3-200k': 'anthropic.claude-3-haiku-20240307-v1:0:200k',
  'haiku-3-48k': 'anthropic.claude-3-haiku-20240307-v1:0:48k'
} as const;

export type BedrockModelKey = keyof typeof BEDROCK_MODELS;

export interface JiraProject {
  projectKey: string;        // e.g., "DATA", "BUSI"
  boardId: string;           // Jira board ID
  enabled: boolean;          // Whether to show this project
  pastSprintsCount: number;  // How many past sprints to show (0 = none, -1 = all)
  futureSprintsCount: number; // How many future sprints to show (0 = none, -1 = all)
}

export interface JiraUser {
  email: string;              // e.g., "bclark@anaconda.com"
  displayName: string;        // e.g., "Bryant Clark"
  accountId?: string;         // Jira's internal account ID (optional)
}

export interface Settings {
  user: JiraUser | null;      // Configured Jira user
  appearance: {
    theme: 'dark' | 'light' | 'system';
  };
  models: {
    terminal: BedrockModelKey;  // Model for Claude Code terminal sessions
    summary: BedrockModelKey;   // Model for summary generation
  };
  jira: {
    projects: JiraProject[];
  };
  autoRefresh: {
    refreshAll: boolean;
    refreshAllIntervalMinutes: number;
    documentation: boolean;
    documentationIntervalMinutes: number;
    summary: boolean;
    summaryIntervalMinutes: number;
    costs: boolean;
    costsIntervalMinutes: number;
  };
  skills: {
    enabledSkills: string[];
    skillDirectories: string[];
  };
  directories: {
    terminalDefault: string;
    documentationDefault: string;
    omniWorkingDirectory: string;
  };
  killSession: {
    documentationBehavior: 'never' | 'always_ask' | 'auto_document';
  };
}

const username = process.env.USER || process.env.USERNAME || 'user';

export const defaultSettings: Settings = {
  user: null,  // User must configure on first launch
  appearance: {
    theme: 'system'
  },
  models: {
    terminal: 'opus-4.8',  // Default to latest Opus
    summary: 'haiku-4.5'
  },
  jira: {
    projects: [
      {
        projectKey: 'BUSI',
        boardId: '424',
        enabled: true,
        pastSprintsCount: 0,
        futureSprintsCount: 5
      },
      {
        projectKey: 'DATA',
        boardId: '394',
        enabled: true,
        pastSprintsCount: 0,
        futureSprintsCount: 0
      }
    ]
  },
  autoRefresh: {
    refreshAll: false,
    refreshAllIntervalMinutes: 10,
    documentation: false,
    documentationIntervalMinutes: 3,
    summary: false,
    summaryIntervalMinutes: 5,
    costs: false,
    costsIntervalMinutes: 10
  },
  skills: {
    enabledSkills: ['omni', 'superset', 'convert_superset', 'work', 'prep_pr'],
    skillDirectories: [`/Users/${username}/.claude/skills`]
  },
  directories: {
    terminalDefault: `/Users/${username}/Github/data-build`,
    documentationDefault: `/Users/${username}/Documents/daeshboard_md_files`,
    omniWorkingDirectory: `/Users/${username}/Github`
  },
  killSession: {
    documentationBehavior: 'always_ask'
  }
};
