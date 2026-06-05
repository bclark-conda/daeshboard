/**
 * tmux Service for Persistent Terminal Sessions
 *
 * Uses tmux to maintain terminal sessions that persist across:
 * - App restarts
 * - Browser disconnects
 * - Laptop sleep/wake cycles
 *
 * Session naming: daeshboard-{ticketKey}
 */

import { execSync, exec } from 'child_process';
import { promisify } from 'util';

const execAsync = promisify(exec);

export const SESSION_PREFIX = 'daeshboard';

// Timeout for all tmux commands (in milliseconds)
const TMUX_COMMAND_TIMEOUT = 5000; // 5 seconds

/**
 * Execute a sync command with timeout protection
 * Returns null on timeout or error instead of hanging
 */
function execSyncWithTimeout(command: string, timeoutMs: number = TMUX_COMMAND_TIMEOUT): string | null {
  try {
    return execSync(command, {
      encoding: 'utf-8',
      timeout: timeoutMs,
      maxBuffer: 50 * 1024 * 1024, // 50MB buffer
      stdio: ['pipe', 'pipe', 'pipe']
    });
  } catch (error: any) {
    // Log if it was a timeout vs other error
    if (error.killed || error.signal === 'SIGTERM') {
      console.error(`[tmux] Command timed out after ${timeoutMs}ms: ${command.substring(0, 100)}...`);
    }
    return null;
  }
}

export interface TmuxSessionInfo {
  name: string;
  ticketKey: string;
  exists: boolean;
  created: string | null;
  windowWidth: number;
  windowHeight: number;
}

/**
 * Build the tmux session name from a ticket key
 */
export function getSessionName(ticketKey: string): string {
  return `${SESSION_PREFIX}-${ticketKey}`;
}

/**
 * Extract ticket key from session name
 */
export function getTicketKeyFromSession(sessionName: string): string | null {
  if (!sessionName.startsWith(`${SESSION_PREFIX}-`)) {
    return null;
  }
  return sessionName.substring(SESSION_PREFIX.length + 1);
}

/**
 * Check if a tmux session exists
 */
export function sessionExists(sessionName: string): boolean {
  const result = execSyncWithTimeout(`tmux has-session -t "${sessionName}" 2>/dev/null`);
  return result !== null;
}

/**
 * Check if a session exists for a ticket
 */
export function ticketSessionExists(ticketKey: string): boolean {
  return sessionExists(getSessionName(ticketKey));
}

/**
 * Create a new tmux session (detached)
 */
export function createSession(ticketKey: string, cwd: string): TmuxSessionInfo {
  const sessionName = getSessionName(ticketKey);

  if (sessionExists(sessionName)) {
    throw new Error(`Session ${sessionName} already exists`);
  }

  // Create detached session with specified working directory
  // Use -x and -y to set initial size (will be resized when attached)
  const shell = process.env.SHELL || '/bin/zsh';
  const home = process.env.HOME || '/Users/' + process.env.USER;
  const profileFile = shell.includes('zsh') ? '.zshrc' : '.bashrc';

  // Create session and send initialization commands as a single chain
  // This ensures proper sequencing: source profile -> cd to directory -> clear
  execSync(`tmux new-session -d -s "${sessionName}" -x 120 -y 30`);

  // Enable mouse mode for scrolling support
  try {
    execSync(`tmux set-option -t "${sessionName}" -g mouse on`);
    // Set scrollback buffer size
    execSync(`tmux set-option -t "${sessionName}" -g history-limit 50000`);
  } catch {
    // Ignore if options can't be set
  }

  // Send all init commands chained together to ensure proper ordering
  // Set TERM to xterm-256color to match standalone terminal behavior
  const initCmd = `export TERM=xterm-256color && source ${home}/${profileFile} && cd "${cwd}" && clear`;
  try {
    execSync(`tmux send-keys -t "${sessionName}" "${initCmd}" Enter`);
  } catch {
    // Ignore errors - try CD anyway
    try {
      execSync(`tmux send-keys -t "${sessionName}" "cd \\"${cwd}\\" && clear" Enter`);
    } catch {
      // Ignore
    }
  }

  return {
    name: sessionName,
    ticketKey,
    exists: true,
    created: new Date().toISOString(),
    windowWidth: 120,
    windowHeight: 30
  };
}

/**
 * Get or create a session for a ticket
 */
export function getOrCreateSession(ticketKey: string, cwd: string, customSessionName?: string): { session: TmuxSessionInfo; created: boolean } {
  const sessionName = customSessionName || getSessionName(ticketKey);
  const exists = sessionExists(sessionName);

  if (exists) {
    return {
      session: getSessionInfo(sessionName)!,
      created: false
    };
  }

  return {
    session: createSession(ticketKey, cwd),
    created: true
  };
}

/**
 * Get information about a tmux session
 */
export function getSessionInfo(sessionName: string): TmuxSessionInfo | null {
  if (!sessionExists(sessionName)) {
    return null;
  }

  const result = execSyncWithTimeout(
    `tmux display-message -t "${sessionName}" -p "#{window_width}:#{window_height}:#{session_created}"`
  );

  if (!result) {
    return null;
  }

  try {
    const [width, height, created] = result.trim().split(':');
    const ticketKey = getTicketKeyFromSession(sessionName);

    return {
      name: sessionName,
      ticketKey: ticketKey || '',
      exists: true,
      created: created ? new Date(parseInt(created) * 1000).toISOString() : null,
      windowWidth: parseInt(width) || 120,
      windowHeight: parseInt(height) || 30
    };
  } catch {
    return null;
  }
}

/**
 * Kill a tmux session
 */
