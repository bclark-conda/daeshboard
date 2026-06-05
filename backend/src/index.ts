import express from 'express';
import { createServer } from 'http';
import { Server } from 'socket.io';
import cors from 'cors';
import path from 'path';
import fs from 'fs';

import { getCurrentSprintTickets, getSprints, getSprintTickets, getOnCallTickets, getTicketDetails } from './services/jira';
import {
  createTerminal,
  writeToTerminal,
  resizeTerminal,
  killTerminal,
  detachTerminal,
  killAllTerminals,
  detachAllTerminals,
  getTerminalSession,
  getAllSessions,
  getAllPersistentSessions,
  hasPersistedSession,
  isSessionAttached,
  getPersistedBuffer,
  runSkill,
  runSkillInExisting,
  runSkillsWithPrompt,
  runPromptOnly
} from './services/pty';
import { loadSettings, updateSettings } from './services/settings';
import { generateSummary, generateEnhancedSummary } from './services/summary';
import { getPRsForTicket, getPRsForTickets } from './services/github';
import { getAvailableSkills } from './services/skills';
import { getCostComparison } from './services/costs';
import { checkWorktreeAndOmni } from './services/worktree';
import { getHealthMetrics } from './services/health';
import { getAllSessionMappings, extractTicketNumber } from './services/sessionMapping';
import { Summary } from './types';

const app = express();
const server = createServer(app);
const io = new Server(server, {
  cors: {
    origin: ['http://localhost:5173', 'http://localhost:5174', 'http://localhost:3000'],
    methods: ['GET', 'POST']
  }
});

app.use(cors());
app.use(express.json());

const PORT = process.env.PORT || 3001;

const ticketSummaries: Map<string, Summary> = new Map();

app.get('/api/settings', (req, res) => {
  const settings = loadSettings();
  res.json(settings);
});

app.post('/api/settings', (req, res) => {
  const updated = updateSettings(req.body);
  io.emit('settings:updated', updated);
  res.json(updated);
});

// User configuration endpoints
app.get('/api/users/search', async (req, res) => {
  const { query } = req.query;
  if (!query || typeof query !== 'string') {
    res.status(400).json({ error: 'Query parameter required' });
    return;
  }

  try {
    const { searchJiraUsers } = await import('./services/jiraUser');
    const users = await searchJiraUsers(query);
    res.json(users);
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    res.status(500).json({ error: errorMessage });
  }
});

app.post('/api/users/validate', async (req, res) => {
  const { email } = req.body;
  if (!email) {
    res.status(400).json({ error: 'Email required' });
    return;
  }

  try {
    const { validateJiraUser } = await import('./services/jiraUser');
    const user = await validateJiraUser(email);
    if (user) {
      res.json(user);
    } else {
      res.status(404).json({ error: 'User not found' });
    }
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    res.status(500).json({ error: errorMessage });
  }
});

app.get('/api/users/current', async (req, res) => {
  try {
    const { getCurrentJiraUser } = await import('./services/jiraUser');
    const user = await getCurrentJiraUser();
    res.json(user);
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    res.status(500).json({ error: errorMessage });
  }
});

app.get('/api/sprints', async (req, res) => {
  const settings = loadSettings();
  const projects = settings.jira?.projects || [];
  const sprints = await getSprints(projects);
  res.json(sprints);
});

app.get('/api/skills', (req, res) => {
  const settings = loadSettings();
  const skillDirectories = settings.skills?.skillDirectories;
  const skills = getAvailableSkills(skillDirectories);
  res.json(skills);
});

app.post('/api/directories/validate', (req, res) => {
  const { path: dirPath } = req.body as { path: string };
  if (!dirPath) {
    res.status(400).json({ valid: false, error: 'Path required' });
    return;
  }

  try {
    const exists = fs.existsSync(dirPath);
    const isDirectory = exists && fs.statSync(dirPath).isDirectory();
    res.json({ valid: isDirectory, exists, isDirectory });
  } catch (error) {
    res.json({ valid: false, error: 'Unable to access path' });
  }
});

