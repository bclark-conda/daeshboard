import { exec } from 'child_process';
import { promisify } from 'util';

const execAsync = promisify(exec);

export interface PullRequest {
  number: number;
  title: string;
  state: 'OPEN' | 'MERGED' | 'CLOSED';
  url: string;
  reviewDecision: 'APPROVED' | 'CHANGES_REQUESTED' | 'REVIEW_REQUIRED' | null;
  mergedAt: string | null;
}

export type PRStatus = 'none' | 'open' | 'approved' | 'changes_requested' | 'merged' | 'closed';

export interface TicketPRs {
  ticketKey: string;
  prs: PullRequest[];
}

export async function getPRsForTicket(ticketKey: string): Promise<PullRequest[]> {
  try {
    const { stdout } = await execAsync(
      `gh pr list --repo anaconda/data-build --search "${ticketKey}" --state all --json number,title,state,url,reviewDecision,mergedAt`
    );

    const prs: PullRequest[] = JSON.parse(stdout || '[]');

    // Filter to only PRs that actually contain the ticket key in title
    return prs.filter(pr =>
      pr.title.toUpperCase().includes(ticketKey.toUpperCase())
    );
  } catch (error) {
    console.error(`Error fetching PRs for ${ticketKey}:`, error);
    return [];
  }
}

export async function getPRsForTickets(ticketKeys: string[]): Promise<Map<string, PullRequest[]>> {
  const results = new Map<string, PullRequest[]>();

  // Batch the requests to avoid overwhelming GitHub API
  const batchSize = 5;
  for (let i = 0; i < ticketKeys.length; i += batchSize) {
    const batch = ticketKeys.slice(i, i + batchSize);
    const promises = batch.map(async (key) => {
      const prs = await getPRsForTicket(key);
      return { key, prs };
    });

    const batchResults = await Promise.all(promises);
    for (const { key, prs } of batchResults) {
      results.set(key, prs);
    }
  }

  return results;
}

export function getPRStatus(pr: PullRequest): PRStatus {
  if (pr.state === 'MERGED') {
    return 'merged';
  }
  if (pr.state === 'CLOSED') {
    return 'closed';
  }
  if (pr.state === 'OPEN') {
    if (pr.reviewDecision === 'APPROVED') {
      return 'approved';
    }
    if (pr.reviewDecision === 'CHANGES_REQUESTED') {
      return 'changes_requested';
    }
    return 'open'; // Open but not yet reviewed
  }
  return 'none';
}

export interface PRComment {
  author: string;
  body: string;
  createdAt: string;
  path?: string;
  isResolved: boolean;
}

export interface PRReviewThread {
  isResolved: boolean;
  comments: PRComment[];
}

export interface PRCommentSummary {
  prNumber: number;
  prTitle: string;
  prUrl: string;
  totalComments: number;
  resolvedCount: number;
  unresolvedCount: number;
  comments: PRComment[];
}

export async function getPRComments(prNumber: number): Promise<PRCommentSummary | null> {
  try {
    // Get review threads (code comments) with resolved status
    const { stdout: threadsOutput } = await execAsync(
      `gh pr view ${prNumber} --repo anaconda/data-build --json title,url,reviewThreads`
    );

    const prData = JSON.parse(threadsOutput);
    const comments: PRComment[] = [];
    let resolvedCount = 0;
    let unresolvedCount = 0;

    // Process review threads
    if (prData.reviewThreads) {
      for (const thread of prData.reviewThreads) {
        const isResolved = thread.isResolved || false;
        if (isResolved) {
          resolvedCount++;
        } else {
          unresolvedCount++;
        }

        // Get first comment from thread as representative
        if (thread.comments && thread.comments.length > 0) {
          const firstComment = thread.comments[0];
          comments.push({
            author: firstComment.author?.login || 'Unknown',
            body: firstComment.body || '',
            createdAt: firstComment.createdAt || '',
            path: thread.path || undefined,
            isResolved
          });
        }
      }
    }

    // Get regular PR comments (not code reviews)
    try {
      const { stdout: commentsOutput } = await execAsync(
        `gh pr view ${prNumber} --repo anaconda/data-build --json comments`
      );
      const commentsData = JSON.parse(commentsOutput);
      if (commentsData.comments) {
        for (const comment of commentsData.comments) {
          comments.push({
            author: comment.author?.login || 'Unknown',
            body: comment.body || '',
            createdAt: comment.createdAt || '',
            isResolved: false // Regular comments don't have resolved status
          });
          unresolvedCount++;
        }
      }
    } catch {
      // Ignore if no regular comments
    }

    return {
      prNumber,
      prTitle: prData.title || '',
      prUrl: prData.url || '',
      totalComments: comments.length,
      resolvedCount,
      unresolvedCount,
      comments
    };
  } catch (error) {
    console.error(`Error fetching PR comments for #${prNumber}:`, error);
    return null;
  }
}

export async function getPRCommentsForTicket(ticketKey: string): Promise<PRCommentSummary[]> {
  const prs = await getPRsForTicket(ticketKey);
  const summaries: PRCommentSummary[] = [];

  for (const pr of prs) {
    const summary = await getPRComments(pr.number);
    if (summary) {
      summaries.push(summary);
    }
  }

  return summaries;
}
