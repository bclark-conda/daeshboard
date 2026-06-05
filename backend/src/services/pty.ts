import * as pty from 'node-pty';
import { TerminalSession, BEDROCK_MODELS } from '../types';
import { loadSettings } from './settings';
import {
  getOrCreateSession,
  ticketSessionExists,
  killTicketSession,
  resizeTicketWindow,
  captureTicketPaneContent,
  sendKeysToTicket,
  getSessionName,
  listSessions as listTmuxSessions,
  isTmuxAvailable
} from './tmux';
import {
  createSessionMapping,
  getTmuxSessionForTicket,
  removeSessionMapping,
  extractTicketNumber,
  createOrUpdateSessionMapping,
  getSessionMapping
} from './sessionMapping';

const MAX_BUFFER_LINES = 5000;

interface PtyProcess {
  pty: pty.IPty;
  session: TerminalSession;
  tmuxSession: string;
}

const terminals: Map<string, PtyProcess> = new Map();

// Check if tmux is available at startup
const useTmux = isTmuxAvailable();
if (useTmux) {
  console.log('[pty] tmux detected - using persistent sessions');
} else {
  console.log('[pty] tmux not found - falling back to direct PTY (sessions will not persist)');
}

// Track output handlers so we can update them when reattaching
const outputHandlers: Map<string, (data: string) => void> = new Map();
const exitHandlers: Map<string, (code: number) => void> = new Map();

/**
 * Create or attach to a terminal session for a ticket.
 * Uses tmux for persistence when available.
 */
export async function createTerminal(
  ticketKey: string,
  onData: (data: string) => void,
  onExit: (code: number) => void,
  defaultDir?: string,
  context?: 'jira' | 'pr' | 'adhoc',
  userAssignedName?: string
): Promise<TerminalSession & { alreadyAttached?: boolean }> {
  // Update handlers for this ticket (important for socket reconnections)
  outputHandlers.set(ticketKey, onData);
  exitHandlers.set(ticketKey, onExit);

  // If already attached, return existing session with flag
  const existingTerminal = terminals.get(ticketKey);
  if (existingTerminal) {
    // Return existing session but mark it so frontend knows
    return { ...existingTerminal.session, alreadyAttached: true };
  }

  const cwd = defaultDir || process.env.HOME || '/';

  // Store session context and user-assigned name if provided
  if (useTmux && (context || userAssignedName)) {
    const sessionContext = context || detectSessionContext(ticketKey);
    const tmuxSessionName = getSessionName(ticketKey);
    createOrUpdateSessionMapping(ticketKey, tmuxSessionName, sessionContext, userAssignedName);
  }

  if (useTmux) {
    return createTmuxTerminal(ticketKey, onData, onExit, cwd);
  } else {
    return createDirectTerminal(ticketKey, onData, onExit, cwd);
  }
}

/**
 * Create terminal using tmux backend (persistent)
 */