app.post('/api/directories/create', (req, res) => {
  const { path: dirPath } = req.body as { path: string };
  if (!dirPath) {
    res.status(400).json({ success: false, error: 'Path required' });
    return;
  }

  try {
    fs.mkdirSync(dirPath, { recursive: true });
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to create directory' });
  }
});

app.post('/api/directories/browse', async (req, res) => {
  const { exec } = await import('child_process');
  const { promisify } = await import('util');
  const execAsync = promisify(exec);

  try {
    // Use AppleScript to show folder picker on macOS
    const script = `osascript -e 'POSIX path of (choose folder with prompt "Select Directory")'`;
    const { stdout } = await execAsync(script);
    const selectedPath = stdout.trim();
    res.json({ success: true, path: selectedPath });
  } catch (error) {
    // User cancelled or error
    res.json({ success: false, path: null });
  }
});

app.get('/api/tickets', async (req, res) => {
  const sprintId = req.query.sprintId as string | undefined;
  const projectKey = req.query.projectKey as string | undefined;
  const tickets = await getSprintTickets(sprintId, projectKey);
  res.json(tickets);
});

// Get non-sprint tickets for a user
app.get('/api/tickets/non-sprint/:email', async (req, res) => {
  const { email } = req.params;
  if (!email) {
    res.status(400).json({ error: 'Email required' });
    return;
  }

  try {
    const tickets = await getOnCallTickets(email);
    res.json(tickets);
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    console.error(`Error fetching non-sprint tickets for ${email}:`, errorMessage);
    res.status(500).json({ error: errorMessage });
  }
});

// Get single ticket details
app.get('/api/tickets/:ticketKey', async (req, res) => {
  const { ticketKey } = req.params;

  try {
    const { exec } = require('child_process');
    const { promisify } = require('util');
    const execAsync = promisify(exec);

    // Use jira issue view --raw for JSON output
    const { stdout } = await execAsync(
      `jira issue view ${ticketKey} --raw`
    );

    const data = JSON.parse(stdout);

    const ticket = {
      key: data.key || ticketKey,
      summary: data.fields?.summary || '',
      status: data.fields?.status?.name || '',
      assignee: data.fields?.assignee?.displayName || '',
      priority: data.fields?.priority?.name || '',
      type: data.fields?.issuetype?.name || 'Task',
      parentKey: null,
      epicKey: null,
      epicName: null,
      projectKey: ticketKey.split('-')[0] || ''
    };

    res.json(ticket);
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    console.error(`Error fetching ticket ${ticketKey}:`, errorMessage);

    // Check if it's a 404-type error
    if (errorMessage.includes('does not exist') || errorMessage.includes('not found')) {
      res.status(404).json({ error: 'Ticket not found' });
    } else {
      res.status(500).json({ error: errorMessage });
    }
  }
});

// Get single PR status by owner/repo/number
// IMPORTANT: This route must come BEFORE /api/prs/:ticketKey to avoid matching "single" as a ticketKey
app.get('/api/prs/single', async (req, res) => {
  const { owner, repo, prNumber } = req.query;
  if (!owner || !repo || !prNumber) {
    res.status(400).json({ error: 'owner, repo, and prNumber required' });
    return;
  }

  try {
    const { exec } = require('child_process');
    const { promisify } = require('util');
    const execAsync = promisify(exec);
    const { getPRStatus } = await import('./services/github');

    const { stdout } = await execAsync(
      `gh pr view ${prNumber} --repo ${owner}/${repo} --json number,title,state,url,reviewDecision,mergedAt`
    );

    const prData = JSON.parse(stdout);

    // Use the same getPRStatus function that the batch endpoint uses
    const status = getPRStatus(prData);

    res.json({
      number: prData.number,
      title: prData.title,
      state: prData.state,
      url: prData.url,
      reviewDecision: prData.reviewDecision,
      mergedAt: prData.mergedAt,
      status
    });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    console.error(`Error fetching PR ${owner}/${repo}#${prNumber}:`, errorMessage);

    // Return more specific error info
    res.status(500).json({
      error: 'Failed to fetch PR data',
      details: errorMessage,
      owner,
      repo,
      prNumber
    });
  }
});

