import { exec } from 'child_process';
import { promisify } from 'util';
import { JiraTicket, Sprint, JiraProject } from '../types';
import { loadSettings } from './settings';

const execAsync = promisify(exec);

// Cache for Epic info to avoid repeated lookups
const epicCache = new Map<string, { key: string; summary: string } | null>();

export async function getSprints(projects: JiraProject[]): Promise<Sprint[]> {
  const allSprints: Sprint[] = [];

  for (const project of projects) {
    if (!project.enabled) continue;

    try {
      const { stdout } = await execAsync(
        `jira sprint list --table -p ${project.projectKey} --columns ID,NAME,STATE --state "active,future,closed"`
      );

      const lines = stdout.trim().split('\n');
      if (lines.length <= 1) continue;

      const projectSprints: Sprint[] = [];

      for (let i = 1; i < lines.length; i++) {
        const line = lines[i];
        // Collapse multiple tabs into one, then split
        const parts = line.replace(/\t+/g, '\t').split('\t');

        if (parts.length >= 3) {
          const state = parts[2]?.trim().toLowerCase() || '';
          projectSprints.push({
            id: parts[0]?.trim() || '',
            name: parts[1]?.trim() || '',
            state: state as 'active' | 'future' | 'closed',
            isCurrent: state === 'active',
            projectKey: project.projectKey
          });
        }
      }

      // Apply filtering based on project settings
      const filteredSprints = filterSprintsByProject(projectSprints, project);
      allSprints.push(...filteredSprints);
    } catch (error) {
      console.error(`Error fetching sprints for project ${project.projectKey}:`, error);
    }
  }

  return allSprints;
}

function filterSprintsByProject(sprints: Sprint[], project: JiraProject): Sprint[] {
  // Separate sprints by state
  const active = sprints.filter(s => s.state === 'active');
  const future = sprints.filter(s => s.state === 'future');
  const closed = sprints.filter(s => s.state === 'closed').reverse(); // Most recent first

  const result: Sprint[] = [...active]; // Always include active sprints

  // Add future sprints
  if (project.futureSprintsCount === -1) {
    result.push(...future);
  } else if (project.futureSprintsCount > 0) {
    result.push(...future.slice(0, project.futureSprintsCount));
  }

  // Add past sprints
  if (project.pastSprintsCount === -1) {
    result.push(...closed);
  } else if (project.pastSprintsCount > 0) {
    result.push(...closed.slice(0, project.pastSprintsCount));
  }

  return result;
}

export async function getSprintTickets(sprintId?: string, projectKey?: string): Promise<JiraTicket[]> {
  try {
    // Get configured user email from settings
    const settings = loadSettings();
    const userEmail = settings.user?.email || 'bclark@anaconda.com'; // Fallback to default

    const sprintArg = sprintId ? sprintId : '--current';
    const projectArg = projectKey ? `-p ${projectKey}` : '';
    const { stdout } = await execAsync(
      `jira sprint list ${sprintArg} ${projectArg} --plain -a${userEmail} --columns key,summary,status,assignee,priority,type --delimiter "|"`
    );

    const lines = stdout.trim().split('\n');
    if (lines.length <= 1) return [];

    const tickets: JiraTicket[] = [];

    for (let i = 1; i < lines.length; i++) {
      const line = lines[i];
      const parts = line.split('|');

      if (parts.length >= 3) {
        const ticketKey = parts[0]?.trim() || '';
        const ticketType = parts[5]?.trim() || 'Task';
        // Filter out Epics - only show tasks and subtasks that are directly in the sprint
        if (ticketType.toLowerCase() === 'epic') {
          continue;
        }

        // Extract project key from ticket key (e.g., "DATA-1234" -> "DATA")
        const extractedProjectKey = ticketKey.split('-')[0] || projectKey || '';

        tickets.push({
          key: ticketKey,
          summary: parts[1]?.trim() || '',
          status: parts[2]?.trim() || '',
          assignee: parts[3]?.trim() || '',
          priority: parts[4]?.trim() || '',
          type: ticketType,
          parentKey: null,
          epicKey: null,
          epicName: null,
          projectKey: extractedProjectKey
        });
      }
    }

    // Fetch subtasks for tickets that might have them (Tasks, Stories)
    const ticketsWithSubtasks = await fetchSubtasksForTickets(tickets);

    // Fetch Epic information for all tickets
    const ticketsWithEpics = await fetchEpicInfoForTickets(ticketsWithSubtasks);
    return ticketsWithEpics;
  } catch (error) {
    console.error('Error fetching Jira tickets:', error);
    return [];
  }
}

