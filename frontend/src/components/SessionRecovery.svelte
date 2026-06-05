<script lang="ts">
  import { onMount } from 'svelte';
  import { getPersistentSessions } from '../lib/socket';

  export let currentView: 'jira' | 'pr' | 'adhoc';
  export let knownSessions: Set<string>; // Sessions known to the current view
  export let onRecover: (sessionKey: string, userAssignedName?: string) => void;

  interface OrphanedSession {
    ticketKey: string;
    sessionName: string;
    userAssignedName?: string;
  }

  let orphanedSessions: OrphanedSession[] = [];
  let showRecoveryPanel = false;
  let isLoading = false;

  async function scanForOrphans() {
    isLoading = true;
    try {
      // Use context-aware endpoint
      const response = await fetch(`http://localhost:3001/api/sessions/orphaned/${currentView}`);
      if (!response.ok) {
        throw new Error('Failed to fetch orphaned sessions');
      }

      const allOrphaned = await response.json();

      // Find orphaned sessions (not in knownSessions)
      orphanedSessions = allOrphaned
        .filter((s: any) => !knownSessions.has(s.ticketKey))
        .map((s: any) => ({
          ticketKey: s.ticketKey,
          sessionName: s.userAssignedName || s.ticketKey,
          userAssignedName: s.userAssignedName
        }));

      showRecoveryPanel = orphanedSessions.length > 0;
    } catch (error) {
      console.error('Failed to scan for orphaned sessions:', error);
    } finally {
      isLoading = false;
    }
  }

  let confirmingKill: string | null = null;

  function recoverSession(session: OrphanedSession) {
    onRecover(session.ticketKey, session.userAssignedName);
    // Remove from orphaned list immediately
    orphanedSessions = orphanedSessions.filter(s => s.ticketKey !== session.ticketKey);
    if (orphanedSessions.length === 0) {
      showRecoveryPanel = false;
    }
  }

  async function killSession(ticketKey: string) {
    try {
      const response = await fetch(`http://localhost:3001/api/sessions/${ticketKey}`, {
        method: 'DELETE'
      });

      if (response.ok) {
        // Remove from orphaned list
        orphanedSessions = orphanedSessions.filter(s => s.ticketKey !== ticketKey);
        if (orphanedSessions.length === 0) {
          showRecoveryPanel = false;
        }
      } else {
        console.error('Failed to kill session:', await response.text());
      }
    } catch (error) {
      console.error('Error killing session:', error);
    }
    confirmingKill = null;
  }

  function dismissPanel() {
    showRecoveryPanel = false;
  }

  // Re-scan when knownSessions changes (after auto-recovery adds cards)
  $: if (knownSessions) {
    scanForOrphans();
  }

  onMount(() => {
    scanForOrphans();
  });
</script>

{#if showRecoveryPanel && !isLoading}
  <div class="card p-3 mb-4 bg-yellow-900/20 border-yellow-600">
    <div class="flex items-start justify-between gap-2 mb-2">
      <div class="flex items-center gap-2">
        <svg class="w-5 h-5 text-yellow-500 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
        </svg>
        <div>
          <h3 class="text-sm font-semibold text-yellow-500">Abandoned Sessions Found</h3>
          <p class="text-xs text-dark-text-secondary mt-0.5">
            Found {orphanedSessions.length} tmux {orphanedSessions.length === 1 ? 'session' : 'sessions'} that {orphanedSessions.length === 1 ? 'was' : 'were'} not recovered after sleep
          </p>
        </div>
      </div>
      <button
        class="text-dark-text-secondary hover:text-dark-text"
        on:click={dismissPanel}
        title="Dismiss"
      >
        <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
        </svg>
      </button>
    </div>

    <div class="space-y-1 max-h-48 overflow-y-auto">
      {#each orphanedSessions as session}
        <div class="flex items-center justify-between gap-2 p-2 bg-dark-bg rounded hover:bg-dark-border/50 transition-colors">
          <span class="font-mono text-sm text-dark-text truncate flex-1">{session.sessionName}</span>
          <div class="flex gap-1 flex-shrink-0">
            {#if confirmingKill === session.ticketKey}
              <button
                class="text-xs px-2 py-1 rounded bg-red-600 hover:bg-red-700 text-white transition-colors"
                on:click={() => killSession(session.ticketKey)}
                title="Confirm kill"
              >
                Confirm
              </button>
              <button
                class="text-xs px-2 py-1 rounded bg-gray-600 hover:bg-gray-700 text-white transition-colors"
                on:click={() => confirmingKill = null}
                title="Cancel"
              >
                Cancel
              </button>
            {:else}
              <button
                class="text-xs px-2 py-1 rounded bg-anaconda-green hover:bg-anaconda-green-dark text-white transition-colors"
                on:click={() => recoverSession(session)}
                title="Recover session"
              >
                Recover
              </button>
              <button
                class="text-xs px-1.5 py-1 rounded bg-red-600 hover:bg-red-700 text-white transition-colors"
                on:click={() => confirmingKill = session.ticketKey}
                title="Kill session (frees memory)"
              >
                <svg class="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            {/if}
          </div>
        </div>
      {/each}
    </div>
  </div>
{/if}

<style>
  :global(.light) .text-dark-text-secondary {
    @apply text-light-text-secondary;
  }

  :global(.light) .text-dark-text {
    @apply text-light-text;
  }

  :global(.light) .bg-dark-bg {
    @apply bg-light-bg;
  }

  :global(.light) .bg-dark-border\/50 {
    @apply bg-light-border/50;
  }

  :global(.light) .hover\:bg-dark-border\/50:hover {
    @apply bg-light-border/50;
  }
</style>
