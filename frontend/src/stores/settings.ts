import { writable, get } from 'svelte/store';

export interface Skill {
  name: string;
  path: string;
  directory: string;
}

// Bedrock model options - All available Claude models
// Note: Claude 4.x Opus models require inference profile IDs with 'us.' prefix
export const BEDROCK_MODELS = {
  // Claude 4.x Opus models (most capable) - Use US inference profiles
  'opus-4.8': { id: 'us.anthropic.claude-opus-4-8', label: 'Claude Opus 4.8' },
  'opus-4.7': { id: 'us.anthropic.claude-opus-4-7', label: 'Claude Opus 4.7' },
  'opus-4.6': { id: 'us.anthropic.claude-opus-4-6-v1', label: 'Claude Opus 4.6' },
  'opus-4.5': { id: 'us.anthropic.claude-opus-4-5-20251101-v1:0', label: 'Claude Opus 4.5' },
  'opus-4.1': { id: 'us.anthropic.claude-opus-4-1-20250805-v1:0', label: 'Claude Opus 4.1' },

  // Claude 4.x Sonnet models (balanced)
  'sonnet-4.6': { id: 'anthropic.claude-sonnet-4-6', label: 'Claude Sonnet 4.6' },
  'sonnet-4.5': { id: 'anthropic.claude-sonnet-4-5-20250929-v1:0', label: 'Claude Sonnet 4.5' },
  'sonnet-4': { id: 'anthropic.claude-sonnet-4-20250514-v1:0', label: 'Claude Sonnet 4' },

  // Claude 4.x Haiku models (fastest)
  'haiku-4.5': { id: 'anthropic.claude-haiku-4-5-20251001-v1:0', label: 'Claude Haiku 4.5' },

  // Claude 3.5 models
  'haiku-3.5': { id: 'anthropic.claude-3-5-haiku-20241022-v1:0', label: 'Claude 3.5 Haiku' },

  // Claude 3 models (legacy)
  'sonnet-3': { id: 'anthropic.claude-3-sonnet-20240229-v1:0', label: 'Claude 3 Sonnet' },
  'sonnet-3-200k': { id: 'anthropic.claude-3-sonnet-20240229-v1:0:200k', label: 'Claude 3 Sonnet (200k)' },
  'sonnet-3-28k': { id: 'anthropic.claude-3-sonnet-20240229-v1:0:28k', label: 'Claude 3 Sonnet (28k)' },
  'haiku-3': { id: 'anthropic.claude-3-haiku-20240307-v1:0', label: 'Claude 3 Haiku' },
  'haiku-3-200k': { id: 'anthropic.claude-3-haiku-20240307-v1:0:200k', label: 'Claude 3 Haiku (200k)' },
  'haiku-3-48k': { id: 'anthropic.claude-3-haiku-20240307-v1:0:48k', label: 'Claude 3 Haiku (48k)' }
} as const;

export type BedrockModelKey = keyof typeof BEDROCK_MODELS;

export interface JiraProject {
  projectKey: string;        // e.g., "DATA", "BUSI"
  boardId: string;           // Jira board ID
  enabled: boolean;          // Whether to show this project
  pastSprintsCount: number;  // How many past sprints to show (0 = none, -1 = all)
  futureSprintsCount: number; // How many future sprints to show (0 = none, -1 = all)
}