async function createTmuxTerminal(
  ticketKey: string,
  onData: (data: string) => void,
  onExit: (code: number) => void,
  cwd: string
): Promise<TerminalSession> {
  // First, check if we have a mapped session for this ticket number
  const mappedSession = getTmuxSessionForTicket(ticketKey);
  let tmuxSessionName: string;
  let sessionExisted = false;

  if (mappedSession) {
    // Use the existing mapped session (handles prefix changes)
    tmuxSessionName = mappedSession;
    sessionExisted = true;
    console.log(`[pty] Using mapped session ${mappedSession} for ticket ${ticketKey}`);
  } else {
    // Create new session with current ticket key
    tmuxSessionName = getSessionName(ticketKey);
    sessionExisted = ticketSessionExists(ticketKey);

    // If creating a new session, save the mapping
    if (!sessionExisted) {
      createSessionMapping(ticketKey, tmuxSessionName);
      console.log(`[pty] Created new mapping: ${ticketKey} -> ${tmuxSessionName}`);
    }
  }

  // Get or create the tmux session
  const { session: tmuxInfo, created } = getOrCreateSession(ticketKey, cwd, tmuxSessionName);

  // If session already existed, capture the scrollback buffer for recovery
  let recoveredBuffer: string[] = [];
  if (sessionExisted) {
    const captured = await captureTicketPaneContent(ticketKey);
    if (captured) {
      recoveredBuffer = [captured];
    }
  }

  // Spawn a PTY that attaches to the tmux session
  // This gives us real-time streaming while tmux handles persistence
  const ptyProcess = pty.spawn('tmux', ['attach-session', '-t', tmuxSessionName], {
    name: 'xterm-256color',
    cols: 120,
    rows: 30,
    cwd: process.env.HOME,
    env: {
      ...process.env,
      TERM: 'xterm-256color'
    }
  });

  const session: TerminalSession = {
    id: `${ticketKey}-${Date.now()}`,
    ticketKey,
    pid: ptyProcess.pid,
    createdAt: new Date(),
    lastOutput: '',
    outputBuffer: recoveredBuffer,
    tmuxSession: tmuxSessionName,
    isRecovered: sessionExisted
  };

  ptyProcess.onData((data: string) => {
    session.lastOutput = data;
    session.outputBuffer.push(data);

    if (session.outputBuffer.length > MAX_BUFFER_LINES) {
      session.outputBuffer = session.outputBuffer.slice(-MAX_BUFFER_LINES);
    }

    // Use the latest handler (supports socket reconnections)
    const handler = outputHandlers.get(ticketKey);
    if (handler) handler(data);
  });

  ptyProcess.onExit(({ exitCode }) => {
    // Only remove from our map - the tmux session persists!
    terminals.delete(ticketKey);
    outputHandlers.delete(ticketKey);
    // Use the latest exit handler
    const handler = exitHandlers.get(ticketKey);
    if (handler) handler(exitCode);
    exitHandlers.delete(ticketKey);
  });

  terminals.set(ticketKey, { pty: ptyProcess, session, tmuxSession: tmuxSessionName });

  // If this is a new session (not recovered), CD to the working directory
  if (created && cwd) {
    setTimeout(() => {
      sendKeysToTicket(ticketKey, `cd "${cwd}" && clear\r`);
    }, 100);
  }

  return session;
}

/**
 * Create terminal using direct PTY (fallback, not persistent)
 */
function createDirectTerminal(
  ticketKey: string,
  onData: (data: string) => void,
  onExit: (code: number) => void,
  cwd: string
): TerminalSession {
  const shell = process.env.SHELL || '/bin/zsh';

  const ptyProcess = pty.spawn(shell, [], {
    name: 'xterm-256color',
    cols: 120,
    rows: 30,
    cwd: process.env.HOME,
    env: {
      ...process.env,
      TERM: 'xterm-256color'
    }
  });

  const session: TerminalSession = {
    id: `${ticketKey}-${Date.now()}`,
    ticketKey,
    pid: ptyProcess.pid,
    createdAt: new Date(),
    lastOutput: '',
    outputBuffer: []
  };

  ptyProcess.onData((data: string) => {
    session.lastOutput = data;
    session.outputBuffer.push(data);

    if (session.outputBuffer.length > MAX_BUFFER_LINES) {
      session.outputBuffer = session.outputBuffer.slice(-MAX_BUFFER_LINES);
    }

    // Use the latest handler (supports socket reconnections)
    const handler = outputHandlers.get(ticketKey);
    if (handler) handler(data);
  });

  ptyProcess.onExit(({ exitCode }) => {
    terminals.delete(ticketKey);
    outputHandlers.delete(ticketKey);
    // Use the latest exit handler
    const handler = exitHandlers.get(ticketKey);
    if (handler) handler(exitCode);
    exitHandlers.delete(ticketKey);
  });

  terminals.set(ticketKey, { pty: ptyProcess, session, tmuxSession: '' });

  // CD to default directory if provided
  if (cwd) {
    setTimeout(() => {
      ptyProcess.write(`cd "${cwd}" && clear\r`);
    }, 100);
  }

  return session;
}

export function writeToTerminal(ticketKey: string, data: string): boolean {
  const terminal = terminals.get(ticketKey);

  // If we have an active PTY attachment, write through it
  if (terminal) {
    terminal.pty.write(data);
    return true;
  }

  // If using tmux and session exists but no attachment, send keys directly
  if (useTmux && ticketSessionExists(ticketKey)) {
    return sendKeysToTicket(ticketKey, data);
  }

  return false;
}

export function resizeTerminal(ticketKey: string, cols: number, rows: number): boolean {
  const terminal = terminals.get(ticketKey);

  if (terminal) {
    terminal.pty.resize(cols, rows);
  }

  // Also resize the tmux window if using tmux
  if (useTmux && ticketSessionExists(ticketKey)) {
    resizeTicketWindow(ticketKey, cols, rows);
    return true;
  }

  return !!terminal;
}

