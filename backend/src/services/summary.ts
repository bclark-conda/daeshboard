import Anthropic from '@anthropic-ai/sdk';
import { Summary, PRInfo, ActivityEntry, ActivityType, BEDROCK_MODELS } from '../types';
import { getTicketComments, getTicketDetails, JiraComment, TicketDetails } from './jira';
import { getPRsForTicket, getPRCommentsForTicket, PRCommentSummary, PullRequest, getPRStatus } from './github';
import { findTicketMdFiles, checkWorktreeAndOmni, TicketMdFile } from './worktree';
import { captureTicketPaneContent, ticketSessionExists } from './tmux';
import { loadSettings } from './settings';

let anthropicClient: Anthropic | null = null;
let anthropicError: string | null = null;

function getClient(): Anthropic | null {
  if (anthropicError) return null;
  if (!anthropicClient) {
    try {
      anthropicClient = new Anthropic();
    } catch (e: any) {
      anthropicError = e?.message || 'Failed to initialize Anthropic client';
      console.error('Anthropic client init error:', anthropicError);
      return null;
    }
  }
  return anthropicClient;
}

interface SummaryContext {
  terminalOutput: string;
  jiraComments: JiraComment[];
  jiraDescription: string;
  ticketStatus: string;
  ticketSummary: string;
  prs: PullRequest[];
  prComments: PRCommentSummary[];
  mdFiles: TicketMdFile[];
}

