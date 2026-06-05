<script lang="ts">
  import type { Summary, PRInfo, ActivityEntry, ActivityType } from '../stores/tickets';
  import { updateTicketSummary } from '../stores/tickets';

  export let ticketKey: string;
  export let summary: Summary;
  export let ticketStatus: string = '';

  function getStatusColor(status: string): string {
    const s = status.toLowerCase();
    if (s === 'done' || s.includes('complete') || s.includes('closed')) return 'bg-green-600/30 text-green-300 border-green-500/50';
    if (s === 'in progress' || s.includes('progress')) return 'bg-blue-600/30 text-blue-300 border-blue-500/50';
    if (s === 'blocked' || s.includes('block')) return 'bg-red-600/30 text-red-300 border-red-500/50';
    if (s === 'in review' || s.includes('review')) return 'bg-purple-600/30 text-purple-300 border-purple-500/50';
    return 'bg-gray-600/30 text-gray-300 border-gray-500/50';
  }

  // Activity type styling and icons
  function getActivityStyle(type: ActivityType): { iconClass: string; bgClass: string; borderClass: string } {
    switch (type) {
      case 'task_done':
        return { iconClass: 'text-green-400', bgClass: 'bg-green-600/10', borderClass: 'border-green-500/30' };
      case 'task_pending':
        return { iconClass: 'text-yellow-400', bgClass: 'bg-yellow-600/10', borderClass: 'border-yellow-500/30' };
      case 'pr_submitted':
        return { iconClass: 'text-blue-400', bgClass: 'bg-blue-600/10', borderClass: 'border-blue-500/30' };
      case 'pr_approved':
        return { iconClass: 'text-green-400', bgClass: 'bg-green-600/10', borderClass: 'border-green-500/30' };
      case 'pr_merged':
        return { iconClass: 'text-purple-400', bgClass: 'bg-purple-600/10', borderClass: 'border-purple-500/30' };
      case 'pr_changes':
        return { iconClass: 'text-orange-400', bgClass: 'bg-orange-600/10', borderClass: 'border-orange-500/30' };
      case 'question':
        return { iconClass: 'text-yellow-400', bgClass: 'bg-yellow-600/10', borderClass: 'border-yellow-500/30' };
      case 'blocker':
        return { iconClass: 'text-red-400', bgClass: 'bg-red-600/10', borderClass: 'border-red-500/30' };
      case 'investigation':
        return { iconClass: 'text-cyan-400', bgClass: 'bg-cyan-600/10', borderClass: 'border-cyan-500/30' };
      case 'decision':
        return { iconClass: 'text-indigo-400', bgClass: 'bg-indigo-600/10', borderClass: 'border-indigo-500/30' };
      case 'comment':
      default:
        return { iconClass: 'text-gray-400', bgClass: 'bg-gray-600/10', borderClass: 'border-gray-500/30' };
    }
  }

  function getSourceBadge(source?: string): { text: string; class: string } | null {
    if (!source) return null;
    switch (source) {
      case 'jira':
        return { text: 'Jira', class: 'bg-blue-600/20 text-blue-300' };
      case 'github':
        return { text: 'GitHub', class: 'bg-purple-600/20 text-purple-300' };
      case 'terminal':
        return { text: 'Terminal', class: 'bg-green-600/20 text-green-300' };
      case 'docs':
        return { text: 'Docs', class: 'bg-cyan-600/20 text-cyan-300' };
      default:
        return null;
    }
  }

  let isRefreshing = false;

  async function refreshSummary() {
    isRefreshing = true;
    try {
      const response = await fetch(`/api/summary/${ticketKey}/refresh`, { method: 'POST' });
      const data = await response.json();
      updateTicketSummary(ticketKey, data);
    } catch (error) {
      console.error('Failed to refresh summary:', error);
    } finally {
      isRefreshing = false;
    }
  }

  function formatDate(dateStr: string | null): string {
    if (!dateStr) return 'Never';
    const date = new Date(dateStr);
    const now = new Date();
    const isToday = date.toDateString() === now.toDateString();
    if (isToday) {
      return `Today ${date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
    }
    return date.toLocaleDateString([], { month: 'short', day: 'numeric' }) + ' ' + date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }

  function getTotalPRComments(prInfo: PRInfo[] | undefined): { total: number; resolved: number; unresolved: number } {
    if (!prInfo || prInfo.length === 0) return { total: 0, resolved: 0, unresolved: 0 };
    return prInfo.reduce((acc, pr) => ({
      total: acc.total + pr.totalComments,
      resolved: acc.resolved + pr.resolvedCount,
      unresolved: acc.unresolved + pr.unresolvedCount
    }), { total: 0, resolved: 0, unresolved: 0 });
  }

  function openPRUrl(url: string) {
    window.open(url, '_blank');
  }

  $: prStats = getTotalPRComments(summary.prInfo);
  $: activityLog = summary.activityLog || [];
</script>

<div class="h-full flex flex-col p-4 overflow-hidden">
  <div class="flex items-center justify-between mb-3">
    <div class="flex items-center gap-3">
      <!-- Ticket number and status -->
      <h3 class="text-sm font-bold text-anaconda-green">{ticketKey}</h3>
      {#if ticketStatus}
        <span class="text-xs px-2 py-0.5 rounded border {getStatusColor(ticketStatus)}">{ticketStatus}</span>
      {/if}
      <span class="text-dark-text-secondary">|</span>
      <span class="text-xs font-semibold uppercase tracking-wider text-dark-text-secondary">Activity Log</span>
      <!-- Data source indicators -->
      <div class="flex items-center gap-2 text-xs">
        {#if summary.jiraCommentCount !== undefined && summary.jiraCommentCount > 0}
          <span class="px-2 py-0.5 rounded bg-blue-600/20 text-blue-300 border border-blue-500/30" title="Jira comments">
            {summary.jiraCommentCount} Jira
          </span>
        {/if}
        {#if prStats.total > 0}
          <span
            class="px-2 py-0.5 rounded border {prStats.unresolved > 0 ? 'bg-orange-600/20 text-orange-300 border-orange-500/30' : 'bg-green-600/20 text-green-300 border-green-500/30'}"
            title="PR comments: {prStats.resolved} resolved, {prStats.unresolved} unresolved"
          >
            {prStats.total} PR ({prStats.resolved}✓/{prStats.unresolved}○)
          </span>
        {/if}
      </div>
    </div>
    <div class="flex items-center gap-3">
      <span class="text-xs text-dark-text-secondary" title={summary.lastUpdated ? new Date(summary.lastUpdated).toLocaleString() : 'Never refreshed'}>
        Last Refresh: {formatDate(summary.lastUpdated)}
      </span>
      <button
        class="p-1.5 rounded hover:bg-dark-border transition-colors"
        on:click={refreshSummary}
        disabled={isRefreshing}
        title="Refresh summary"
      >
        <svg class="w-4 h-4 {isRefreshing ? 'animate-spin' : ''}" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
        </svg>
      </button>
    </div>
  </div>

  <!-- Activity Log -->
  <div class="flex-1 overflow-y-auto scrollbar-thin pr-2 space-y-2">
    {#if activityLog.length === 0}
      <div class="text-center py-8">
        <p class="text-sm text-dark-text-secondary italic">Click refresh to generate activity log</p>
      </div>
    {:else}
      {#each activityLog as entry}
        {@const style = getActivityStyle(entry.type)}
        {@const sourceBadge = getSourceBadge(entry.source)}
        <div class="flex items-start gap-3 p-2 rounded border {style.bgClass} {style.borderClass}">
          <!-- Icon -->
          <div class="flex-shrink-0 w-5 h-5 mt-0.5 {style.iconClass}">
            {#if entry.type === 'task_done'}
              <!-- Checkmark circle -->
              <svg viewBox="0 0 20 20" fill="currentColor">
                <path fill-rule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clip-rule="evenodd" />
              </svg>
            {:else if entry.type === 'task_pending'}
              <!-- Clock/pending -->
              <svg viewBox="0 0 20 20" fill="currentColor">
                <path fill-rule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm1-12a1 1 0 10-2 0v4a1 1 0 00.293.707l2.828 2.829a1 1 0 101.415-1.415L11 9.586V6z" clip-rule="evenodd" />
              </svg>
            {:else if entry.type === 'pr_submitted'}
              <!-- Git pull request -->
              <svg viewBox="0 0 20 20" fill="currentColor">
                <path fill-rule="evenodd" d="M5 3a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2V5a2 2 0 00-2-2H5zm9 4a1 1 0 10-2 0v6a1 1 0 102 0V7zm-3 2a1 1 0 10-2 0v4a1 1 0 102 0V9zm-3 3a1 1 0 10-2 0v1a1 1 0 102 0v-1z" clip-rule="evenodd" />
              </svg>
            {:else if entry.type === 'pr_approved'}
              <!-- Thumbs up -->
              <svg viewBox="0 0 20 20" fill="currentColor">
                <path d="M2 10.5a1.5 1.5 0 113 0v6a1.5 1.5 0 01-3 0v-6zM6 10.333v5.43a2 2 0 001.106 1.79l.05.025A4 4 0 008.943 18h5.416a2 2 0 001.962-1.608l1.2-6A2 2 0 0015.56 8H12V4a2 2 0 00-2-2 1 1 0 00-1 1v.667a4 4 0 01-.8 2.4L6.8 7.933a4 4 0 00-.8 2.4z" />
              </svg>
            {:else if entry.type === 'pr_merged'}
              <!-- Merge icon -->
              <svg viewBox="0 0 20 20" fill="currentColor">
                <path fill-rule="evenodd" d="M5 3a2 2 0 00-2 2v2a2 2 0 002 2h2a2 2 0 002-2V5a2 2 0 00-2-2H5zM5 11a2 2 0 00-2 2v2a2 2 0 002 2h2a2 2 0 002-2v-2a2 2 0 00-2-2H5zM11 5a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V5zM14 11a1 1 0 011 1v3h3a1 1 0 110 2h-3v3a1 1 0 11-2 0v-3h-3a1 1 0 110-2h3v-3a1 1 0 011-1z" clip-rule="evenodd" />
              </svg>
            {:else if entry.type === 'pr_changes'}
              <!-- Exclamation triangle -->
              <svg viewBox="0 0 20 20" fill="currentColor">
                <path fill-rule="evenodd" d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z" clip-rule="evenodd" />
              </svg>
            {:else if entry.type === 'question'}
              <!-- Question mark -->
              <svg viewBox="0 0 20 20" fill="currentColor">
                <path fill-rule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-8-3a1 1 0 00-.867.5 1 1 0 11-1.731-1A3 3 0 0113 8a3.001 3.001 0 01-2 2.83V11a1 1 0 11-2 0v-1a1 1 0 011-1 1 1 0 100-2zm0 8a1 1 0 100-2 1 1 0 000 2z" clip-rule="evenodd" />
              </svg>
            {:else if entry.type === 'blocker'}
              <!-- Stop/block -->
              <svg viewBox="0 0 20 20" fill="currentColor">
                <path fill-rule="evenodd" d="M13.477 14.89A6 6 0 015.11 6.524l8.367 8.368zm1.414-1.414L6.524 5.11a6 6 0 018.367 8.367zM18 10a8 8 0 11-16 0 8 8 0 0116 0z" clip-rule="evenodd" />
              </svg>
            {:else if entry.type === 'investigation'}
              <!-- Search/magnifying glass -->
              <svg viewBox="0 0 20 20" fill="currentColor">
                <path fill-rule="evenodd" d="M8 4a4 4 0 100 8 4 4 0 000-8zM2 8a6 6 0 1110.89 3.476l4.817 4.817a1 1 0 01-1.414 1.414l-4.816-4.816A6 6 0 012 8z" clip-rule="evenodd" />
              </svg>
            {:else if entry.type === 'decision'}
              <!-- Lightning bolt -->
              <svg viewBox="0 0 20 20" fill="currentColor">
                <path fill-rule="evenodd" d="M11.3 1.046A1 1 0 0112 2v5h4a1 1 0 01.82 1.573l-7 10A1 1 0 018 18v-5H4a1 1 0 01-.82-1.573l7-10a1 1 0 011.12-.38z" clip-rule="evenodd" />
              </svg>
            {:else}
              <!-- Comment bubble -->
              <svg viewBox="0 0 20 20" fill="currentColor">
                <path fill-rule="evenodd" d="M18 5v8a2 2 0 01-2 2h-5l-5 4v-4H4a2 2 0 01-2-2V5a2 2 0 012-2h12a2 2 0 012 2zM7 8H5v2h2V8zm2 0h2v2H9V8zm6 0h-2v2h2V8z" clip-rule="evenodd" />
              </svg>
            {/if}
          </div>

          <!-- Content -->
          <div class="flex-1 min-w-0">
            <p class="text-sm text-dark-text leading-snug">
              {#if entry.metadata?.prUrl}
                <button
                  class="text-blue-400 hover:text-blue-300 hover:underline font-mono"
                  on:click={() => entry.metadata?.prUrl && openPRUrl(entry.metadata.prUrl)}
                >
                  PR #{entry.metadata.prNumber}
                </button>:
                {entry.text.replace(/PR #?\d+:?\s*/i, '')}
              {:else}
                {entry.text}
              {/if}
            </p>
            {#if sourceBadge || entry.timestamp}
              <div class="flex items-center gap-2 mt-1">
                {#if sourceBadge}
                  <span class="text-xs px-1.5 py-0.5 rounded {sourceBadge.class}">{sourceBadge.text}</span>
                {/if}
                {#if entry.timestamp}
                  <span class="text-xs text-dark-text-secondary">{new Date(entry.timestamp).toLocaleDateString()}</span>
                {/if}
                {#if entry.metadata?.author}
                  <span class="text-xs text-dark-text-secondary">by {entry.metadata.author}</span>
                {/if}
              </div>
            {/if}
          </div>
        </div>
      {/each}
    {/if}
  </div>
</div>

<style>
  :global(.light) .text-dark-text-secondary {
    @apply text-light-text-secondary;
  }

  :global(.light) .hover\:bg-dark-border:hover {
    @apply bg-light-border;
  }

  :global(.light) .bg-dark-bg {
    @apply bg-light-bg;
  }

  :global(.light) .border-dark-border {
    @apply border-light-border;
  }

  :global(.light) .text-dark-text {
    @apply text-light-text;
  }

  /* Custom scrollbar styling */
  .scrollbar-thin {
    scrollbar-width: thin;
    scrollbar-color: rgba(255,255,255,0.2) transparent;
  }

  .scrollbar-thin::-webkit-scrollbar {
    width: 6px;
  }

  .scrollbar-thin::-webkit-scrollbar-track {
    background: transparent;
  }

  .scrollbar-thin::-webkit-scrollbar-thumb {
    background-color: rgba(255,255,255,0.2);
    border-radius: 3px;
  }

  .scrollbar-thin::-webkit-scrollbar-thumb:hover {
    background-color: rgba(255,255,255,0.3);
  }

  :global(.light) .scrollbar-thin {
    scrollbar-color: rgba(0,0,0,0.2) transparent;
  }

  :global(.light) .scrollbar-thin::-webkit-scrollbar-thumb {
    background-color: rgba(0,0,0,0.2);
  }

  :global(.light) .scrollbar-thin::-webkit-scrollbar-thumb:hover {
    background-color: rgba(0,0,0,0.3);
  }
</style>
