import * as fs from 'fs';
import * as path from 'path';
import { Settings, defaultSettings } from '../types';

const SETTINGS_DIR = path.join(process.env.HOME || '~', '.daeshboard');
const SETTINGS_FILE = path.join(SETTINGS_DIR, 'settings.json');

export function ensureSettingsDir(): void {
  if (!fs.existsSync(SETTINGS_DIR)) {
    fs.mkdirSync(SETTINGS_DIR, { recursive: true });
  }
}

export function loadSettings(): Settings {
  ensureSettingsDir();

  if (!fs.existsSync(SETTINGS_FILE)) {
    saveSettings(defaultSettings);
    return defaultSettings;
  }

  try {
    const data = fs.readFileSync(SETTINGS_FILE, 'utf-8');
    const loaded = JSON.parse(data) as Partial<Settings>;

    // Deep merge with defaults to ensure new settings sections exist
    return {
      ...defaultSettings,
      ...loaded,
      user: loaded.user !== undefined ? loaded.user : defaultSettings.user,
      appearance: { ...defaultSettings.appearance, ...loaded.appearance },
      models: { ...defaultSettings.models, ...loaded.models },
      jira: { ...defaultSettings.jira, ...loaded.jira },
      autoRefresh: { ...defaultSettings.autoRefresh, ...loaded.autoRefresh },
      skills: { ...defaultSettings.skills, ...loaded.skills },
      directories: { ...defaultSettings.directories, ...loaded.directories },
      killSession: { ...defaultSettings.killSession, ...loaded.killSession }
    };
  } catch (error) {
    console.error('Error loading settings, using defaults:', error);
    return defaultSettings;
  }
}

export function saveSettings(settings: Settings): void {
  ensureSettingsDir();
  fs.writeFileSync(SETTINGS_FILE, JSON.stringify(settings, null, 2));
}

export function updateSettings(partial: Partial<Settings>): Settings {
  const current = loadSettings();
  const updated = {
    ...current,
    ...partial,
    user: partial.user !== undefined ? partial.user : current.user,
    appearance: { ...current.appearance, ...partial.appearance },
    models: { ...current.models, ...partial.models },
    jira: { ...current.jira, ...partial.jira },
    autoRefresh: { ...current.autoRefresh, ...partial.autoRefresh },
    skills: { ...current.skills, ...partial.skills },
    directories: { ...current.directories, ...partial.directories },
    killSession: { ...current.killSession, ...partial.killSession }
  };
  saveSettings(updated);
  return updated;
}