app.post('/api/prs/batch', async (req, res) => {
  const { ticketKeys } = req.body as { ticketKeys: string[] };
  if (!ticketKeys || !Array.isArray(ticketKeys)) {
    res.status(400).json({ error: 'ticketKeys array required' });
    return;
  }
  const prsMap = await getPRsForTickets(ticketKeys);
  const result: Record<string, any[]> = {};
  prsMap.forEach((prs, key) => {
    result[key] = prs;
  });
  res.json(result);
});

app.get('/api/prs/:ticketKey', async (req, res) => {
  const prs = await getPRsForTicket(req.params.ticketKey);
  res.json(prs);
});

app.get('/api/sessions', (req, res) => {
  const sessions = getAllSessions();
  res.json(sessions);
});

// Get all persistent sessions (including detached tmux sessions)
app.get('/api/sessions/persistent', async (req, res) => {
  const sessions = await getAllPersistentSessions();
  res.json(sessions);
});

// Get orphaned sessions by context
app.get('/api/sessions/orphaned/:context', async (req, res) => {
  const { context } = req.params;

  if (!['jira', 'pr', 'adhoc'].includes(context)) {
    res.status(400).json({ error: 'Invalid context. Must be jira, pr, or adhoc' });
    return;
  }

  try {
    const allSessions = await getAllPersistentSessions();
    const mappings = getAllSessionMappings();

    let orphaned: typeof allSessions = [];

    if (context === 'jira') {
      // Get current tickets from all projects to see what's actually in the sprint board
      const settings = loadSettings();
      const projects = settings.jira?.projects || [];
      const currentTicketKeys = new Set<string>();

      // Fetch tickets for active sprints from all enabled projects
      for (const project of projects) {
        if (!project.enabled) continue;
        try {
          const tickets = await getSprintTickets(undefined, project.projectKey);
          tickets.forEach(t => currentTicketKeys.add(t.key));
        } catch (error) {
          console.error(`Failed to fetch tickets for project ${project.projectKey}:`, error);
        }
      }

      // Find Jira sessions that exist but aren't in current sprint tickets
      orphaned = allSessions.filter(session => {
        const ticketKey = session.ticketKey;
        // Check context first (if available)
        if (session.context && session.context !== 'jira') return false;

        // Check if it's a Jira-style ticket
        const isJiraTicket = /^[A-Z]+-\d+$/.test(ticketKey);
        if (!isJiraTicket) return false;

        // Check if this ticket is in the current sprint
        // If it has a mapping, check the current key; otherwise use the session key
        const ticketNumber = extractTicketNumber(ticketKey);
        if (ticketNumber) {
          const mapping = mappings.find(m => m.ticketNumber === ticketNumber);
          const keyToCheck = mapping ? mapping.currentTicketKey : ticketKey;
          // If the current ticket key is not in the sprint, it's orphaned
          return !currentTicketKeys.has(keyToCheck);
        }

        // No ticket number extracted, check session key directly
        return !currentTicketKeys.has(ticketKey);
      });
    } else if (context === 'pr') {
      // PR sessions are orphaned if they don't match the pattern or aren't in active list
      // This would require tracking which PRs are actively being analyzed
      // For now, filter by context
      orphaned = allSessions.filter(session => session.context === 'pr');
    } else if (context === 'adhoc') {
      // Ad hoc sessions that start with 'adhoc-' or have adhoc context
      orphaned = allSessions.filter(session => {
        return session.context === 'adhoc' || session.ticketKey.startsWith('adhoc-');
      });
    }

    res.json(orphaned);
  } catch (error) {
    console.error(`Error fetching orphaned ${context} sessions:`, error);
    res.status(500).json({ error: 'Failed to fetch orphaned sessions' });
  }
});