/**
 * Kill a terminal session.
 * With tmux, this kills the tmux session entirely (not just detaches).
 */
export function killTerminal(ticketKey: string): boolean {
  const terminal = terminals.get(ticketKey);

  // Kill the PTY attachment if exists
  if (terminal) {
    terminal.pty.kill();
    terminals.delete(ticketKey);
  }

  // Kill the tmux session if using tmux
  if (useTmux) {
    // Check for mapped session first
    const mappedSession = getTmuxSessionForTicket(ticketKey);
    if (mappedSession) {
      // Kill the mapped session directly by name
      try {
        const { execSync } = require('child_process');
        execSync(`tmux kill-session -t "${mappedSession}"`);
        console.log(`[pty] Killed mapped session ${mappedSession} for ticket ${ticketKey}`);
      } catch (e) {
        console.error(`Failed to kill mapped session ${mappedSession}:`, e);
      }
    } else {
      killTicketSession(ticketKey);
    }
    // Remove the mapping after killing
    removeSessionMapping(ticketKey);
  }

  return true;
}

/**
 * Detach from a terminal without killing the tmux session.
 * The session continues running in the background.
 */
export function detachTerminal(ticketKey: string): boolean {
  const terminal = terminals.get(ticketKey);
  if (!terminal) return false;

  // Just kill the PTY attachment, leave tmux session running
  terminal.pty.kill();
  terminals.delete(ticketKey);
  outputHandlers.delete(ticketKey);
  exitHandlers.delete(ticketKey);
  return true;
}

/**
 * Kill all terminal sessions
 */
export async function killAllTerminals(): Promise<string[]> {
  const killed: string[] = [];

  // Kill all attached PTYs
  for (const [ticketKey, terminal] of terminals.entries()) {
    terminal.pty.kill();
    killed.push(ticketKey);
  }
  terminals.clear();
  outputHandlers.clear();
  exitHandlers.clear();

  // Kill all tmux sessions (including detached ones)
  if (useTmux) {
    const tmuxSessions = await listTmuxSessions();
    for (const session of tmuxSessions) {
      killTicketSession(session.ticketKey);
      if (!killed.includes(session.ticketKey)) {
        killed.push(session.ticketKey);
      }
    }
  }

  return killed;
}

/**
 * Detach from all terminals (tmux sessions continue running)
 */
export function detachAllTerminals(): string[] {
  const detached: string[] = [];

  for (const [ticketKey, terminal] of terminals.entries()) {
    terminal.pty.kill();
    detached.push(ticketKey);
  }
  terminals.clear();
  outputHandlers.clear();
  exitHandlers.clear();

  return detached;
}

export function getTerminalSession(ticketKey: string): TerminalSession | null {
  const terminal = terminals.get(ticketKey);
  return terminal?.session || null;
}

/**
 * Get all active terminal sessions (attached PTYs)
 */
export function getAllSessions(): TerminalSession[] {
  return Array.from(terminals.values()).map(t => t.session);
}

/**
 * Get all persistent tmux sessions (including detached ones)
 */
export async function getAllPersistentSessions(): Promise<{
  ticketKey: string;
  attached: boolean;
  tmuxSession: string;
  context?: 'jira' | 'pr' | 'adhoc';
  userAssignedName?: string;
}[]> {
  if (!useTmux) {
    return getAllSessions().map(s => ({
      ticketKey: s.ticketKey,
      attached: true,
      tmuxSession: '',
      context: detectSessionContext(s.ticketKey)
    }));
  }

  const tmuxSessions = await listTmuxSessions();
  return tmuxSessions.map(s => {
    const mapping = getSessionMapping(s.ticketKey);
    return {
      ticketKey: s.ticketKey,
      attached: terminals.has(s.ticketKey),
      tmuxSession: s.name,
      context: mapping?.context || detectSessionContext(s.ticketKey),
      userAssignedName: mapping?.userAssignedName
    };
  });
}

/**
 * Detect session context from session key
 */
function detectSessionContext(sessionKey: string): 'jira' | 'pr' | 'adhoc' {
  if (sessionKey.startsWith('adhoc-')) {
    return 'adhoc';
  }
  if (/^[A-Z]+-\d+$/.test(sessionKey)) {
    return 'jira';
  }
  return 'pr';
}

/**
 * Check if a ticket has a persistent session (even if not attached)
 */
