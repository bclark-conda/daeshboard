import { io, Socket } from 'socket.io-client';

let socket: Socket | null = null;

export function getSocket(): Socket {
  if (!socket) {
    socket = io('http://localhost:3001', {
      transports: ['websocket', 'polling']
    });

    socket.on('connect', () => {
      console.log('Connected to server');
    });

    socket.on('disconnect', () => {
      console.log('Disconnected from server');
    });

    socket.on('connect_error', (error) => {
      console.error('Connection error:', error);
    });
  }

  return socket;
}

export function createTerminal(
  ticketKey: string,
  skill?: string,
  context?: 'jira' | 'pr' | 'adhoc',
  userAssignedName?: string
): void {
  const sock = getSocket();
  sock.emit('terminal:create', { ticketKey, skill, context, userAssignedName });
}

export function sendInput(ticketKey: string, input: string): void {
  const sock = getSocket();
  sock.emit('terminal:input', { ticketKey, input });
}

export function resizeTerminal(ticketKey: string, cols: number, rows: number): void {
  const sock = getSocket();
  sock.emit('terminal:resize', { ticketKey, cols, rows });
}

export function killTerminal(ticketKey: string): void {
  const sock = getSocket();
  sock.emit('terminal:kill', { ticketKey });
}

/**
 * Detach from terminal without killing it (tmux session continues in background)
 */
export function detachTerminal(ticketKey: string): void {
  const sock = getSocket();
  sock.emit('terminal:detach', { ticketKey });
}

/**
 * Check session status for a ticket (whether it has a persisted tmux session)
 */
export async function checkSessionStatus(ticketKey: string): Promise<{
  ticketKey: string;
  hasPersisted: boolean;
  isAttached: boolean;
  buffer: string;
}> {
  const response = await fetch(`http://localhost:3001/api/sessions/${ticketKey}/status`);
  return response.json();
}

/**
 * Get all persistent sessions (including detached ones)
 */
export async function getPersistentSessions(): Promise<{
  ticketKey: string;
  attached: boolean;
  tmuxSession: string;
}[]> {
  const response = await fetch('http://localhost:3001/api/sessions/persistent');
  return response.json();
}

/**
 * Kill all terminal sessions (including tmux)
 */
export function killAllTerminals(): void {
  const sock = getSocket();
  sock.emit('terminal:killAll');
}

/**
 * Detach from all terminals (tmux sessions continue running)
 */
export function detachAllTerminals(): void {
  const sock = getSocket();
  sock.emit('terminal:detachAll');
}

export function runSkillInTerminal(ticketKey: string, skill: string): void {
  const sock = getSocket();
  sock.emit('terminal:runSkill', { ticketKey, skill });
}

export function runSkillsWithPrompt(ticketKey: string, skills: string[], prompt: string, startClaude: boolean): void {
  const sock = getSocket();
  sock.emit('terminal:runSkillsWithPrompt', { ticketKey, skills, prompt, startClaude });
}

export function runPrompt(ticketKey: string, prompt: string, startClaude: boolean): void {
  const sock = getSocket();
  sock.emit('terminal:runPrompt', { ticketKey, prompt, startClaude });
}