// Check if a ticket has a persistent session
app.get('/api/sessions/:ticketKey/status', async (req, res) => {
  const { ticketKey } = req.params;
  const hasPersisted = hasPersistedSession(ticketKey);
  const isAttached = isSessionAttached(ticketKey);

  let buffer = '';
  if (hasPersisted) {
    try {
      // Always capture buffer from tmux, regardless of attachment status
      // Add timeout to prevent hanging
      const bufferPromise = getPersistedBuffer(ticketKey);
      const timeoutPromise = new Promise<string>((resolve) =>
        setTimeout(() => resolve(''), 2000)
      );
      buffer = await Promise.race([bufferPromise, timeoutPromise]);
    } catch (error) {
      console.error(`Error getting buffer for ${ticketKey}:`, error);
      buffer = '';
    }
  }

  res.json({
    ticketKey,
    hasPersisted,
    isAttached,
    buffer: buffer ? buffer.slice(-50000) : '' // Limit buffer size in response
  });
});

// Kill a session (terminate tmux session completely)
app.delete('/api/sessions/:ticketKey', (req, res) => {
  const { ticketKey } = req.params;
  try {
    const success = killTerminal(ticketKey);
    if (success) {
      // Broadcast to all clients so UI updates
      io.emit('terminal:sessionsChanged', { killed: [ticketKey], detached: [] });
      res.json({ success: true, ticketKey });
    } else {
      res.status(404).json({ success: false, error: 'Session not found' });
    }
  } catch (error) {
    console.error(`Error killing session ${ticketKey}:`, error);
    res.status(500).json({ success: false, error: 'Failed to kill session' });
  }
});

app.get('/api/costs', async (req, res) => {
  try {
    const forceRefresh = req.query.refresh === 'true';
    const comparison = await getCostComparison(forceRefresh);
    res.json(comparison);
  } catch (error) {
    console.error('Error fetching costs:', error);
    res.status(500).json({ error: 'Failed to fetch cost data' });
  }
});

app.post('/api/worktree/check', async (req, res) => {
  try {
    const { ticketKey } = req.body;
    if (!ticketKey) {
      res.status(400).json({ error: 'ticketKey required' });
      return;
    }

    const settings = loadSettings();
    const terminalDir = settings.directories?.terminalDefault || '';
    const omniDir = settings.directories?.omniWorkingDirectory || '';

    const result = await checkWorktreeAndOmni(ticketKey, terminalDir, omniDir);
    res.json(result);
  } catch (error) {
    console.error('Error checking worktree:', error);
    res.status(500).json({ error: 'Failed to check worktree' });
  }
});

app.get('/api/health', (req, res) => {
  try {
    const metrics = getHealthMetrics();
    res.json(metrics);
  } catch (error) {
    console.error('Error getting health metrics:', error);
    res.status(500).json({ error: 'Failed to get health metrics' });
  }
});

app.get('/api/summary/:ticketKey', (req, res) => {
  const summary = ticketSummaries.get(req.params.ticketKey);
  res.json(summary || { accomplishments: [], outstandingQuestions: [], activityLog: [], lastUpdated: null });
});

app.post('/api/summary/:ticketKey/refresh', async (req, res) => {
  const { ticketKey } = req.params;
  const settings = loadSettings();

  // Use enhanced summary that pulls from multiple sources (including tmux terminal output)
  const summary = await generateEnhancedSummary(
    ticketKey,
    settings.directories?.terminalDefault || '',
    settings.directories?.documentationDefault || ''
  );
  ticketSummaries.set(ticketKey, summary);

  io.emit('summary:updated', { ticketKey, summary });
  res.json(summary);
});

app.post('/api/summary/refresh-all', async (req, res) => {
  const sessions = getAllSessions();
  const settings = loadSettings();
  const results: Record<string, Summary> = {};

  for (const session of sessions) {
    const summary = await generateEnhancedSummary(
      session.ticketKey,
      settings.directories?.terminalDefault || '',
      settings.directories?.documentationDefault || ''
    );
    ticketSummaries.set(session.ticketKey, summary);
    results[session.ticketKey] = summary;
    io.emit('summary:updated', { ticketKey: session.ticketKey, summary });
  }

  res.json(results);
});

