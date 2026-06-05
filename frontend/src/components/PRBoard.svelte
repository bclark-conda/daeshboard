<script lang="ts">
  import { onMount } from 'svelte';
  import { prAnalyses, selectedPR, addPRAnalysis, removePRAnalysis, getPRKey, updatePRSession, updatePRStatus, updatePRTitle, type PRAnalysis, type PRStatus } from '../stores/prs';
  import { createTerminal, killTerminal, runPrompt, getSocket } from '../lib/socket';
  import TmuxStatusIndicator from './TmuxStatusIndicator.svelte';
  import ConfirmDialog from './ConfirmDialog.svelte';

  let prUrl: string = '';
  let prompts: Record<string, string> = {};
  let confirmKillPR: PRAnalysis | null = null;
  let errorMessage: string = '';

  // Fetch PR status from GitHub
  async function fetchPRStatus(pr: PRAnalysis) {
    try {
      const url = `/api/prs/single?owner=${pr.owner}&repo=${pr.repo}&prNumber=${pr.prNumber}`;
      console.log(`[Frontend] Fetching PR status from: ${url}`);
      const response = await fetch(url);
      if (response.ok) {
        const data = await response.json();
        console.log(`[Frontend] Received PR data:`, data);
        updatePRTitle(pr.owner, pr.repo, pr.prNumber, data.title || '');
        updatePRStatus(pr.owner, pr.repo, pr.prNumber, data.status || 'none', data.reviewDecision);
      } else {
        const errorData = await response.json();
        console.error(`Failed to fetch PR status for ${pr.owner}/${pr.repo}#${pr.prNumber}:`, errorData);
        // Keep status as 'none' (Unknown) if fetch fails
      }
    } catch (error) {
      console.error(`Failed to fetch PR status for ${pr.owner}/${pr.repo}#${pr.prNumber}:`, error);
      // Keep status as 'none' (Unknown) if fetch fails
    }
  }

  function getPRStatusColor(status?: PRStatus): string {
    switch (status) {
      case 'merged': return 'bg-anaconda-green text-white';
      case 'approved': return 'border-2 border-anaconda-green text-anaconda-green bg-transparent';
      case 'changes_requested': return 'bg-red-600 text-white';
      case 'open': return 'bg-blue-600 text-white';
      case 'closed': return 'bg-gray-500 text-white';
      default: return 'bg-gray-600 text-white';
    }
  }

  function getPRStatusLabel(status?: PRStatus): string {
    switch (status) {
      case 'merged': return 'Merged';
      case 'approved': return 'Approved';
      case 'changes_requested': return 'Changes Requested';
      case 'open': return 'Open';
      case 'closed': return 'Closed';
      default: return 'Unknown';
    }
  }

  function clearError() {
    errorMessage = '';
  }

  async function launchPRAnalysis() {
    if (!prUrl.trim()) {
      errorMessage = 'Please enter a GitHub PR URL';
      setTimeout(clearError, 3000);
      return;
    }

    try {
      const prKey = addPRAnalysis(prUrl);

      // Find the newly added PR and fetch its status
      const pr = $prAnalyses.find(p => getPRKey(p.owner, p.repo, p.prNumber) === prKey);
      if (pr) {
        fetchPRStatus(pr);
      }

      // Launch terminal with /analyze_pr skill
      selectedPR.set(prKey);
      createTerminal(prKey, 'analyze_pr', 'pr');

      // Clear input
      prUrl = '';
      errorMessage = '';
    } catch (error) {
      errorMessage = error instanceof Error ? error.message : 'Failed to add PR';
      setTimeout(clearError, 3000);
    }
  }

  function selectPR(pr: PRAnalysis) {
    const prKey = getPRKey(pr.owner, pr.repo, pr.prNumber);
    selectedPR.set(prKey);

    // If session exists, reattach to it
    if (pr.hasActiveSession) {
      createTerminal(prKey, undefined, 'pr');
    }
  }

  function handleKillPR(pr: PRAnalysis) {
    const prKey = getPRKey(pr.owner, pr.repo, pr.prNumber);
    killTerminal(prKey);
    removePRAnalysis(pr.owner, pr.repo, pr.prNumber);
    confirmKillPR = null;

    // Clear selection if this was selected
    if ($selectedPR === prKey) {
      selectedPR.set(null);
    }
  }

  function runCommandForPR(pr: PRAnalysis) {
    const prKey = getPRKey(pr.owner, pr.repo, pr.prNumber);
    const prompt = prompts[prKey] || '';

    selectedPR.set(prKey);

    if (!pr.hasActiveSession) {
      // Start new session with prompt
      createTerminal(prKey, undefined, 'pr');
      if (prompt.trim()) {
        setTimeout(() => {
          runPrompt(prKey, prompt, true);
        }, 500);
      }
    } else {
      // Existing session - just run prompt
      if (prompt.trim()) {
        runPrompt(prKey, prompt, false);
      } else {
        // Just reattach
        createTerminal(prKey, undefined, 'pr');
      }
    }

    prompts[prKey] = '';
    prompts = { ...prompts };
  }


  // Auto-recover PR sessions
  async function autoRecoverPRSessions() {
    try {
      const response = await fetch('http://localhost:3001/api/sessions/orphaned/pr');
      if (!response.ok) return;

      const orphanedSessions = await response.json();

      let recoveredCount = 0;
      // Add each orphaned PR session to list
      for (const session of orphanedSessions) {
        const sessionKey = session.ticketKey;

        // Parse PR key back to owner/repo/prNumber
        // Format: owner-repo-prNumber
        const parts = sessionKey.split('-');
        if (parts.length < 3) continue;

        const prNumber = parseInt(parts[parts.length - 1], 10);
        if (isNaN(prNumber)) continue;

        const repo = parts[parts.length - 2];
        const owner = parts.slice(0, parts.length - 2).join('-');

        // Check if already in PR list
        if ($prAnalyses.some(p => getPRKey(p.owner, p.repo, p.prNumber) === sessionKey)) {
          continue;
        }

        // Construct PR URL
        const prUrl = `https://github.com/${owner}/${repo}/pull/${prNumber}`;

        try {
          // Add to PR analyses list
          addPRAnalysis(prUrl);

          // Fetch status
          const pr = $prAnalyses.find(p => getPRKey(p.owner, p.repo, p.prNumber) === sessionKey);
          if (pr) {
            fetchPRStatus(pr);
          }

          recoveredCount++;
        } catch (error) {
          console.error(`Failed to recover PR session ${sessionKey}:`, error);
        }
      }

      if (recoveredCount > 0) {
        console.log(`[PR] Auto-recovered ${recoveredCount} PR sessions`);
      }
    } catch (error) {
      console.error('Failed to auto-recover PR sessions:', error);
    }
  }

  onMount(() => {
    // Auto-recover PR sessions first
    autoRecoverPRSessions();

    // Fetch status for all existing PRs on mount
    $prAnalyses.forEach(pr => {
      fetchPRStatus(pr);
    });

    const socket = getSocket();

    socket.on('terminal:created', ({ ticketKey }) => {
      // Update session status for PR if it matches
      $prAnalyses.forEach(pr => {
        const prKey = getPRKey(pr.owner, pr.repo, pr.prNumber);
        if (prKey === ticketKey) {
          updatePRSession(pr.owner, pr.repo, pr.prNumber, true);
        }
      });
    });

    socket.on('terminal:exit', ({ ticketKey }) => {
      $prAnalyses.forEach(pr => {
        const prKey = getPRKey(pr.owner, pr.repo, pr.prNumber);
        if (prKey === ticketKey) {
          updatePRSession(pr.owner, pr.repo, pr.prNumber, false);
        }
      });
    });

    socket.on('terminal:killed', ({ ticketKey }) => {
      $prAnalyses.forEach(pr => {
        const prKey = getPRKey(pr.owner, pr.repo, pr.prNumber);
        if (prKey === ticketKey) {
          updatePRSession(pr.owner, pr.repo, pr.prNumber, false);
        }
      });
    });
  });