export function killSession(sessionName: string): boolean {
  const result = execSyncWithTimeout(`tmux kill-session -t "${sessionName}" 2>/dev/null`);
  return result !== null;
}

/**
 * Kill session by ticket key
 */
export function killTicketSession(ticketKey: string): boolean {
  return killSession(getSessionName(ticketKey));
}

/**
 * Send keys to a tmux session
 */
export function sendKeys(sessionName: string, keys: string): boolean {
  if (!sessionExists(sessionName)) {
    return false;
  }

  try {
    // For Enter key, use special tmux key name
    if (keys === '\r' || keys === '\n') {
      execSync(`tmux send-keys -t "${sessionName}" Enter`);
    } else if (keys.endsWith('\r') || keys.endsWith('\n')) {
      // Text followed by Enter
      const text = keys.slice(0, -1);
      // Use -l for literal text to avoid interpretation
      execSync(`tmux send-keys -t "${sessionName}" -l "${text.replace(/"/g, '\\"')}"`);
      execSync(`tmux send-keys -t "${sessionName}" Enter`);
    } else {
      // Just literal text
      execSync(`tmux send-keys -t "${sessionName}" -l "${keys.replace(/"/g, '\\"')}"`);
    }
    return true;
  } catch (error) {
    console.error('Error sending keys to tmux:', error);
    return false;
  }
}

/**
 * Send keys by ticket key
 */
export function sendKeysToTicket(ticketKey: string, keys: string): boolean {
  return sendKeys(getSessionName(ticketKey), keys);
}

/**
 * Resize a tmux window
 */
export function resizeWindow(sessionName: string, cols: number, rows: number): boolean {
  if (!sessionExists(sessionName)) {
    return false;
  }

  try {
    execSync(`tmux resize-window -t "${sessionName}" -x ${cols} -y ${rows} 2>/dev/null`);
    return true;
  } catch {
    // Resize can fail if window is already at minimum size
    return false;
  }
}

/**
 * Resize window by ticket key
 */
export function resizeTicketWindow(ticketKey: string, cols: number, rows: number): boolean {
  return resizeWindow(getSessionName(ticketKey), cols, rows);
}

/**
 * Capture pane content (scrollback buffer)
 * Returns the captured text for buffer recovery
 */
export async function capturePaneContent(sessionName: string, lines: number = 5000): Promise<string> {
  if (!sessionExists(sessionName)) {
    return '';
  }

  try {
    // -p prints to stdout, -S -N starts N lines from the beginning of history
    const { stdout } = await execAsync(
      `tmux capture-pane -t "${sessionName}" -p -S -${lines} 2>/dev/null`,
      { timeout: TMUX_COMMAND_TIMEOUT, maxBuffer: 50 * 1024 * 1024 }
    );
    return stdout;
  } catch (error: any) {
    if (error.killed) {
      console.error(`[tmux] capture-pane timed out for ${sessionName}`);
    }
    return '';
  }
}

/**
 * Capture pane content by ticket key
 */
export async function captureTicketPaneContent(ticketKey: string, lines: number = 5000): Promise<string> {
  return capturePaneContent(getSessionName(ticketKey), lines);
}

/**
 * List all daeshboard tmux sessions
 */
export async function listSessions(): Promise<TmuxSessionInfo[]> {
  try {
    const { stdout } = await execAsync(
      `tmux list-sessions -F "#{session_name}:#{window_width}:#{window_height}:#{session_created}" 2>/dev/null`,
      { timeout: TMUX_COMMAND_TIMEOUT }
    );

    const sessions: TmuxSessionInfo[] = [];

    for (const line of stdout.trim().split('\n')) {
      if (!line) continue;

      const [name, width, height, created] = line.split(':');

      if (name.startsWith(`${SESSION_PREFIX}-`)) {
        const ticketKey = getTicketKeyFromSession(name);
        sessions.push({
          name,
          ticketKey: ticketKey || '',
          exists: true,
          created: created ? new Date(parseInt(created) * 1000).toISOString() : null,
          windowWidth: parseInt(width) || 120,
          windowHeight: parseInt(height) || 30
        });
      }
    }

    return sessions;
  } catch {
    // tmux server not running or no sessions
    return [];
  }
}

/**
 * Check if tmux is available on the system
 */
export function isTmuxAvailable(): boolean {
  try {
    execSync('which tmux', { encoding: 'utf-8' });
    return true;
  } catch {
    return false;
  }
}

/**
 * Get the current pane command (what's running in the pane)
 */
export function getPaneCommand(sessionName: string): string | null {
  if (!sessionExists(sessionName)) {
    return null;
  }

  try {
    const result = execSync(
      `tmux list-panes -t "${sessionName}" -F "#{pane_current_command}"`,
      { encoding: 'utf-8' }
    ).trim();
    return result || null;
  } catch {
    return null;
  }
}

/**
 * Check if Claude is likely running in the session
 * (based on pane command being 'node' and content indicators)
 */
export async function isClaudeRunning(sessionName: string): Promise<boolean> {
  const cmd = getPaneCommand(sessionName);
  if (!cmd || cmd === 'bash' || cmd === 'zsh' || cmd === 'sh' || cmd === 'fish') {
    return false;
  }

  // Check pane content for Claude indicators
  const content = await capturePaneContent(sessionName, 50);
  const clean = content.replace(/\x1b\[[0-9;]*[a-zA-Z]/g, '');

  return clean.includes('Claude Code') ||
         clean.includes('claude>') ||
         clean.includes('What would you like to do?') ||
         clean.includes('How can I help');
}

/**
 * Check if Claude is running by ticket key
 */
export async function isClaudeRunningForTicket(ticketKey: string): Promise<boolean> {
  return isClaudeRunning(getSessionName(ticketKey));
}
