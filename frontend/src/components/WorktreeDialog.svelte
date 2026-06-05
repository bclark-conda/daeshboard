<script lang="ts">
  import { createEventDispatcher } from 'svelte';

  export let ticketKey: string;
  export let worktreePath: string | null = null;
  export let omniFolderPath: string | null = null;

  const dispatch = createEventDispatcher<{
    cancel: void;
    switchWorktree: { path: string };
    useOmni: { path: string };
    doSomethingElse: void;
  }>();

  function handleSwitchWorktree() {
    if (worktreePath) {
      dispatch('switchWorktree', { path: worktreePath });
    }
  }

  function handleUseOmni() {
    if (omniFolderPath) {
      dispatch('useOmni', { path: omniFolderPath });
    }
  }

  function handleDoSomethingElse() {
    dispatch('doSomethingElse');
  }

  function handleCancel() {
    dispatch('cancel');
  }

  function handleBackdropClick(event: MouseEvent) {
    if (event.target === event.currentTarget) {
      dispatch('cancel');
    }
  }
</script>

<!-- svelte-ignore a11y-no-noninteractive-element-interactions -->
<div
  class="fixed inset-0 bg-black/50 flex items-center justify-center z-50"
  on:click={handleBackdropClick}
  on:keypress={(e) => e.key === 'Escape' && dispatch('cancel')}
  role="dialog"
  aria-modal="true"
  tabindex="-1"
>
  <div class="card w-full max-w-lg mx-4 p-6 bg-dark-surface">
    <div class="flex items-center gap-3 mb-4">
      <div class="w-10 h-10 rounded-full bg-anaconda-green/20 flex items-center justify-center">
        <svg class="w-5 h-5 text-anaconda-green" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8.228 9c.549-1.165 2.03-2 3.772-2 2.21 0 4 1.343 4 3 0 1.4-1.278 2.575-3.006 2.907-.542.104-.994.54-.994 1.093m0 3h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
      </div>
      <div>
        <h2 class="text-lg font-semibold">Worktree & Omni Detected</h2>
        <p class="text-sm text-dark-text-secondary">Found existing work for <span class="font-mono text-anaconda-green">{ticketKey}</span></p>
      </div>
    </div>

    <div class="space-y-3 mb-6">
      {#if worktreePath}
        <div class="p-3 rounded border border-dark-border bg-dark-bg">
          <div class="flex items-center gap-2 mb-1">
            <svg class="w-4 h-4 text-blue-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-6l-2-2H5a2 2 0 00-2 2z" />
            </svg>
            <span class="text-sm font-medium">Git Worktree Found</span>
          </div>
          <p class="text-xs text-dark-text-secondary font-mono break-all">{worktreePath}</p>
        </div>
      {/if}

      {#if omniFolderPath}
        <div class="p-3 rounded border border-dark-border bg-dark-bg">
          <div class="flex items-center gap-2 mb-1">
            <svg class="w-4 h-4 text-purple-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
            </svg>
            <span class="text-sm font-medium">Omni Folder Found</span>
          </div>
          <p class="text-xs text-dark-text-secondary font-mono break-all">{omniFolderPath}</p>
        </div>
      {/if}
    </div>

    <p class="text-sm text-dark-text-secondary mb-4">What would you like to do?</p>

    <div class="space-y-2">
      {#if worktreePath}
        <button
          class="w-full btn btn-secondary text-left flex items-center gap-3 p-3"
          on:click={handleSwitchWorktree}
        >
          <svg class="w-5 h-5 text-blue-400 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4" />
          </svg>
          <div>
            <span class="font-medium">Switch to Worktree</span>
            <p class="text-xs text-dark-text-secondary">CD to the existing worktree for this ticket</p>
          </div>
        </button>
      {/if}

      {#if omniFolderPath}
        <button
          class="w-full btn btn-secondary text-left flex items-center gap-3 p-3"
          on:click={handleUseOmni}
        >
          <svg class="w-5 h-5 text-purple-400 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
          </svg>
          <div>
            <span class="font-medium">Use /omni Skill</span>
            <p class="text-xs text-dark-text-secondary">Run the /omni skill on the existing Omni folder</p>
          </div>
        </button>
      {/if}

      <button
        class="w-full btn btn-secondary text-left flex items-center gap-3 p-3"
        on:click={handleDoSomethingElse}
      >
        <svg class="w-5 h-5 text-dark-text-secondary flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 6v6m0 0v6m0-6h6m-6 0H6" />
        </svg>
        <div>
          <span class="font-medium">Do Something Else</span>
          <p class="text-xs text-dark-text-secondary">Continue with Claude and decide manually</p>
        </div>
      </button>
    </div>

    <div class="flex justify-end mt-4">
      <button class="text-sm text-dark-text-secondary hover:text-dark-text" on:click={handleCancel}>
        Cancel
      </button>
    </div>
  </div>
</div>

<style>
  :global(.light) .bg-dark-surface {
    @apply bg-light-surface;
  }

  :global(.light) .bg-dark-bg {
    @apply bg-light-bg;
  }

  :global(.light) .border-dark-border {
    @apply border-light-border;
  }

  :global(.light) .text-dark-text-secondary {
    @apply text-light-text-secondary;
  }
</style>
