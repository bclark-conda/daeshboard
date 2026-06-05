import { writable } from 'svelte/store';

export type PRStatus = 'none' | 'open' | 'approved' | 'changes_requested' | 'merged' | 'closed';

export interface PRAnalysis {
  prUrl: string;
  prNumber: number;
  repo: string;
  owner: string;
  title?: string;
  hasActiveSession: boolean;
  createdAt: string;
  status?: PRStatus;
  reviewDecision?: string | null;
}

export const prAnalyses = writable<PRAnalysis[]>([]);
export const selectedPR = writable<string | null>(null);

/**
 * Parse GitHub PR URL to extract owner, repo, and PR number
 */
export function parsePRUrl(url: string): { owner: string; repo: string; prNumber: number } | null {
  const match = url.match(/github\.com\/([^\/]+)\/([^\/]+)\/pull\/(\d+)/);
  if (!match) return null;

  return {
    owner: match[1],
    repo: match[2],
    prNumber: parseInt(match[3], 10)
  };
}

/**
 * Generate a unique key for a PR analysis
 */
export function getPRKey(owner: string, repo: string, prNumber: number): string {
  return `${owner}-${repo}-${prNumber}`;
}

/**
 * Add a new PR analysis
 */
export function addPRAnalysis(prUrl: string) {
  const parsed = parsePRUrl(prUrl);
  if (!parsed) {
    throw new Error('Invalid GitHub PR URL');
  }

  const prKey = getPRKey(parsed.owner, parsed.repo, parsed.prNumber);

  prAnalyses.update(items => {
    // Don't add duplicates
    if (items.find(item => getPRKey(item.owner, item.repo, item.prNumber) === prKey)) {
      return items;
    }

    return [...items, {
      prUrl,
      prNumber: parsed.prNumber,
      repo: parsed.repo,
      owner: parsed.owner,
      hasActiveSession: false,
      createdAt: new Date().toISOString(),
      status: 'none' as PRStatus // Initialize with 'none' until fetched
    }];
  });

  return prKey;
}

/**
 * Remove a PR analysis
 */
export function removePRAnalysis(owner: string, repo: string, prNumber: number) {
  const prKey = getPRKey(owner, repo, prNumber);

  prAnalyses.update(items =>
    items.filter(item => getPRKey(item.owner, item.repo, item.prNumber) !== prKey)
  );
}

/**
 * Update PR session status
 */
export function updatePRSession(owner: string, repo: string, prNumber: number, hasActiveSession: boolean) {
  prAnalyses.update(items =>
    items.map(item => {
      if (item.owner === owner && item.repo === repo && item.prNumber === prNumber) {
        return { ...item, hasActiveSession };
      }
      return item;
    })
  );
}

/**
 * Update PR title (fetched from GitHub)
 */
export function updatePRTitle(owner: string, repo: string, prNumber: number, title: string) {
  prAnalyses.update(items =>
    items.map(item => {
      if (item.owner === owner && item.repo === repo && item.prNumber === prNumber) {
        return { ...item, title };
      }
      return item;
    })
  );
}

/**
 * Update PR status (fetched from GitHub)
 */
export function updatePRStatus(owner: string, repo: string, prNumber: number, status: PRStatus, reviewDecision?: string | null) {
  prAnalyses.update(items =>
    items.map(item => {
      if (item.owner === owner && item.repo === repo && item.prNumber === prNumber) {
        return { ...item, status, reviewDecision };
      }
      return item;
    })
  );
}