export function hasPersistedSession(ticketKey: string): boolean {
  if (!useTmux) {
    return terminals.has(ticketKey);
  }

  // Check for mapped session first
  const mappedSession = getTmuxSessionForTicket(ticketKey);
  if (mappedSession) {
    const { execSync } = require('child_process');
    try {
      execSync(`tmux has-session -t "${mappedSession}" 2>/dev/null`);
      return true;
    } catch {
      return false;
    }
  }

  return ticketSessionExists(ticketKey);
}

/**
 * Check if a ticket session is currently attached (streaming to browser)
 */
export function isSessionAttached(ticketKey: string): boolean {
  return terminals.has(ticketKey);
}

/**
 * Get the recovered buffer for a persisted session
 */
export async function getPersistedBuffer(ticketKey: string): Promise<string> {
  if (!useTmux) {
    return '';
  }

  // Check for mapped session first
  const mappedSession = getTmuxSessionForTicket(ticketKey);
  if (mappedSession) {
    try {
      const { execSync } = require('child_process');
      const buffer = execSync(
        `tmux capture-pane -t "${mappedSession}" -p -S -50000`,
        { encoding: 'utf-8', maxBuffer: 50 * 1024 * 1024, timeout: 5000 }
      );
      return buffer;
    } catch (error: any) {
      if (error.killed) {
        console.error(`[pty] getPersistedBuffer timed out for ${ticketKey}`);
      }
      return '';
    }
  }

  if (!ticketSessionExists(ticketKey)) {
    return '';
  }
  return captureTicketPaneContent(ticketKey);
}

/**
 * Get the claude command with the model flag from settings
 */
function getClaudeCommand(): string {
  const settings = loadSettings();
  const modelKey = settings.models?.terminal || 'opus-4.5';
  const modelId = BEDROCK_MODELS[modelKey];
  return `claude --model ${modelId}`;
}

export function runSkill(ticketKey: string, skill: string, startClaude: boolean = true): boolean {
  const terminal = terminals.get(ticketKey);
  if (!terminal) return false;

  if (startClaude) {
    const claudeCmd = getClaudeCommand();
    // Use sendKeysToTicket for reliable Enter key handling with tmux
    sendKeysToTicket(ticketKey, `${claudeCmd}\r`);

    setTimeout(() => {
      sendKeysToTicket(ticketKey, `/${skill} ${ticketKey}\r`);
    }, 1500);
  } else {
    sendKeysToTicket(ticketKey, `/${skill} ${ticketKey}\r`);
  }

  return true;
}

export function runSkillInExisting(ticketKey: string, skill: string): boolean {
  return runSkill(ticketKey, skill, false);
}

export function runSkillsWithPrompt(
  ticketKey: string,
  skills: string[],
  prompt: string,
  startClaude: boolean = true
): boolean {
  const terminal = terminals.get(ticketKey);
  if (!terminal) return false;

  // Build the command: skills first, then prompt
  // For ad hoc sessions (adhoc-*), don't pass the session key to skills
  const isAdHoc = ticketKey.startsWith('adhoc-');
  let command = '';
  for (const skill of skills) {
    if (isAdHoc) {
      command += `/${skill} `;
    } else {
      command += `/${skill} ${ticketKey} `;
    }
  }
  if (prompt) {
    command += prompt;
  }
  command = command.trim();

  if (startClaude) {
    const claudeCmd = getClaudeCommand();
    // Use sendKeysToTicket for reliable Enter key handling with tmux
    sendKeysToTicket(ticketKey, `${claudeCmd}\r`);
    setTimeout(() => {
      sendKeysToTicket(ticketKey, `${command}\r`);
    }, 1500);
  } else {
    sendKeysToTicket(ticketKey, `${command}\r`);
  }

  return true;
}

export function runPromptOnly(ticketKey: string, prompt: string, startClaude: boolean = true): boolean {
  const terminal = terminals.get(ticketKey);
  if (!terminal) return false;

  if (startClaude) {
    const claudeCmd = getClaudeCommand();
    // Use sendKeysToTicket for reliable Enter key handling with tmux
    sendKeysToTicket(ticketKey, `${claudeCmd}\r`);
    setTimeout(() => {
      sendKeysToTicket(ticketKey, `${prompt}\r`);
    }, 1500);
  } else {
    sendKeysToTicket(ticketKey, `${prompt}\r`);
  }

  return true;
}