async function fetchSubtasksForTickets(tickets: JiraTicket[]): Promise<JiraTicket[]> {
  const result: JiraTicket[] = [...tickets];

  // Find tickets that could have subtasks (Tasks, Stories, etc. - not Sub-tasks)
  const parentTickets = tickets.filter(t =>
    t.type.toLowerCase() !== 'sub-task' &&
    t.type.toLowerCase() !== 'subtask'
  );

  // Batch fetch subtasks for all parent tickets
  for (const parent of parentTickets) {
    try {
      const { stdout } = await execAsync(
        `jira issue list --plain -q"parent = ${parent.key}" --columns key,summary,status,assignee,priority,type --delimiter "|" 2>/dev/null`
      );

      const lines = stdout.trim().split('\n');
      if (lines.length <= 1) continue;

      for (let i = 1; i < lines.length; i++) {
        const line = lines[i];
        const parts = line.split('|');

        if (parts.length >= 3) {
          const subtaskKey = parts[0]?.trim() || '';
          // Only add if not already in the list
          if (!result.find(t => t.key === subtaskKey)) {
            const subtaskProjectKey = subtaskKey.split('-')[0] || parent.projectKey;
            result.push({
              key: subtaskKey,
              summary: parts[1]?.trim() || '',
              status: parts[2]?.trim() || '',
              assignee: parts[3]?.trim() || '',
              priority: parts[4]?.trim() || '',
              type: parts[5]?.trim() || 'Sub-task',
              parentKey: parent.key,
              epicKey: null,  // Will be populated from parent's epic
              epicName: null,
              projectKey: subtaskProjectKey
            });
          }
        }
      }
    } catch {
      // Silently continue if no subtasks found
    }
  }

  return result;
}

async function getEpicForTicket(ticketKey: string): Promise<{ key: string; summary: string } | null> {
  // Check cache first
  if (epicCache.has(ticketKey)) {
    return epicCache.get(ticketKey) || null;
  }

  try {
    const { stdout } = await execAsync(
      `jira issue view ${ticketKey} --raw 2>/dev/null`
    );

    const data = JSON.parse(stdout);
    const parent = data.fields?.parent;

    if (parent && parent.fields?.issuetype?.name === 'Epic') {
      const epicInfo = {
        key: parent.key,
        summary: parent.fields.summary || ''
      };
      epicCache.set(ticketKey, epicInfo);
      return epicInfo;
    }

    epicCache.set(ticketKey, null);
    return null;
  } catch {
    epicCache.set(ticketKey, null);
    return null;
  }
}

async function fetchEpicInfoForTickets(tickets: JiraTicket[]): Promise<JiraTicket[]> {
  // Fetch Epic info for all non-subtask tickets in parallel
  const nonSubtasks = tickets.filter(t =>
    t.type.toLowerCase() !== 'sub-task' &&
    t.type.toLowerCase() !== 'subtask'
  );

  const epicPromises = nonSubtasks.map(async (ticket) => {
    const epic = await getEpicForTicket(ticket.key);
    return { ticketKey: ticket.key, epic };
  });

  const epicResults = await Promise.all(epicPromises);
  const epicMap = new Map<string, { key: string; summary: string } | null>();

  for (const result of epicResults) {
    epicMap.set(result.ticketKey, result.epic);
  }

  // Update tickets with Epic info
  return tickets.map(ticket => {
    // For subtasks, inherit Epic from their parent
    if (ticket.parentKey) {
      const parentEpic = epicMap.get(ticket.parentKey);
      if (parentEpic) {
        return { ...ticket, epicKey: parentEpic.key, epicName: parentEpic.summary };
      }
    } else {
      const epic = epicMap.get(ticket.key);
      if (epic) {
        return { ...ticket, epicKey: epic.key, epicName: epic.summary };
      }
    }
    return ticket;
  });
}

export async function getCurrentSprintTickets(): Promise<JiraTicket[]> {
  return getSprintTickets();
}

export interface TicketDetails {
  key: string;
  summary: string;
  status: string;
  assignee: string;
  priority: string;
  type: string;
  description: string;
}