async function gatherSummaryContext(
  ticketKey: string,
  terminalDirectory: string,
  documentationDirectory: string
): Promise<SummaryContext> {
  // Try to get terminal output from active tmux session
  let terminalOutput = '';
  if (ticketSessionExists(ticketKey)) {
    terminalOutput = await captureTicketPaneContent(ticketKey, 3000);
    // Strip ANSI codes for cleaner parsing
    terminalOutput = terminalOutput.replace(/\x1b\[[0-9;]*[a-zA-Z]/g, '');
  }

  // Gather all data sources in parallel
  const [jiraComments, ticketDetails, prs, worktreeInfo] = await Promise.all([
    getTicketComments(ticketKey),
    getTicketDetails(ticketKey),
    getPRsForTicket(ticketKey),
    checkWorktreeAndOmni(ticketKey, terminalDirectory, '')
  ]);

  // Get PR comments - getPRCommentsForTicket fetches comments for all PRs
  let prComments: PRCommentSummary[] = [];
  try {
    prComments = await getPRCommentsForTicket(ticketKey);
  } catch (e) {
    console.error('Error fetching PR comments:', e);
  }

  const mdFiles = await findTicketMdFiles(
    ticketKey,
    documentationDirectory,
    worktreeInfo.worktreePath || undefined
  );

  return {
    terminalOutput,
    jiraComments,
    jiraDescription: ticketDetails?.description || '',
    ticketStatus: ticketDetails?.status || '',
    ticketSummary: ticketDetails?.summary || '',
    prs,
    prComments,
    mdFiles
  };
}

// Generate comprehensive activity log without AI - this should be useful on its own
function generateFallbackActivityLog(context: SummaryContext, ticketKey: string): ActivityEntry[] {
  const activities: ActivityEntry[] = [];

  // 1. Add PR activities - ALWAYS include these prominently
  for (const pr of context.prs) {
    const status = getPRStatus(pr);

    // PR submitted
    activities.push({
      type: 'pr_submitted',
      text: `PR #${pr.number}: ${pr.title}`,
      timestamp: pr.mergedAt || undefined,
      source: 'github',
      metadata: { prNumber: pr.number, prUrl: pr.url }
    });

    // PR status
    if (status === 'merged') {
      activities.push({
        type: 'pr_merged',
        text: `PR #${pr.number} merged`,
        timestamp: pr.mergedAt || undefined,
        source: 'github',
        metadata: { prNumber: pr.number, prUrl: pr.url }
      });
    } else if (status === 'approved') {
      activities.push({
        type: 'pr_approved',
        text: `PR #${pr.number} approved - ready to merge`,
        source: 'github',
        metadata: { prNumber: pr.number, prUrl: pr.url }
      });
    } else if (status === 'changes_requested') {
      activities.push({
        type: 'pr_changes',
        text: `PR #${pr.number} has changes requested`,
        source: 'github',
        metadata: { prNumber: pr.number, prUrl: pr.url }
      });
    } else if (status === 'open') {
      activities.push({
        type: 'task_pending',
        text: `PR #${pr.number} awaiting review`,
        source: 'github',
        metadata: { prNumber: pr.number, prUrl: pr.url }
      });
    }
  }

  // 2. Add PR comment details
  for (const prSummary of context.prComments) {
    if (prSummary.unresolvedCount > 0) {
      activities.push({
        type: 'pr_changes',
        text: `${prSummary.unresolvedCount} unresolved review comment${prSummary.unresolvedCount > 1 ? 's' : ''} on PR #${prSummary.prNumber}`,
        source: 'github',
        metadata: { prNumber: prSummary.prNumber, prUrl: prSummary.prUrl }
      });

      // Add the actual unresolved comments
      const unresolvedComments = prSummary.comments.filter(c => !c.isResolved);
      for (const comment of unresolvedComments.slice(0, 3)) {
        activities.push({
          type: 'question',
          text: `Review comment from ${comment.author}: ${comment.body.slice(0, 120)}${comment.body.length > 120 ? '...' : ''}`,
          timestamp: comment.createdAt || undefined,
          source: 'github',
          metadata: { author: comment.author, prNumber: prSummary.prNumber, prUrl: prSummary.prUrl }
        });
      }
    }

    if (prSummary.resolvedCount > 0) {
      activities.push({
        type: 'task_done',
        text: `${prSummary.resolvedCount} review comment${prSummary.resolvedCount > 1 ? 's' : ''} resolved on PR #${prSummary.prNumber}`,
        source: 'github',
        metadata: { prNumber: prSummary.prNumber, prUrl: prSummary.prUrl }
      });
    }
  }

  // 3. Add Jira comment activities - include more detail
  for (const comment of context.jiraComments) {
    // Determine the type based on content
    let type: ActivityType = 'comment';
    const lowerBody = comment.body.toLowerCase();

    if (lowerBody.includes('done') || lowerBody.includes('completed') || lowerBody.includes('finished')) {
      type = 'task_done';
    } else if (lowerBody.includes('question') || lowerBody.includes('?') || lowerBody.includes('clarify')) {
      type = 'question';
    } else if (lowerBody.includes('blocked') || lowerBody.includes('blocker') || lowerBody.includes('waiting')) {
      type = 'blocker';
    } else if (lowerBody.includes('decided') || lowerBody.includes('decision') || lowerBody.includes('agreed')) {
      type = 'decision';
    } else if (lowerBody.includes('investigating') || lowerBody.includes('looking into') || lowerBody.includes('researching')) {
      type = 'investigation';
    }

    activities.push({
      type,
      text: `${comment.author}: ${comment.body.slice(0, 150)}${comment.body.length > 150 ? '...' : ''}`,
      timestamp: comment.created,
      source: 'jira',
      metadata: { author: comment.author }
    });
  }

  // 4. Add MD file activities with more context
  for (const file of context.mdFiles) {
    // Try to extract meaningful content from the file
    const lines = file.content.split('\n');
    const titleLine = lines.find(l => l.startsWith('#')) || lines.find(l => l.trim()) || '';
    const cleanTitle = titleLine.replace(/^#+\s*/, '').trim();

    activities.push({
      type: 'task_done',
      text: `Documented: ${cleanTitle || file.name}`,
      source: 'docs'
    });

    // Extract key points from the file
    const bulletPoints = lines.filter(l => l.trim().startsWith('-') || l.trim().startsWith('*'));
    for (const point of bulletPoints.slice(0, 3)) {
      const cleanPoint = point.replace(/^[\s\-\*]+/, '').trim();
      if (cleanPoint.length > 10) {
        activities.push({
          type: 'task_done',
          text: cleanPoint.slice(0, 120) + (cleanPoint.length > 120 ? '...' : ''),
          source: 'docs'
        });
      }
    }
  }

  // 5. Add terminal activity with more context
  if (context.terminalOutput.length > 100) {
    // Try to extract what was actually done from terminal
    const terminalLines = context.terminalOutput.split('\n');

    // Look for dbt commands
    const dbtCommands = terminalLines.filter(l => l.includes('dbt run') || l.includes('dbt test') || l.includes('dbt compile'));
    for (const cmd of dbtCommands.slice(-2)) {
      activities.push({
        type: 'task_done',
        text: `Ran: ${cmd.trim().slice(0, 100)}`,
        source: 'terminal'
      });
    }

    // Look for git commands
    const gitCommands = terminalLines.filter(l => l.includes('git commit') || l.includes('git push'));
    for (const cmd of gitCommands.slice(-2)) {
      activities.push({
        type: 'task_done',
        text: `${cmd.trim().slice(0, 100)}`,
        source: 'terminal'
      });
    }

    // Check if Claude is active
    if (context.terminalOutput.includes('Claude Code') || context.terminalOutput.includes('claude>')) {
      activities.push({
        type: 'investigation',
        text: 'Active Claude Code session - development in progress',
        source: 'terminal'
      });
    }
  }

  // 6. Add pending tasks based on ticket status
  const statusLower = context.ticketStatus.toLowerCase();
  if (statusLower.includes('review')) {
    activities.push({
      type: 'task_pending',
      text: 'Ticket is in Review - awaiting approval',
      source: 'jira'
    });
  } else if (statusLower.includes('progress') || statusLower.includes('build')) {
    activities.push({
      type: 'task_pending',
      text: 'Work in progress',
      source: 'jira'
    });
  } else if (statusLower.includes('blocked')) {
    activities.push({
      type: 'blocker',
      text: 'Ticket is blocked - needs attention',
      source: 'jira'
    });
  }

  // Sort by timestamp (newest first), then by type priority
  const typePriority: Record<ActivityType, number> = {
    'blocker': 0,
    'question': 1,
    'task_pending': 2,
    'pr_changes': 3,
    'pr_submitted': 4,
    'pr_approved': 5,
    'pr_merged': 6,
    'task_done': 7,
    'decision': 8,
    'investigation': 9,
    'comment': 10
  };

  activities.sort((a, b) => {
    // First sort by timestamp if available (newest first)
    if (a.timestamp && b.timestamp) {
      return new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime();
    }
    if (a.timestamp) return -1;
    if (b.timestamp) return 1;

    // Then by type priority (most important first)
    return typePriority[a.type] - typePriority[b.type];
  });

  if (activities.length === 0) {
    activities.push({
      type: 'comment',
      text: `Ticket: ${context.ticketSummary || ticketKey} - No activity logged yet`
    });
  }

  return activities;
}

function buildContextPrompt(context: SummaryContext, ticketKey: string): string {
  const parts: string[] = [];

  // 1. Ticket info
  parts.push(`## Ticket: ${ticketKey}
Status: ${context.ticketStatus || 'Unknown'}
Summary: ${context.ticketSummary || 'Not available'}`);

  // 2. Jira description
  if (context.jiraDescription) {
    parts.push(`## Ticket Description
${context.jiraDescription.slice(0, 2000)}${context.jiraDescription.length > 2000 ? '...' : ''}`);
  }

  // 3. PRs - this is critical!
  if (context.prs.length > 0) {
    const prList = context.prs.map(pr => {
      const status = getPRStatus(pr);
      return `- PR #${pr.number}: "${pr.title}" [${status.toUpperCase()}] ${pr.mergedAt ? `merged ${pr.mergedAt}` : ''}
  URL: ${pr.url}`;
    }).join('\n');
    parts.push(`## Pull Requests (${context.prs.length} total)
${prList}`);
  }

  // 4. PR Comments
  if (context.prComments.length > 0) {
    for (const pr of context.prComments) {
      const commentsList = pr.comments.slice(0, 5).map(c =>
        `- [${c.isResolved ? 'RESOLVED' : 'OPEN'}] ${c.author}: ${c.body.slice(0, 200)}${c.body.length > 200 ? '...' : ''}`
      ).join('\n');
      parts.push(`## PR #${pr.prNumber} Review Comments
${pr.totalComments} total (${pr.resolvedCount} resolved, ${pr.unresolvedCount} unresolved)
${commentsList || '(no comments)'}`);
    }
  }

  // 5. Jira comments
  if (context.jiraComments.length > 0) {
    const commentsText = context.jiraComments.map(c =>
      `- ${c.author} (${c.created}): ${c.body.slice(0, 500)}${c.body.length > 500 ? '...' : ''}`
    ).join('\n');
    parts.push(`## Jira Comments (${context.jiraComments.length} total)
${commentsText}`);
  }

  // 6. MD documentation files
  if (context.mdFiles.length > 0) {
    const filesText = context.mdFiles.map(f =>
      `### ${f.name}
${f.content.slice(0, 2000)}${f.content.length > 2000 ? '\n...(truncated)' : ''}`
    ).join('\n\n');
    parts.push(`## Documentation Files
${filesText}`);
  }

  // 7. Terminal output
  if (context.terminalOutput && context.terminalOutput.trim().length > 100) {
    parts.push(`## Recent Terminal Activity
${context.terminalOutput.slice(-4000)}`);
  }

  return parts.join('\n\n---\n\n');
}

export async function generateSummary(terminalOutput: string): Promise<Summary> {
  return generateEnhancedSummary('UNKNOWN', '', '');
}

export async function generateEnhancedSummary(
  ticketKey: string,
  terminalDirectory: string,
  documentationDirectory: string
): Promise<Summary> {
  console.log(`Generating summary for ${ticketKey}...`);

  // Gather context from all sources
  const context = await gatherSummaryContext(
    ticketKey,
    terminalDirectory,
    documentationDirectory
  );

  console.log(`Context gathered: ${context.prs.length} PRs, ${context.jiraComments.length} Jira comments, ${context.mdFiles.length} MD files`);

  const hasContent = (
    context.terminalOutput.trim().length > 0 ||
    context.jiraComments.length > 0 ||
    context.prs.length > 0 ||
    context.prComments.length > 0 ||
    context.mdFiles.length > 0 ||
    context.jiraDescription.length > 0
  );

  // Build PR info for the response - use prs directly
  const prInfo: PRInfo[] = context.prs.map(pr => {
    const prComment = context.prComments.find(pc => pc.prNumber === pr.number);
    return {
      number: pr.number,
      title: pr.title,
      url: pr.url,
      totalComments: prComment?.totalComments || 0,
      resolvedCount: prComment?.resolvedCount || 0,
      unresolvedCount: prComment?.unresolvedCount || 0,
      commentSummaries: prComment?.comments.slice(0, 3).map(c =>
        `${c.author}: ${c.body.slice(0, 100)}${c.body.length > 100 ? '...' : ''}`
      ) || []
    };
  });

  if (!hasContent) {
    return {
      accomplishments: [],
      outstandingQuestions: [],
      activityLog: [{
        type: 'comment',
        text: `No activity found for ${ticketKey}`
      }],
      lastUpdated: new Date(),
      jiraCommentCount: 0,
      prInfo
    };
  }

  // Generate the fallback activity log first - it's always useful
  const fallbackLog = generateFallbackActivityLog(context, ticketKey);

  // Check if AI is available
  const client = getClient();
  if (!client) {
    console.log('Anthropic client unavailable, using comprehensive fallback summary');
    return {
      accomplishments: fallbackLog.filter(a => a.type === 'task_done' || a.type === 'pr_merged').map(a => a.text),
      outstandingQuestions: fallbackLog.filter(a => a.type === 'question' || a.type === 'blocker' || a.type === 'task_pending' || a.type === 'pr_changes').map(a => a.text),
      activityLog: fallbackLog,
      lastUpdated: new Date(),
      jiraCommentCount: context.jiraComments.length,
      prInfo
    };
  }

  try {
    const contextPrompt = buildContextPrompt(context, ticketKey);

    const settings = loadSettings();
    const summaryModel = BEDROCK_MODELS[settings.models?.summary || 'haiku-4.5'];

    const response = await client.messages.create({
      model: summaryModel,
      max_tokens: 2000,
      messages: [
        {
          role: 'user',
          content: `Analyze the work done on Jira ticket ${ticketKey} and create a detailed activity log.

Your goal: Help the engineer understand WHERE THEY LEFT OFF and WHAT STILL NEEDS TO BE DONE.

Create activity entries with these types:
- task_done: Completed work (include specific details)
- task_pending: Work that still needs to be done
- pr_submitted: A PR was created (ALWAYS include PR number and title)
- pr_approved: A PR was approved
- pr_merged: A PR was merged (ALWAYS include if merged)
- pr_changes: Changes were requested on PR (include reviewer feedback)
- question: Unanswered question needing response
- blocker: Something blocking progress
- investigation: Research/analysis performed
- decision: Key decision made
- comment: General update

DATA TO ANALYZE:
${contextPrompt}

RESPOND WITH THIS JSON FORMAT:
{
  "activityLog": [
    {"type": "pr_merged", "text": "PR #1234 merged: Add new analytics model", "source": "github", "metadata": {"prNumber": 1234}},
    {"type": "task_done", "text": "Implemented fct_user_activity model with daily aggregations", "source": "terminal"},
    {"type": "pr_changes", "text": "Reviewer requested: Add unit tests for edge cases", "source": "github", "metadata": {"prNumber": 1235}},
    {"type": "task_pending", "text": "Need to address PR review comments before merge", "source": "github"},
    {"type": "question", "text": "Waiting for clarification on date range requirements", "source": "jira"}
  ]
}

REQUIREMENTS:
- Include 8-20 detailed activity entries
- ALWAYS include ALL PRs found (${context.prs.length} PRs exist for this ticket)
- Include PR numbers in metadata for any PR-related entry
- Order by importance: blockers/questions first, then pending tasks, then completed work
- Text should be 50-150 characters - be specific, not vague
- Include concrete details (model names, file names, specific changes)
- If work is incomplete, clearly state what's left to do`
        }
      ]
    });

    const content = response.content[0];
    if (content.type === 'text') {
      const jsonMatch = content.text.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]);
        let activityLog: ActivityEntry[] = (parsed.activityLog || []).map((entry: any) => ({
          type: entry.type || 'comment',
          text: entry.text || '',
          timestamp: entry.timestamp,
          source: entry.source,
          metadata: entry.metadata
        }));

        // Ensure all PRs are represented
        for (const pr of context.prs) {
          const hasPR = activityLog.some(a =>
            a.metadata?.prNumber === pr.number ||
            a.text.includes(`#${pr.number}`)
          );
          if (!hasPR) {
            const status = getPRStatus(pr);
            activityLog.unshift({
              type: status === 'merged' ? 'pr_merged' : status === 'approved' ? 'pr_approved' : 'pr_submitted',
              text: `PR #${pr.number}: ${pr.title}`,
              source: 'github',
              metadata: { prNumber: pr.number, prUrl: pr.url }
            });
          }
        }

        // Add PR metadata for pr_* entries if missing
        for (const entry of activityLog) {
          if (entry.type.startsWith('pr_') && !entry.metadata?.prUrl) {
            const prMatch = entry.text.match(/PR #?(\d+)/i);
            if (prMatch) {
              const prNum = parseInt(prMatch[1]);
              const prData = context.prs.find(p => p.number === prNum);
              if (prData) {
                entry.metadata = {
                  ...entry.metadata,
                  prNumber: prNum,
                  prUrl: prData.url
                };
              }
            }
          }
        }

        return {
          accomplishments: activityLog.filter(a => a.type === 'task_done' || a.type === 'pr_merged').map(a => a.text),
          outstandingQuestions: activityLog.filter(a => a.type === 'question' || a.type === 'blocker' || a.type === 'task_pending' || a.type === 'pr_changes').map(a => a.text),
          activityLog,
          lastUpdated: new Date(),
          jiraCommentCount: context.jiraComments.length,
          prInfo
        };
      }
    }

    // Fallback if parsing fails - use the comprehensive fallback
    console.log('AI response parsing failed, using fallback');
    return {
      accomplishments: fallbackLog.filter(a => a.type === 'task_done' || a.type === 'pr_merged').map(a => a.text),
      outstandingQuestions: fallbackLog.filter(a => a.type === 'question' || a.type === 'blocker' || a.type === 'task_pending' || a.type === 'pr_changes').map(a => a.text),
      activityLog: fallbackLog,
      lastUpdated: new Date(),
      jiraCommentCount: context.jiraComments.length,
      prInfo
    };
  } catch (error: any) {
    console.error('Error generating AI summary:', error?.message || error);
    // Use fallback on error
    return {
      accomplishments: fallbackLog.filter(a => a.type === 'task_done' || a.type === 'pr_merged').map(a => a.text),
      outstandingQuestions: fallbackLog.filter(a => a.type === 'question' || a.type === 'blocker' || a.type === 'task_pending' || a.type === 'pr_changes').map(a => a.text),
      activityLog: fallbackLog,
      lastUpdated: new Date(),
      jiraCommentCount: context.jiraComments.length,
      prInfo
    };
  }
}