io.on('connection', (socket) => {
  console.log('Client connected:', socket.id);

  socket.on('terminal:create', async (data: {
    ticketKey: string;
    skill?: string;
    context?: 'jira' | 'pr' | 'adhoc';
    userAssignedName?: string;
  }) => {
    const { ticketKey, skill, context, userAssignedName } = data;
    const settings = loadSettings();
    const defaultDir = settings.directories?.terminalDefault;

    try {
      const session = await createTerminal(
        ticketKey,
        (output) => {
          socket.emit('terminal:output', { ticketKey, output });
        },
        (exitCode) => {
          socket.emit('terminal:exit', { ticketKey, exitCode });
        },
        defaultDir,
        context,
        userAssignedName
      );

      // Determine if this is a reattach to an existing PTY or recovery from tmux
      const alreadyAttached = (session as any).alreadyAttached || false;
      const isRecovered = session.isRecovered || false;

      // Send session info including tmux state
      socket.emit('terminal:created', {
        ticketKey,
        session,
        isRecovered: isRecovered,
        alreadyAttached: alreadyAttached,
        tmuxSession: session.tmuxSession || null
      });

      // If recovered from tmux (not just reattached), send the recovered buffer
      if (isRecovered && !alreadyAttached && session.outputBuffer.length > 0) {
        socket.emit('terminal:recovered', {
          ticketKey,
          buffer: session.outputBuffer.join('')
        });
      }

      if (skill && !alreadyAttached) {
        setTimeout(() => {
          runSkill(ticketKey, skill);
        }, 500);
      }
    } catch (error) {
      console.error('Error creating terminal:', error);
      socket.emit('terminal:error', { ticketKey, error: String(error) });
    }
  });

  // Detach from terminal without killing it (tmux session continues)
  socket.on('terminal:detach', (data: { ticketKey: string }) => {
    const success = detachTerminal(data.ticketKey);
    if (success) {
      socket.emit('terminal:detached', { ticketKey: data.ticketKey });
      // Broadcast to all clients so UI updates
      io.emit('terminal:sessionsChanged', { killed: [], detached: [data.ticketKey] });
    }
  });

  socket.on('terminal:input', (data: { ticketKey: string; input: string }) => {
    writeToTerminal(data.ticketKey, data.input);
  });

  socket.on('terminal:resize', (data: { ticketKey: string; cols: number; rows: number }) => {
    resizeTerminal(data.ticketKey, data.cols, data.rows);
  });

  socket.on('terminal:kill', (data: { ticketKey: string }) => {
    const success = killTerminal(data.ticketKey);
    if (success) {
      socket.emit('terminal:killed', { ticketKey: data.ticketKey });
      // Broadcast to all clients so UI updates
      io.emit('terminal:sessionsChanged', { killed: [data.ticketKey], detached: [] });
    }
  });

  // Kill all terminal sessions
  socket.on('terminal:killAll', async () => {
    const killed = await killAllTerminals();
    socket.emit('terminal:allKilled', { ticketKeys: killed });
    // Broadcast to all clients
    io.emit('terminal:sessionsChanged', { killed, detached: [] });
  });

  // Detach from all terminals
  socket.on('terminal:detachAll', () => {
    const detached = detachAllTerminals();
    socket.emit('terminal:allDetached', { ticketKeys: detached });
    // Broadcast to all clients
    io.emit('terminal:sessionsChanged', { killed: [], detached });
  });

  socket.on('terminal:runSkill', (data: { ticketKey: string; skill: string }) => {
    runSkillInExisting(data.ticketKey, data.skill);
  });

  socket.on('terminal:runSkillsWithPrompt', (data: { ticketKey: string; skills: string[]; prompt: string; startClaude: boolean }) => {
    runSkillsWithPrompt(data.ticketKey, data.skills, data.prompt, data.startClaude);
  });

  socket.on('terminal:runPrompt', (data: { ticketKey: string; prompt: string; startClaude: boolean }) => {
    runPromptOnly(data.ticketKey, data.prompt, data.startClaude);
  });

  socket.on('disconnect', () => {
    console.log('Client disconnected:', socket.id);
  });
});

server.listen(PORT, () => {
  console.log(`dAEshboard backend running on port ${PORT}`);
});