export async function getTicketDetails(ticketKey: string): Promise<TicketDetails | null> {
  try {
    const { stdout } = await execAsync(
      `jira issue view --plain ${ticketKey}`
    );

    const lines = stdout.split('\n');
    let summary = '';
    let status = '';
    let assignee = '';
    let priority = '';
    let type = 'Task';
    let description = '';
    let inDescription = false;
    const descriptionLines: string[] = [];

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];

      if (line.startsWith('Summary:')) {
        summary = line.replace('Summary:', '').trim();
        inDescription = false;
      } else if (line.startsWith('Status:')) {
        status = line.replace('Status:', '').trim();
        inDescription = false;
      } else if (line.startsWith('Assignee:')) {
        assignee = line.replace('Assignee:', '').trim();
        inDescription = false;
      } else if (line.startsWith('Priority:')) {
        priority = line.replace('Priority:', '').trim();
        inDescription = false;
      } else if (line.startsWith('Type:')) {
        type = line.replace('Type:', '').trim();
        inDescription = false;
      } else if (line.startsWith('Description:') || line.startsWith('# Description')) {
        inDescription = true;
        const descStart = line.replace('Description:', '').replace('# Description', '').trim();
        if (descStart) descriptionLines.push(descStart);
      } else if (line.startsWith('Comments:') || line.startsWith('# Comments')) {
        inDescription = false;
      } else if (inDescription) {
        descriptionLines.push(line);
      }
    }

    description = descriptionLines.join('\n').trim();

    return { key: ticketKey, summary, status, assignee, priority, type, description };
  } catch (error) {
    console.error(`Error fetching ticket ${ticketKey}:`, error);
    return null;
  }
}

export interface JiraComment {
  author: string;
  created: string;
  body: string;
}

export async function getTicketComments(ticketKey: string): Promise<JiraComment[]> {
  try {
    const { stdout } = await execAsync(
      `jira issue view --plain ${ticketKey} --comments 50`
    );

    const comments: JiraComment[] = [];
    const lines = stdout.split('\n');

    // Find the Comments section
    let inComments = false;
    let currentComment: Partial<JiraComment> = {};
    let bodyLines: string[] = [];

    for (const line of lines) {
      if (line.startsWith('Comments:') || line.startsWith('# Comments')) {
        inComments = true;
        continue;
      }

      if (!inComments) continue;

      // New comment starts with author @ date pattern
      const commentHeader = line.match(/^(.+?)\s+@\s+(.+)$/);
      if (commentHeader) {
        // Save previous comment if exists
        if (currentComment.author) {
          currentComment.body = bodyLines.join('\n').trim();
          comments.push(currentComment as JiraComment);
        }
        currentComment = {
          author: commentHeader[1].trim(),
          created: commentHeader[2].trim()
        };
        bodyLines = [];
      } else if (currentComment.author) {
        bodyLines.push(line);
      }
    }

    // Save last comment
    if (currentComment.author) {
      currentComment.body = bodyLines.join('\n').trim();
      comments.push(currentComment as JiraComment);
    }

    return comments;
  } catch (error) {
    console.error(`Error fetching comments for ${ticketKey}:`, error);
    return [];
  }
}

// Get non-sprint tickets for a user (excludes tickets from sprint projects)
export async function getOnCallTickets(email: string): Promise<JiraTicket[]> {
  try {
    // Define sprint projects to exclude
    const SPRINT_PROJECTS = ['BUSI', 'DATA', 'DATAN'];

    const { stdout } = await execAsync(
      `jira issue list --plain -a${email} -s"In Progress,Open,To Do" --columns key,summary,status,assignee,priority,type,project --delimiter "|"`
    );

    const lines = stdout.trim().split('\n');
    if (lines.length <= 1) return [];

    const tickets: JiraTicket[] = [];

    for (let i = 1; i < lines.length; i++) {
      const line = lines[i];
      const parts = line.split('|');

      if (parts.length >= 6) {
        const ticketKey = parts[0]?.trim() || '';
        const projectKey = parts[6]?.trim() || ticketKey.split('-')[0] || '';
        const ticketType = parts[5]?.trim() || 'Task';

        // Skip epics and sprint project tickets
        if (ticketType.toLowerCase() === 'epic') {
          continue;
        }
        if (SPRINT_PROJECTS.includes(projectKey)) {
          continue;
        }

        tickets.push({
          key: ticketKey,
          summary: parts[1]?.trim() || '',
          status: parts[2]?.trim() || '',
          assignee: parts[3]?.trim() || '',
          priority: parts[4]?.trim() || '',
          type: ticketType,
          parentKey: null,
          epicKey: null,
          epicName: null,
          projectKey
        });
      }
    }

    // Fetch Epic information for all tickets
    const ticketsWithEpics = await fetchEpicInfoForTickets(tickets);
    return ticketsWithEpics;
  } catch (error) {
    console.error('Error fetching on-call tickets:', error);
    return [];
  }
}