export interface Settings {
  appearance: {
    theme: 'dark' | 'light' | 'system';
  };
  models: {
    terminal: BedrockModelKey;
    summary: BedrockModelKey;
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

// Get default skill directory based on username
function getDefaultSkillDirectory(): string {
  // This will be resolved on the backend, but we use a placeholder pattern
  return '~/.claude/skills';
}

const defaultSettings: Settings = {
  appearance: {
    theme: 'system'
  },
  models: {
    terminal: 'opus-4.5',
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
    skillDirectories: [getDefaultSkillDirectory()]
  },
  directories: {
    terminalDefault: '',
    documentationDefault: '',
    omniWorkingDirectory: ''
  },
  killSession: {
    documentationBehavior: 'always_ask'
  }
};

export const settings = writable<Settings>(defaultSettings);
export const availableSkills = writable<Skill[]>([]);
export const directoriesValid = writable<boolean>(false);
export const showDirectorySetup = writable<boolean>(false);

export async function loadSettings(): Promise<Settings> {
  try {
    const response = await fetch('/api/settings');
    const data = await response.json();
    // Ensure all properties exist
    if (!data.skills) {
      data.skills = defaultSettings.skills;
    }
    if (!data.skills.skillDirectories) {
      data.skills.skillDirectories = defaultSettings.skills.skillDirectories;
    }
    if (!data.directories) {
      data.directories = defaultSettings.directories;
    }
    if (!data.killSession) {
      data.killSession = defaultSettings.killSession;
    }
    if (!data.models) {
      data.models = defaultSettings.models;
    }
    // Migrate old settings to new autoRefresh structure
    if (!data.autoRefresh) {
      data.autoRefresh = { ...defaultSettings.autoRefresh };
      // Migrate from old structure if present
      if (data.documentation?.autoDoc !== undefined) {
        data.autoRefresh.documentation = data.documentation.autoDoc;
        data.autoRefresh.documentationIntervalMinutes = data.documentation.autoDocIntervalMinutes || 3;
      }
      if (data.summary?.autoRefresh !== undefined) {
        data.autoRefresh.summary = data.summary.autoRefresh;
        data.autoRefresh.summaryIntervalMinutes = data.summary.autoRefreshIntervalMinutes || 5;
      }
      if (data.costs?.autoRefresh !== undefined) {
        data.autoRefresh.costs = data.costs.autoRefresh;
        data.autoRefresh.costsIntervalMinutes = data.costs.autoRefreshIntervalMinutes || 10;
      }
    }
    settings.set(data);
    applyTheme(data.appearance.theme);
    return data;
  } catch (error) {
    console.error('Failed to load settings:', error);
    return defaultSettings;
  }
}

export async function validateDirectories(): Promise<{ terminalValid: boolean; documentationValid: boolean }> {
  const currentSettings = get(settings);
  const terminalDir = currentSettings.directories?.terminalDefault || '';
  const docDir = currentSettings.directories?.documentationDefault || '';

  let terminalValid = false;
  let documentationValid = false;

  if (terminalDir) {
    try {
      const res = await fetch('/api/directories/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: terminalDir })
      });
      const data = await res.json();
      terminalValid = data.valid;
    } catch {
      terminalValid = false;
    }
  }

  if (docDir) {
    try {
      const res = await fetch('/api/directories/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: docDir })
      });
      const data = await res.json();
      documentationValid = data.valid;
    } catch {
      documentationValid = false;
    }
  }

  const allValid = terminalValid && documentationValid;
  directoriesValid.set(allValid);
  showDirectorySetup.set(!allValid);

  return { terminalValid, documentationValid };
}

export async function createDirectory(path: string): Promise<boolean> {
  try {
    const res = await fetch('/api/directories/create', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path })
    });
    const data = await res.json();
    return data.success;
  } catch {
    return false;
  }
}

export async function loadAvailableSkills(): Promise<void> {
  try {
    const response = await fetch('/api/skills');
    const data: Skill[] = await response.json();
    availableSkills.set(data);
  } catch (error) {
    console.error('Failed to load skills:', error);
  }
}

export async function saveSettings(newSettings: Settings): Promise<void> {
  try {
    const response = await fetch('/api/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(newSettings)
    });
    const data = await response.json();
    settings.set(data);
    applyTheme(data.appearance.theme);
  } catch (error) {
    console.error('Failed to save settings:', error);
  }
}

/**
 * Get the effective theme based on system preference
 */
export function getEffectiveTheme(theme: 'dark' | 'light' | 'system'): 'dark' | 'light' {
  if (theme === 'system') {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return theme;
}

export function applyTheme(theme: 'dark' | 'light' | 'system'): void {
  const effectiveTheme = getEffectiveTheme(theme);

  if (effectiveTheme === 'light') {
    document.documentElement.classList.add('light');
    document.body.classList.remove('bg-dark-bg', 'text-dark-text');
    document.body.classList.add('bg-light-bg', 'text-light-text');
  } else {
    document.documentElement.classList.remove('light');
    document.body.classList.remove('bg-light-bg', 'text-light-text');
    document.body.classList.add('bg-dark-bg', 'text-dark-text');
  }
}

// Listen for system theme changes
if (typeof window !== 'undefined') {
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    const currentSettings = get(settings);
    if (currentSettings.appearance.theme === 'system') {
      applyTheme('system');
    }
  });
}
