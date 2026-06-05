<script lang="ts">
  export let currentView: 'jira-sprint' | 'jira-nonsprint' | 'pr' | 'adhoc' = 'jira-sprint';

  function switchView(view: 'jira-sprint' | 'jira-nonsprint' | 'pr' | 'adhoc') {
    currentView = view;
  }
</script>

<nav class="bg-dark-surface border-b border-dark-border px-4 py-2">
  <div class="flex items-center gap-4">
    <h1 class="text-lg font-bold">
      <span class="text-white">d</span><span class="text-anaconda-green">AE</span><span class="text-white">shboard</span>
    </h1>

    <div class="flex gap-2">
      <button
        class="px-4 py-1.5 rounded text-sm font-medium transition-colors {currentView === 'jira-sprint' ? 'bg-anaconda-green text-white' : 'bg-dark-bg text-dark-text hover:bg-dark-border'}"
        on:click={() => switchView('jira-sprint')}
      >
        <svg class="w-4 h-4 inline-block mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-3 7h3m-3 4h3m-6-4h.01M9 16h.01" />
        </svg>
        Jira Sprint
      </button>

      <button
        class="px-4 py-1.5 rounded text-sm font-medium transition-colors {currentView === 'jira-nonsprint' ? 'bg-anaconda-green text-white' : 'bg-dark-bg text-dark-text hover:bg-dark-border'}"
        on:click={() => switchView('jira-nonsprint')}
      >
        <svg class="w-4 h-4 inline-block mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4v16m8-8H4" />
        </svg>
        Jira Non-Sprint
      </button>

      <button
        class="px-4 py-1.5 rounded text-sm font-medium transition-colors {currentView === 'pr' ? 'bg-anaconda-green text-white' : 'bg-dark-bg text-dark-text hover:bg-dark-border'}"
        on:click={() => switchView('pr')}
      >
        <svg class="w-4 h-4 inline-block mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4" />
        </svg>
        PR Analysis
      </button>

      <button
        class="px-4 py-1.5 rounded text-sm font-medium transition-colors {currentView === 'adhoc' ? 'bg-anaconda-green text-white' : 'bg-dark-bg text-dark-text hover:bg-dark-border'}"
        on:click={() => switchView('adhoc')}
      >
        <svg class="w-4 h-4 inline-block mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 3v2m6-2v2M9 19v2m6-2v2M5 9H3m2 6H3m18-6h-2m2 6h-2M7 19h10a2 2 0 002-2V7a2 2 0 00-2-2H7a2 2 0 00-2 2v10a2 2 0 002 2zM9 9h6v6H9V9z" />
        </svg>
        Ad Hoc Analysis
      </button>
    </div>
  </div>
</nav>

<style>
  :global(.light) .bg-dark-surface {
    @apply bg-light-surface;
  }

  :global(.light) .border-dark-border {
    @apply border-light-border;
  }

  :global(.light) .bg-dark-bg {
    @apply bg-light-bg;
  }

  :global(.light) .text-dark-text {
    @apply text-light-text;
  }

  :global(.light) .hover\:bg-dark-border:hover {
    @apply bg-light-border;
  }
</style>