</script>

<div class="p-4">
  <h2 class="text-sm font-semibold uppercase tracking-wider text-dark-text-secondary mb-2">PR Analysis</h2>

  <!-- PR URL Input -->
  <div class="card p-4 mb-4">
    <label class="block text-sm font-medium text-dark-text mb-2">
      GitHub PR URL
    </label>
    <div class="flex gap-2">
      <input
        type="text"
        class="flex-1 text-sm bg-dark-bg border border-dark-border rounded px-3 py-2 text-dark-text placeholder-dark-text-secondary focus:border-anaconda-green focus:outline-none"
        placeholder="https://github.com/owner/repo/pull/123"
        bind:value={prUrl}
        on:keypress={(e) => e.key === 'Enter' && launchPRAnalysis()}
      />
      <button
        class="btn btn-primary text-sm py-2 px-4"
        on:click={launchPRAnalysis}
      >
        <svg class="w-4 h-4 inline-block mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M14 5l7 7m0 0l-7 7m7-7H3" />
        </svg>
        Analyze
      </button>
    </div>
    {#if errorMessage}
      <p class="text-red-500 text-xs mt-2">{errorMessage}</p>
    {/if}
  </div>

  <!-- PR List -->
  {#if $prAnalyses.length === 0}
    <p class="text-dark-text-secondary text-sm py-4">No PRs being analyzed. Paste a GitHub PR URL above to get started.</p>
  {:else}
    <div class="space-y-2">
      {#each $prAnalyses as pr}
        {@const prKey = getPRKey(pr.owner, pr.repo, pr.prNumber)}
        {@const isSelected = $selectedPR === prKey}

        <div
          class="card p-3 cursor-pointer transition-all {isSelected ? 'border-anaconda-green ring-1 ring-anaconda-green' : ''} hover:border-anaconda-green"
          on:click={() => selectPR(pr)}
          on:keypress={(e) => e.key === 'Enter' && selectPR(pr)}
          role="button"
          tabindex="0"
        >
          <div class="flex items-start justify-between gap-2 mb-2">
            <div class="flex-1 min-w-0">
              <div class="flex items-center gap-2 flex-wrap">
                <svg class="w-4 h-4 text-purple-400 flex-shrink-0" fill="currentColor" viewBox="0 0 16 16">
                  <path d="M8 0a8 8 0 108 8 8 8 0 00-8-8zm3.646 11.646L9 9v5H7V9L4.354 11.646l-1.415-1.414L7.293 5.878a1 1 0 011.414 0l4.354 4.354-1.415 1.414z"/>
                </svg>
                <a
                  href={pr.prUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  class="font-mono text-sm text-anaconda-green hover:underline"
                  on:click|stopPropagation
                >
                  {pr.owner}/{pr.repo}#{pr.prNumber}
                </a>
                {#if pr.status}
                  <span class="text-xs px-2 py-0.5 rounded font-medium {getPRStatusColor(pr.status)}">
                    {getPRStatusLabel(pr.status)}
                  </span>
                {/if}
                <button
                  class="text-dark-text-secondary hover:text-anaconda-green transition-colors p-1"
                  on:click|stopPropagation={() => fetchPRStatus(pr)}
                  title="Refresh PR status"
                >
                  <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                  </svg>
                </button>
              </div>
              {#if pr.title}
                <p class="text-sm mt-1 text-dark-text line-clamp-1">{pr.title}</p>
              {/if}
            </div>

            <!-- Kill button -->
            <button
              class="text-xs px-1.5 py-0.5 rounded transition-colors bg-red-600 hover:bg-red-700 text-white"
              on:click|stopPropagation={() => confirmKillPR = pr}
              title="Remove PR analysis"
            >
              <svg class="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>

          <!-- svelte-ignore a11y-click-events-have-key-events a11y-no-static-element-interactions -->
          <div class="mt-2 space-y-2" on:click|stopPropagation>
            <!-- Prompt input -->
            <div class="flex items-center gap-2">
              <input
                type="text"
                class="flex-1 text-xs bg-dark-bg border border-dark-border rounded px-2 py-1 text-dark-text placeholder-dark-text-secondary focus:border-anaconda-green focus:outline-none"
                placeholder="Enter prompt (optional)"
                bind:value={prompts[prKey]}
                on:keypress={(e) => e.key === 'Enter' && runCommandForPR(pr)}
              />
            </div>

            <!-- Run button and status indicator -->
            <div class="flex items-center justify-end gap-2">
              <button
                class="btn btn-primary text-xs py-1 px-3"
                on:click={() => runCommandForPR(pr)}
                title={prompts[prKey]?.trim() ? 'Run prompt' : 'Open terminal'}
              >
                Run
              </button>
              <TmuxStatusIndicator ticketKey={prKey} hasActiveSession={pr.hasActiveSession} />
            </div>
          </div>
        </div>
      {/each}
    </div>
  {/if}
</div>

{#if confirmKillPR}
  <ConfirmDialog
    title="Remove PR Analysis"
    message="This will kill the terminal session and remove {confirmKillPR.owner}/{confirmKillPR.repo}#{confirmKillPR.prNumber} from the list."
    confirmText="Remove"
    confirmClass="bg-red-600 hover:bg-red-700"
    on:confirm={() => confirmKillPR && handleKillPR(confirmKillPR)}
    on:cancel={() => confirmKillPR = null}
  />
{/if}

<style>
  :global(.light) .text-dark-text-secondary {
    @apply text-light-text-secondary;
  }

  :global(.light) .text-dark-text {
    @apply text-light-text;
  }

  :global(.light) .bg-dark-border {
    @apply bg-light-border;
  }

  :global(.light) .bg-dark-bg {
    @apply bg-light-bg;
  }

  :global(.light) .border-dark-border {
    @apply border-light-border;
  }

  :global(.light) .placeholder-dark-text-secondary::placeholder {
    @apply text-light-text-secondary;
  }
</style>
